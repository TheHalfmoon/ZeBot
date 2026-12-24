// Test bodies from Zain C11 / C76. See labs/owner-spike/notices/T3-Code-LICENSE.txt.
import {describe,it} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const DateTime=createRequire(new URL('../labs/owner-spike/package.json',import.meta.url))('effect/DateTime')
function expect(value){
  return {
    toEqual:expected=>assert.deepEqual(value,expected),
    toBe:expected=>assert.equal(value,expected),
    toContain:expected=>assert.ok(value.includes(expected)),
    toBeGreaterThan:expected=>assert.ok(value>expected)
  }
}

import {
  DEFAULT_MAX_DURATION_MS,
  DEFAULT_MAX_TOKENS_PER_SESSION,
  ModelRouteBudgetTracker,
  defaultBudgetFields,
  resolveRouteBudget,
  sessionBudgetKey,
} from "../labs/owner-spike/budget.ts";

describe("Z-11 ModelRouteBudget", () => {
  it("exposes sensible default token and duration caps", () => {
    expect(defaultBudgetFields()).toEqual({
      maxTokensPerSession: DEFAULT_MAX_TOKENS_PER_SESSION,
      maxDurationMs: DEFAULT_MAX_DURATION_MS,
    });
    expect(DEFAULT_MAX_TOKENS_PER_SESSION).toBeGreaterThan(0);
    expect(DEFAULT_MAX_DURATION_MS).toBeGreaterThan(0);
  });

  it("resolves missing budget fields to defaults", () => {
    expect(resolveRouteBudget({ id: "r" })).toEqual(defaultBudgetFields());
    expect(resolveRouteBudget({ id: "r", maxTokensPerSession: 100, maxDurationMs: 1_000 })).toEqual(
      { maxTokensPerSession: 100, maxDurationMs: 1_000 },
    );
  });

  it("allows a session that is still under token and time budgets", () => {
    const tracker = new ModelRouteBudgetTracker();
    const route = { id: "hosted:codex", maxTokensPerSession: 10_000, maxDurationMs: 60_000 };
    const now = 5_000;
    tracker.ensureSession(sessionBudgetKey(route.id, "inst"), now);
    tracker.recordTokens(sessionBudgetKey(route.id, "inst"), 100, now);

    const result = tracker.check(route, "inst", now + 1_000);
    expect(result.ok).toBe(true);
  });

  it("refuses when token budget is exhausted", () => {
    const tracker = new ModelRouteBudgetTracker();
    const route = { id: "hosted:codex", maxTokensPerSession: 1_000, maxDurationMs: 60_000 };
    tracker.recordTokens(sessionBudgetKey(route.id, "inst"), 1_000);

    const result = tracker.check(route, "inst");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("token budget exhausted");
      expect(result.reason).toContain("1000/1000");
    }
  });

  it("refuses when time budget is exhausted", () => {
    const tracker = new ModelRouteBudgetTracker();
    const route = { id: "hosted:codex", maxTokensPerSession: 50_000, maxDurationMs: 5_000 };
    const startedAt = 10_000;
    tracker.ensureSession(sessionBudgetKey(route.id, "inst"), startedAt);

    const result = tracker.check(route, "inst", startedAt + 5_000);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain("time budget exhausted");
      expect(result.reason).toContain("5000ms/5000ms");
    }
  });
});

import { isSameSchedule, nextScheduledRunAt } from "../labs/owner-spike/schedule.ts";

describe("scheduled task schedule calculation", () => {
  it("skips to the next matching fixed-time weekday", () => {
    const next = nextScheduledRunAt(
      { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2, 3, 4, 5] },
      DateTime.makeZonedUnsafe(
        {
          year: 2026,
          month: 7,
          day: 3,
          hour: 10,
          minute: 0,
          second: 0,
          millisecond: 0,
        },
        { timeZone: "America/Los_Angeles", adjustForTimeZone: true },
      ),
    );
    const parts = next ? DateTime.toParts(next) : null;
    expect(parts?.weekDay).toBe(1);
    expect(parts?.hour).toBe(9);
    expect(parts?.minute).toBe(0);
  });

  it("compares schedules structurally", () => {
    expect(
      isSameSchedule(
        { type: "once", runAt: "2026-11-01T03:00:00-05:00" },
        { type: "once", runAt: "2026-11-01T08:00:00.000Z" },
      ),
    ).toBe(true);
    expect(
      isSameSchedule({ type: "interval", everyMs: 60_000 }, { type: "interval", everyMs: 60_000 }),
    ).toBe(true);
    expect(
      isSameSchedule({ type: "interval", everyMs: 60_000 }, { type: "interval", everyMs: 30_000 }),
    ).toBe(false);
    expect(
      isSameSchedule(
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2] },
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2] },
      ),
    ).toBe(true);
    expect(
      isSameSchedule(
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [5, 1] },
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 5, 5] },
      ),
    ).toBe(true);
    expect(
      isSameSchedule(
        { type: "fixed_time", timeOfDay: "09:00" },
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [0, 1, 2, 3, 4, 5, 6] },
      ),
    ).toBe(true);
    expect(
      isSameSchedule(
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [] },
        { type: "fixed_time", timeOfDay: "09:00" },
      ),
    ).toBe(true);
    expect(
      isSameSchedule(
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2] },
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 3] },
      ),
    ).toBe(false);
    expect(
      isSameSchedule(
        { type: "fixed_time", timeOfDay: "09:00" },
        { type: "fixed_time", timeOfDay: "09:30" },
      ),
    ).toBe(false);
    expect(
      isSameSchedule(
        { type: "interval", everyMs: 60_000 },
        { type: "fixed_time", timeOfDay: "09:00" },
      ),
    ).toBe(false);
  });
});
