import * as sandbox from './engine/sandbox.js';
import { get, set, keys, getSecret, setSecret } from './store.js';

export async function loadSandbox() {
  let state = await get(keys.sandbox);
  if (!state) {
    state = sandbox.initialState();
    await set(keys.sandbox, state);
  }
  return state;
}

export async function saveSandbox(state) {
  await set(keys.sandbox, state);
  return state;
}

/** Run a pure sandbox operation and persist the result. */
export async function mutateSandbox(op, ...args) {
  const state = await loadSandbox();
  const res = op(state, ...args, Date.now());
  if (res.error) return res;
  await saveSandbox(res.state);
  return res;
}

export async function resetSandbox() {
  return saveSandbox(sandbox.initialState());
}

export async function sandboxToken() {
  let t = await getSecret('sandbox:token');
  if (!t) {
    t = globalThis.crypto.randomUUID().replace(/-/g, '');
    await setSecret('sandbox:token', t);
  }
  return t;
}
