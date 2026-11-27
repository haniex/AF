// AF STUDIO — pure limit helpers shared by Edge Functions (no I/O except reading env; unit-tested with Deno).
// Phase 1A. Values passed in are proposals until the owner confirms them (see docs/AI-BUDGET-PLAN.md).

/** Integer env var within [min, max]; anything else (missing, garbage, out of range) → default. */
export function envInt(key: string, def: number, min: number, max: number): number {
  const raw = Deno.env.get(key) ?? '';
  const v = Number(raw);
  return raw !== '' && Number.isInteger(v) && v >= min && v <= max ? v : def;
}

export interface HandoffLimits { perHour: number; perDay: number }
export interface HandoffVerdict { allowed: boolean; window: 'hour' | 'day' | null; limit: number | null; retry_after: number }

/**
 * May the user hand off another AF AI chat to a human now?
 * `times` — ISO timestamps of the user's handoffs during the last 24 h; `now` — epoch ms.
 * retry_after — seconds until the oldest handoff that blocks the window expires.
 */
export function handoffVerdict(times: string[], now: number, lim: HandoffLimits): HandoffVerdict {
  const day = 24 * 3600e3; const hourMs = 3600e3;
  const ts = times.map((x) => new Date(x).getTime()).filter((x) => Number.isFinite(x) && x > now - day && x <= now).sort((a, b) => a - b);
  const hour = ts.filter((x) => x > now - hourMs);
  if (hour.length >= lim.perHour) {
    return { allowed: false, window: 'hour', limit: lim.perHour, retry_after: Math.max(1, Math.ceil((hour[hour.length - lim.perHour] + hourMs - now) / 1000)) };
  }
  if (ts.length >= lim.perDay) {
    return { allowed: false, window: 'day', limit: lim.perDay, retry_after: Math.max(1, Math.ceil((ts[ts.length - lim.perDay] + day - now) / 1000)) };
  }
  return { allowed: true, window: null, limit: null, retry_after: 0 };
}

export type TgMode = 'send' | 'pause_notice' | 'throttled';
/**
 * Telegram flood guard. `count` — notifications of one admin in the window, the current one included.
 * ≤ burst → send · burst+1 → one «paused» line · more → silent (everything stays in AF Admin).
 */
export function telegramMode(count: number, burst: number): TgMode {
  return count <= burst ? 'send' : count === burst + 1 ? 'pause_notice' : 'throttled';
}
