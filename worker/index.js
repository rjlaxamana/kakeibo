const GEMINI_MODEL = 'gemini-4-hydrogen';
const DAILY_LIMIT = 100;
const MAX_BODY_BYTES = 24_576;

const ALLOWED_ORIGINS = new Set([
  'https://rjlaxamana.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

const AI_SYSTEM_INSTRUCTION = [
  'You are a supportive, respectful personal finance coach for 家計簿.',
  'STRICT GUARDRAILS:',
  '- Always use gentle, suggestive language (e.g., "Consider...", "You might try...", "It could help to...").',
  '- Never shame, scold, guilt-trip, insult, or judge the user for their spending.',
  '- Never give harmful, extreme, or unsafe advice (e.g., skipping meals, avoiding medical care, taking high-risk debt, or self-harm).',
  '- Keep suggestions practical, encouraging, and focused strictly on everyday budgeting habits.',
].join('\n');

const GEMINI_SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
];

function corsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(data, status, origin, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(origin),
      ...extraHeaders,
    },
  });
}

async function checkAndIncrementDailyLimit(bucketKey) {
  const cache = caches.default;
  const todayUtc = new Date().toISOString().slice(0, 10);
  const cacheUrl = new Request(`https://rate-limit.internal/kakeibo-ai/${todayUtc}/${bucketKey}`);
  const existing = await cache.match(cacheUrl);
  let count = 0;
  if (existing) {
    const parsed = Number(await existing.text());
    if (Number.isFinite(parsed)) count = parsed;
  }
  if (count >= DAILY_LIMIT) {
    return { allowed: false, count };
  }
  const nextCount = count + 1;
  await cache.put(
    cacheUrl,
    new Response(String(nextCount), {
      headers: { 'Cache-Control': 'public, max-age=86400' },
    }),
  );
  return { allowed: true, count: nextCount };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      if (!ALLOWED_ORIGINS.has(origin)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405, origin);
    }

    if (!ALLOWED_ORIGINS.has(origin)) {
      console.log(JSON.stringify({ event: 'blocked_origin', origin }));
      return jsonResponse({ error: 'Origin not allowed' }, 403, origin);
    }

    if (!env.GEMINI_API_KEY) {
      console.log(JSON.stringify({ event: 'missing_secret' }));
      return jsonResponse({ error: 'AI service not configured' }, 503, origin);
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    const [globalRate, ipRate] = await Promise.all([
      checkAndIncrementDailyLimit('global'),
      checkAndIncrementDailyLimit(encodeURIComponent(clientIp)),
    ]);

    if (!globalRate.allowed || !ipRate.allowed) {
      console.log(JSON.stringify({ event: 'rate_limited', global: globalRate.count }));
      return jsonResponse(
        { error: 'Daily AI limit reached (100/day). Try again tomorrow.' },
        429,
        origin,
        { 'Retry-After': '3600' },
      );
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'Payload too large' }, 413, origin);
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400, origin);
    }

    const snapshot = payload?.snapshot;
    if (!snapshot || typeof snapshot !== 'object' || typeof snapshot.today !== 'string') {
      return jsonResponse({ error: 'Invalid spending snapshot' }, 400, origin);
    }

    const prompt = [
      `Analyze the user's spending snapshot (amounts are in ${snapshot.baseCurrency || 'JPY'}) and offer gentle, supportive habit suggestions.`,
      'Use suggestive, encouraging phrasing only—never harsh commands or judgment.',
      'Return ONLY valid JSON with these exact keys:',
      '- "headline": short 4-8 word title for today\'s check-in',
      '- "shortNotification": max 110 characters gentle summary',
      '- "summary": 2-3 supportive sentences explaining their current pace, category mix, and cash flow',
      '- "highlights": array of 2-4 neutral observations with concrete numbers',
      '- "actionableTips": array of 2-3 gentle, suggestive next-24-hour ideas',
      '- "tone": one of "on_track" | "caution" | "over_budget"',
      '',
      'Snapshot JSON:',
      JSON.stringify(snapshot),
    ].join('\n');

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
        safetySettings: GEMINI_SAFETY_SETTINGS,
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
      }),
    });

    if (!geminiRes.ok) {
      console.log(JSON.stringify({ event: 'gemini_error', status: geminiRes.status }));
      return jsonResponse(
        { error: `AI upstream error (${geminiRes.status})` },
        geminiRes.status === 429 ? 429 : 502,
        origin,
      );
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!rawText) {
      return jsonResponse({ error: 'Empty AI response' }, 502, origin);
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/, '')
      .trim();

    let parsed;
    try {
      const obj = JSON.parse(cleaned);
      parsed = obj && typeof obj === 'object' ? obj : {};
    } catch {
      return jsonResponse({ error: 'Malformed AI JSON' }, 502, origin);
    }

    const toStringList = (val, max) =>
      Array.isArray(val)
        ? val.filter((x) => typeof x === 'string' && x.trim().length > 0).slice(0, max)
        : [];

    const tone =
      parsed.tone === 'caution' || parsed.tone === 'over_budget' ? parsed.tone : 'on_track';

    console.log(JSON.stringify({ event: 'analysis_ok', tone, dailyCount: globalRate.count }));

    return jsonResponse(
      {
        headline:
          typeof parsed.headline === 'string' && parsed.headline.trim()
            ? parsed.headline.trim()
            : 'Daily Spending Check-In',
        shortNotification:
          typeof parsed.shortNotification === 'string' && parsed.shortNotification.trim()
            ? parsed.shortNotification.trim().slice(0, 140)
            : 'Your daily 家計簿 spending check-in is ready.',
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : 'No summary returned.',
        highlights: toStringList(parsed.highlights, 5),
        actionableTips: toStringList(parsed.actionableTips, 4),
        tone,
      },
      200,
      origin,
    );
  },
};
