import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/database';
import { ensureTodaysAnalysis, getAiAnalysisLoading, hasPendingAiRefresh } from '@/lib/ai-analysis';
import { resetTestDatabase } from '@/test/db-helper';

describe('daily AI analysis (Cloudflare Worker proxy)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetTestDatabase();
  });

  it('overwrites single dailyAnalysis record across days without storing historical logs', async () => {
    let callCount = 0;
    const fakeFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://kakeibo-ai.example.workers.dev');
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        snapshot?: { today?: string; baseCurrency?: string };
      };
      expect(body.snapshot?.baseCurrency).toBe('JPY');
      callCount++;
      return {
        ok: true,
        json: async () => ({
          headline: `Day ${callCount} Check-In`,
          shortNotification: `Consider keeping dining under ¥1,500 today (day ${callCount}).`,
          summary: 'Your spending pace is steady.',
          highlights: ['Eating Out is your top category.'],
          actionableTips: ['You might try cooking dinner tonight.'],
          tone: 'on_track',
        }),
      };
    }) as unknown as typeof fetch;

    const day1 = await ensureTodaysAnalysis({
      todayStr: '2026-12-04',
      proxyUrl: 'https://kakeibo-ai.example.workers.dev',
      fetchImpl: fakeFetch,
    });
    expect(day1?.headline).toBe('Day 1 Check-In');
    expect(await db.dailyAnalysis.count()).toBe(1);

    // Same day skips API call
    const day1Cached = await ensureTodaysAnalysis({
      todayStr: '2026-12-04',
      proxyUrl: 'https://kakeibo-ai.example.workers.dev',
      fetchImpl: fakeFetch,
    });
    expect(day1Cached?.headline).toBe('Day 1 Check-In');
    expect(fakeFetch).toHaveBeenCalledTimes(1);

    // Next day overwrites id='current' — still only 1 row in table
    const day2 = await ensureTodaysAnalysis({
      todayStr: '2026-12-05',
      proxyUrl: 'https://kakeibo-ai.example.workers.dev',
      fetchImpl: fakeFetch,
    });
    expect(day2?.headline).toBe('Day 2 Check-In');
    expect(await db.dailyAnalysis.count()).toBe(1);
  });

  it('deduplicates in-flight requests and resumes interrupted refreshes on next launch', async () => {
    let resolveFirst!: () => void;
    const firstGate = new Promise<void>((r) => {
      resolveFirst = r;
    });

    const slowFetch = vi.fn().mockImplementation(async () => {
      await firstGate;
      return {
        ok: true,
        json: async () => ({
          headline: 'Async Finished',
          shortNotification: 'Done.',
          summary: 'Generated asynchronously.',
          highlights: [],
          actionableTips: [],
          tone: 'on_track',
        }),
      };
    }) as unknown as typeof fetch;

    const p1 = ensureTodaysAnalysis({
      force: true,
      todayStr: '2026-12-05',
      proxyUrl: 'https://kakeibo-ai.example.workers.dev',
      fetchImpl: slowFetch,
    });
    const p2 = ensureTodaysAnalysis({
      force: true,
      todayStr: '2026-12-05',
      proxyUrl: 'https://kakeibo-ai.example.workers.dev',
      fetchImpl: slowFetch,
    });

    expect(getAiAnalysisLoading()).toBe(true);
    resolveFirst();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(slowFetch).toHaveBeenCalledTimes(1);
    expect(r1?.headline).toBe('Async Finished');
    expect(r2?.headline).toBe('Async Finished');
    expect(getAiAnalysisLoading()).toBe(false);
    expect(hasPendingAiRefresh()).toBe(false);

    // Simulate interrupted refresh (e.g. user closed app mid-request)
    const abortFetch = vi
      .fn()
      .mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;
    await expect(
      ensureTodaysAnalysis({
        force: true,
        todayStr: '2026-12-05',
        proxyUrl: 'https://kakeibo-ai.example.workers.dev',
        fetchImpl: abortFetch,
      }),
    ).rejects.toThrow('Failed to fetch');
    expect(hasPendingAiRefresh()).toBe(true);

    // Next app launch (even without force) resumes and completes the pending refresh
    const resumeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        headline: 'Resumed On Next Open',
        shortNotification: 'Resumed.',
        summary: 'Completed on next open.',
        highlights: [],
        actionableTips: [],
        tone: 'on_track',
      }),
    }) as unknown as typeof fetch;

    const resumed = await ensureTodaysAnalysis({
      todayStr: '2026-12-05',
      proxyUrl: 'https://kakeibo-ai.example.workers.dev',
      fetchImpl: resumeFetch,
    });
    expect(resumed?.headline).toBe('Resumed On Next Open');
    expect(hasPendingAiRefresh()).toBe(false);
  });
});
