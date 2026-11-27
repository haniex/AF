// =====================================================================
// AF STUDIO 2A — open AF AI with a prepared request (quick create, Overview AI box).
// One-shot hand-over through sessionStorage: the AI view takes it once and clears it.
// Only known modes / output types are accepted; the text is plain user input.
// =====================================================================
import { OUTPUT_TYPES } from './ai-chat-utils.js';

const KEY = 'af.ai.launch';

/** { mode?: 'chat'|'create', type?: OUTPUT_TYPES, text?: string, send?: boolean } */
export function setAiLaunch(opts = {}) {
  const v = {
    mode: opts.mode === 'create' ? 'create' : 'chat',
    type: OUTPUT_TYPES.includes(opts.type) ? opts.type : null,
    text: String(opts.text || '').slice(0, 4000),
    send: !!opts.send && !!String(opts.text || '').trim(),
  };
  try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch (_) { /* private mode: AF AI simply opens empty */ }
}

export function takeAiLaunch() {
  let v = null;
  try { v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch (_) { return null; }
  if (!v || typeof v !== 'object') return null;
  return {
    mode: v.mode === 'create' ? 'create' : 'chat',
    type: OUTPUT_TYPES.includes(v.type) ? v.type : null,
    text: typeof v.text === 'string' ? v.text.slice(0, 4000) : '',
    send: v.send === true,
  };
}
