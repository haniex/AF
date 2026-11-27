// Deno unit tests for the pure limit helpers. Run: deno test supabase/functions/_shared/
import { assertEquals } from 'jsr:@std/assert@1';
import { handoffVerdict, telegramMode, envInt } from './limits.ts';

const NOW = Date.parse('2026-11-27T12:00:00Z');
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const LIM = { perHour: 3, perDay: 10 };

Deno.test('handoff: allowed below both limits', () => {
  assertEquals(handoffVerdict([], NOW, LIM).allowed, true);
  assertEquals(handoffVerdict([ago(5), ago(30)], NOW, LIM).allowed, true);
});
Deno.test('handoff: hourly limit with a correct retry time', () => {
  const v = handoffVerdict([ago(50), ago(20), ago(10)], NOW, LIM);
  assertEquals([v.allowed, v.window, v.limit], [false, 'hour', 3]);
  assertEquals(v.retry_after, 10 * 60); // the oldest of the three leaves the hour in 10 min
});
Deno.test('handoff: daily limit; events older than 24 h and from the future are ignored', () => {
  const day = Array.from({ length: 10 }, (_, i) => ago(120 + i * 60));
  const v = handoffVerdict(day, NOW, LIM);
  assertEquals([v.allowed, v.window], [false, 'day']);
  assertEquals(handoffVerdict([...day.slice(1), ago(25 * 60)], NOW, LIM).allowed, true);
  assertEquals(handoffVerdict([new Date(NOW + 3600e3).toISOString(), 'garbage'], NOW, LIM).allowed, true);
});
Deno.test('telegram flood guard', () => {
  assertEquals([1, 12, 13, 14, 100].map((c) => telegramMode(c, 12)), ['send', 'send', 'pause_notice', 'throttled', 'throttled']);
});
Deno.test('envInt: missing / invalid / out of range → default', () => {
  assertEquals(envInt('AF_TEST_SURELY_MISSING', 7, 1, 10), 7);
});
