/**
 * Test seam for the window-bounds agent.
 *
 * The plugin spawns this Node program instead of agent.ps1 when
 * WINDOW_BOUNDS_AGENT_JS is set, which lets the tests fake a cold start
 * (hidden window, late show, shell overwriting the geometry) without touching
 * the real desktop window.
 *
 * State lives in the JSON file named by FAKE_AGENT_STATE:
 *   { visible, startedAt, bounds, calls: [], getsThatFail: 0 }
 */
import fs from 'node:fs';

const stateFile = process.env.FAKE_AGENT_STATE;
if (!stateFile) {
  console.error('FAKE_AGENT_STATE is required');
  process.exit(2);
}

const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const writeState = (state) => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
const emit = (payload) => process.stdout.write(`${JSON.stringify(payload)}\n`);

function snapshotOf(state) {
  return {
    bounds: { ...state.bounds },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 },
    maximized: state.bounds.maximized === true,
    minimized: false,
  };
}

function resultOf(state, extra = {}) {
  return {
    ok: true,
    hwnd: 1,
    pid: 4242,
    visible: state.visible !== false,
    hiddenMatched: state.visible === false,
    startedAt: state.startedAt,
    snapshot: snapshotOf(state),
    ...extra,
  };
}

const [action, argument] = process.argv.slice(2);

if (action === 'watch') {
  const poll = Number(argument || 700);
  let last = '';
  setInterval(() => {
    const state = readState();
    const snapshot = snapshotOf(state);
    const key = JSON.stringify({ snapshot, visible: state.visible });
    if (key === last) return;
    const first = last === '';
    last = key;
    emit({
      event: first ? 'ready' : 'change',
      hwnd: 1,
      pid: 4242,
      visible: state.visible !== false,
      startedAt: state.startedAt,
      snapshot,
    });
  }, poll);
  // Keep the process alive until the plugin kills it.
  setInterval(() => {}, 60 * 1000);
} else {
  const state = readState();
  state.calls = state.calls || [];
  state.calls.push({ action, payload: argument ?? null, at: new Date().toISOString() });

  if (action === 'get' && state.getsThatFail > 0) {
    state.getsThatFail -= 1;
    writeState(state);
    emit({ ok: false, error: 'window-not-found' });
    process.exit(0);
  }

  if (action === 'set') {
    const payload = JSON.parse(argument || '{}');
    state.bounds = {
      x: payload.x,
      y: payload.y,
      width: payload.width,
      height: payload.height,
      maximized: payload.maximized === true,
    };
  } else if (action === 'center') {
    const payload = JSON.parse(argument || '{}');
    const width = Number(payload.width) > 0 ? Number(payload.width) : state.bounds.width;
    const height = Number(payload.height) > 0 ? Number(payload.height) : state.bounds.height;
    state.bounds = {
      x: Math.round((1920 - width) / 2),
      y: Math.round((1032 - height) / 2),
      width,
      height,
    };
  } else if (action === 'maximize') {
    state.bounds = { ...state.bounds, maximized: true };
  }

  const failed = state.failActions && state.failActions.includes(action);
  writeState(state);
  if (failed) {
    emit({ ok: false, error: 'window-not-found' });
  } else {
    emit(resultOf(state));
  }
}
