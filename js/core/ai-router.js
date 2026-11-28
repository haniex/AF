// AF STUDIO Phase 4.1 — browser side of the AI router: local model or AF STUDIO server.
// The server makes every cloud decision (providers, keys, limits, costs) — see supabase/functions/_shared/ai-router.ts.
// Here only one question is answered: may this request be answered by the user's own local model?
// classify() mirrors the server version (unit-tested in tests/unit.test.mjs).

const HEAVY_TYPES = ['code', 'html_component', 'document', 'plan', 'table', 'video_script'];
export function classify({ mode, outputType = null, message = '', historyChars = 0, images = 0, web = false }, r = { simple_max_chars: 280, complex_min_chars: 1800 }) {
  const len = String(message || '').length;
  if (images > 0 || ['brief', 'estimate', 'moodboard'].includes(mode)) return 'complex';
  if (mode === 'create' && HEAVY_TYPES.includes(String(outputType))) return 'complex';
  if (len >= r.complex_min_chars || historyChars > 16000) return 'complex';
  if (mode === 'builder_hint') return 'simple';
  if (mode === 'chat' && !web && len <= r.simple_max_chars && historyChars <= 4000) return 'simple';
  return 'medium';
}

/**
 * @param o.routing  user setting: 'auto' | 'local' | 'platform' | 'byok'
 * @param o.localReady  local model enabled, connected and chosen
 * @param o.tier  'simple' | 'medium' | 'complex'
 * @param o.web  the user asked for internet search (Phase 4.2: the server searches for every model, local ones included)
 * @param o.images  the request carries images (local text models cannot see them)
 * @returns {{ target: 'local'|'server'|'none', reason: string }}
 */
export function chooseTarget({ routing = 'auto', localReady = false, tier = 'medium', web = false, images = 0, mode = 'chat' }) {
  if (mode === 'moodboard' || images > 0) return routing === 'local' ? { target: 'none', reason: 'local_no_vision' } : { target: 'server', reason: 'vision' };
  if (routing === 'local') return localReady ? { target: 'local', reason: web ? 'local_no_web' : 'user_local' } : { target: 'none', reason: 'local_offline' };
  if (routing === 'auto' && localReady && tier === 'simple' && !web) return { target: 'local', reason: 'simple_local' };
  return { target: 'server', reason: routing === 'auto' ? 'auto_cloud' : 'user_cloud' };
}
export const ROUTINGS = ['auto', 'local', 'platform', 'byok'];
