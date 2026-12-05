import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/database';
import { ensureTodaysAnalysis } from '@/lib/ai-analysis';
import { resetTestDatabase } from '@/test/db-helper';

describe('daily AI analysis (Gemini Free Tier)', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it('overwrites single dailyAnalysis record across days without storing historical logs', async () => {
    let callCount = 0;
    const fakeFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      expect(url).toContain('gemini-4-hydrogen');
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        systemInstruction?: { parts?: Array<{ text?: string }> };
        safetySettings?: Array<{ threshold?: string }>;
      };
      expect(body.systemInstruction?.parts?.[0]?.text).toContain('STRICT GUARDRAILS');
      expect(body.safetySettings?.length).toBeGreaterThanOrEqual(4);
      callCount++;
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      headline: `Day ${callCount} Check-In`,
                      shortNotification: `Keep dining under ¥1,500 today (day ${callCount}).`,
                      summary: 'Your spending pace is steady.',
                      highlights: ['Eating Out is your top category.'],
                      actionableTips: ['Cook dinner tonight.'],
                      tone: 'on_track',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    }) as unknown as typeof fetch;

    const day1 = await ensureTodaysAnalysis({
      todayStr: '2026-12-04',
      apiKey: 'AIza-free-key',
      fetchImpl: fakeFetch,
    });
    expect(day1?.headline).toBe('Day 1 Check-In');
    expect(await db.dailyAnalysis.count()).toBe(1);

    // Same day skips API call
    const day1Cached = await ensureTodaysAnalysis({
      todayStr: '2026-12-04',
      apiKey: 'AIza-free-key',
      fetchImpl: fakeFetch,
    });
    expect(day1Cached?.headline).toBe('Day 1 Check-In');
    expect(fakeFetch).toHaveBeenCalledTimes(1);

    // Next day overwrites id='current' — still only 1 row in table
    const day2 = await ensureTodaysAnalysis({
      todayStr: '2026-12-05',
      apiKey: 'AIza-free-key',
      fetchImpl: fakeFetch,
    });
    expect(day2?.headline).toBe('Day 2 Check-In');
    expect(await db.dailyAnalysis.count()).toBe(1);
  });
});
