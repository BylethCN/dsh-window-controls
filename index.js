import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-window-controls';
export const inject = ['webServer'];

const PACKAGE_ROOT = path.dirname(fileURLToPath(import.meta.url));
const AGENT_SCRIPT = path.join(PACKAGE_ROOT, 'agent.ps1');
const POWERSHELL = path.join(
  process.env.SystemRoot || 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe',
);

const ROUTE_PATH = '/window-bounds/api';
const DEFAULT_SETTINGS = Object.freeze({
  restoreOnStart: true,
  rememberManual: true,
});
const MAX_BODY_BYTES = 64 * 1024;
const READ_ACTIONS = new Set(['state', '']);
const WRITE_ACTIONS = new Set([
  'apply',
  'boot',
  'center',
  'preset',
  'settings',
  'save',
  'restore',
  'reset',
  'unmaximise',
]);
// Diagnostics are appended to <profile>/window-bounds.log; the file is rolled
// over once so a long-lived profile cannot grow it without bound.
const LOG_MAX_BYTES = 128 * 1024;
// The window is only placed when the application itself was launched moments
// ago: a plugin reload inside a long-running app must never move the window.
const LAUNCH_AGE_LIMIT_MS = 180_000;
// How long to wait for the shell to create its window at startup.
const RESTORE_WAIT_MS = 60_000;
// Hard stop: whatever happens, remembering must work again after this.
const RESTORE_DEADLINE_MS = 90_000;
const RESTORE_ATTEMPTS = 6;
// Test seam: a Node program that emulates agent.ps1 (never set in production).
const TEST_AGENT = process.env.WINDOW_BOUNDS_AGENT_JS || null;

function looksLikeProfile(value) {
  try {
    if (!statSync(value).isDirectory()) return false;
  } catch {
    return false;
  }
  return (
    existsSync(path.join(value, 'package.json')) ||
    existsSync(path.join(value, 'cordis.yml')) ||
    existsSync(path.join(value, 'cordis.patch.yml'))
  );
}

/**
 * The desktop shell launches the Host as
 *   <exe> --expose-internals <desktop-host>/lib/index.js <dsh install> <profile dir> <runtime>
 * and does not export DSH_PROFILE_DIR to the Host process, so recover the
 * profile directory from the argument that follows the DSH install path.
 */
function profileDirectoryFromArgv() {
  const args = process.argv.slice(1);
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (typeof value !== 'string') continue;
    if (!/(^|[\\/])(dsh|app\.asar[\\/]dsh)$/i.test(value.replace(/[\\/]+$/, ''))) continue;
    const candidate = args[index + 1];
    if (typeof candidate !== 'string' || candidate.startsWith('-') || !path.isAbsolute(candidate)) continue;
    if (looksLikeProfile(candidate)) return path.resolve(candidate);
  }
  return null;
}

function profileDirectory() {
  const direct = process.env.DSH_PROFILE_DIR;
  if (direct) return path.resolve(direct);
  const fromArgv = profileDirectoryFromArgv();
  if (fromArgv) return fromArgv;
  const home = process.env.DSH_HOME || path.join(process.env.USERPROFILE || process.cwd(), '.dsh');
  return path.join(home, 'profiles', process.env.DSH_PROFILE || 'default');
}

function stateFile() {
  return path.join(profileDirectory(), 'window-bounds.json');
}

function logFile() {
  return path.join(profileDirectory(), 'window-bounds.log');
}

/** Append one diagnostics line; failures are never allowed to break the plugin. */
function logLine(message) {
  const text = `${new Date().toISOString()} [${process.pid}] ${message}\n`;
  void appendFile(logFile(), text, 'utf8').catch(() => {});
}

async function rotateLog() {
  try {
    if (statSync(logFile()).size <= LOG_MAX_BYTES) return;
    await rename(logFile(), `${logFile()}.1`).catch(() => {});
  } catch {
    /* no log file yet */
  }
}

function normaliseSettings(raw) {
  const settings = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (typeof raw[key] === 'boolean') settings[key] = raw[key];
    }
  }
  return settings;
}

function normaliseBounds(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (![x, y, width, height].every((value) => Number.isFinite(value))) return null;
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    maximized: raw.maximized === true,
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date().toISOString(),
  };
}

function boundsKey(bounds) {
  if (!bounds) return '';
  return `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
}

function isBounds(value) {
  return Boolean(value) && [value.x, value.y, value.width, value.height].every((n) => Number.isFinite(n));
}

async function readState() {
  try {
    const text = await readFile(stateFile(), 'utf8');
    const parsed = JSON.parse(text);
    return {
      settings: normaliseSettings(parsed?.settings),
      saved: normaliseBounds(parsed?.saved),
      // v1 files have no lastRestore entry; treat it as "never restored".
      lastRestore:
        parsed?.lastRestore && typeof parsed.lastRestore === 'object'
          ? {
              at: typeof parsed.lastRestore.at === 'string' ? parsed.lastRestore.at : null,
              applied: parsed.lastRestore.applied === true,
              reason: typeof parsed.lastRestore.reason === 'string' ? parsed.lastRestore.reason : null,
            }
          : null,
    };
  } catch {
    return { settings: normaliseSettings(null), saved: null, lastRestore: null };
  }
}

async function writeState(state) {
  const file = stateFile();
  await mkdir(path.dirname(file), { recursive: true });
  const payload = JSON.stringify(
    {
      version: 2,
      settings: state.settings,
      saved: state.saved,
      lastRestore: state.lastRestore ?? null,
    },
    null,
    2,
  );
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, payload, 'utf8');
  await rename(temporary, file);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch (error) {
        reject(new Error('invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function writeJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(text);
}

function agentArgv(action, payload, pollMs) {
  if (TEST_AGENT) {
    // Test seam: a Node program receives the action (and payload) directly.
    return action === 'watch'
      ? [TEST_AGENT, 'watch', String(pollMs ?? 700)]
      : [TEST_AGENT, action, JSON.stringify(payload ?? {})];
  }
  const args = [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    AGENT_SCRIPT,
    '-Action',
    action,
    '-RootPid',
    String(process.pid),
  ];
  if (action === 'watch') args.push('-PollMs', String(pollMs ?? 700));
  else if (action === 'set' || action === 'center') args.push('-Json', JSON.stringify(payload));
  return args;
}

function spawnAgent(action, payload = {}, pollMs) {
  const argv = agentArgv(action, payload, pollMs);
  const command = TEST_AGENT ? process.execPath : POWERSHELL;
  return spawn(command, argv, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
}

/**
 * One-shot agent call: run the PowerShell helper, parse its single JSON line.
 */
function runAgent(action, payload = {}, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnAgent(action, payload);
    } catch (error) {
      resolve({ ok: false, error: `failed to start the window agent: ${error?.message ?? error}` });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      resolve({ ok: false, error: 'window agent timed out' });
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, error: `failed to start the window agent: ${error.message}` });
    });
    child.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const line = stdout
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .filter(Boolean)
        .pop();
      if (!line) {
        resolve({ ok: false, error: stderr.trim() || 'window agent produced no output' });
        return;
      }
      try {
        resolve(JSON.parse(line));
      } catch {
        resolve({ ok: false, error: `unexpected window agent output: ${line.slice(0, 200)}` });
      }
    });
  });
}

function snapshotFrom(result) {
  if (!result || result.ok !== true || !result.snapshot) return null;
  const { bounds, workArea, maximized, minimized } = result.snapshot;
  if (!isBounds(bounds)) return null;
  return {
    bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
    workArea: workArea && isBounds({ ...workArea, x: workArea.X ?? workArea.x, y: workArea.Y ?? workArea.y, width: workArea.Width ?? workArea.width, height: workArea.Height ?? workArea.height })
      ? {
          x: workArea.X ?? workArea.x,
          y: workArea.Y ?? workArea.y,
          width: workArea.Width ?? workArea.width,
          height: workArea.Height ?? workArea.height,
        }
      : null,
    maximized: Boolean(maximized),
    minimized: Boolean(minimized),
    hwnd: typeof result.hwnd === 'number' ? result.hwnd : null,
    pid: typeof result.pid === 'number' ? result.pid : null,
    visible: result.visible === true,
    startedAt: typeof result.startedAt === 'string' ? result.startedAt : null,
  };
}

function presetBounds(preset, workArea, current) {
  const area = workArea || { x: 0, y: 0, width: 1920, height: 1032 };
  const centred = (width, height) => ({
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
  });
  switch (preset) {
    case 'compact':
      return centred(1000, 700);
    case 'standard':
      return centred(1280, 820);
    case 'large':
      return centred(1440, 900);
    case 'fill':
      return { x: area.x, y: area.y, width: area.width, height: area.height };
    case 'left-half':
      return {
        x: area.x,
        y: area.y,
        width: Math.round(area.width / 2),
        height: area.height,
      };
    case 'right-half': {
      const width = Math.round(area.width / 2);
      return { x: area.x + area.width - width, y: area.y, width, height: area.height };
    }
    case 'screen-75':
      return centred(Math.round(area.width * 0.75), Math.round(area.height * 0.75));
    case 'current':
      return isBounds(current) ? { ...current } : centred(1280, 820);
    default:
      return null;
  }
}

export function apply(ctx) {
  const webServer = ctx.get('webServer');
  if (!webServer) {
    console.warn('[window-bounds] webServer service is unavailable; the settings page will not work');
    return;
  }

  let disposed = false;
  const timers = new Set();
  let state = { settings: normaliseSettings(null), saved: null, lastRestore: null };
  let loaded = false;
  let snapshot = null;
  let watcher = null;
  let watcherRestart = null;
  let watcherAttempts = 0;
  let saveTimer = null;
  let pendingSave = null;
  let writeChain = Promise.resolve();

  // Startup restore is a single-flight state machine: 'pending' until the shell
  // window exists, 'running' while geometry is being placed, 'done' afterwards
  // (successfully or not). Remembering is only suppressed for the shell's own
  // churn during these two states.
  let bootState = 'pending';
  let bootBaseline = null;
  let bootLaunchAgeMs = null;
  let bootApplied = false;
  let bootReason = null;
  let bootRestoredAt = null;
  let bootTimer = null;
  let bootKick = null;
  let bootDeadline = null;

  const log = (message, ...rest) => {
    console.log(`[window-bounds] ${message}`, ...rest);
    const extras = rest.length > 0 ? ` ${rest.map((value) => (typeof value === 'string' ? value : JSON.stringify(value))).join(' ')}` : '';
    logLine(`${message}${extras}`);
  };

  function delay(ms) {
    return new Promise((resolve) => {
      schedule(resolve, ms);
    });
  }

  function schedule(fn, delay) {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, delay);
    timers.add(id);
    return id;
  }

  function persist(nextState) {
    state = nextState;
    writeChain = writeChain
      .then(() => writeState(nextState))
      .catch((error) => log(`state write failed: ${error?.message ?? error}`));
    return writeChain;
  }

  function remember(bounds, force = false) {
    if (!isBounds(bounds)) return;
    // While the startup restore is still deciding, the watcher also reports the
    // shell's own default geometry and our own placement. Those are not the
    // user's choice, so they must not overwrite the remembered size.
    if (!force && bootState !== 'done' && bootBaseline && boundsKey(bounds) === bootBaseline) return;
    if (!force && !state.settings.rememberManual) return;
    if (!force && state.saved && boundsKey(state.saved) === boundsKey(bounds)) return;
    pendingSave = { ...bounds, savedAt: new Date().toISOString(), maximized: state.saved?.maximized === true };
    if (saveTimer) return;
    saveTimer = schedule(() => {
      saveTimer = null;
      const next = pendingSave;
      pendingSave = null;
      if (!next) return;
      void persist({ ...state, saved: next });
    }, force ? 0 : 700);
  }

  async function rememberNow(bounds) {
    // Explicit actions ("Apply", "Centre", a preset) report the remembered size
    // in their response, so the write has to finish before the reply goes out.
    if (!isBounds(bounds)) return state.saved;
    if (!state.settings.rememberManual) return state.saved;
    const maximized = snapshot?.maximized === true;
    if (
      state.saved &&
      boundsKey(state.saved) === boundsKey(bounds) &&
      state.saved.maximized === maximized
    ) {
      return state.saved;
    }
    await persist({
      ...state,
      saved: { ...bounds, maximized, savedAt: new Date().toISOString() },
    });
    return state.saved;
  }

  function updateSettings(patch) {
    const merged = normaliseSettings({ ...state.settings, ...patch });
    void persist({ ...state, settings: merged });
    return merged;
  }

  async function ensureLoaded() {
    if (loaded) return;
    loaded = true;
    state = await readState();
  }

  async function currentSnapshot(refresh) {
    // The watcher polls the window every 700ms and pushes every change, so its
    // snapshot is authoritative while it runs; spawning PowerShell per poll
    // would be wasteful.
    if (!refresh) return snapshot;
    if (watcher && snapshot) return snapshot;
    const result = await runAgent('get');
    const fresh = snapshotFrom(result);
    if (fresh) snapshot = fresh;
    return snapshot;
  }

  async function applyBounds(bounds, { remember: shouldRemember = true } = {}) {
    if (!isBounds(bounds)) return { ok: false, error: 'invalid bounds' };
    const result = await runAgent('set', bounds);
    const fresh = snapshotFrom(result);
    if (!fresh) return { ok: false, error: result?.error || 'the desktop window could not be found' };
    snapshot = fresh;
    if (shouldRemember) remember(fresh.bounds);
    return { ok: true, snapshot: fresh };
  }

  function startWatcher() {
    if (disposed || watcher) return;
    let child;
    try {
      child = spawnAgent('watch', {}, 700);
    } catch (error) {
      log(`window watcher failed to start: ${error?.message ?? error}`);
      return;
    }
    watcher = child;
    watcherAttempts = 0;
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        handleWatcherLine(line);
      }
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim();
      if (text) {
        log(`watcher stderr: ${text.slice(0, 400)}`);
      }
    });
    const restart = (reason) => {
      if (watcher === child) watcher = null;
      child.removeAllListeners();
      if (disposed) return;
      watcherAttempts += 1;
      const delay = Math.min(500 * watcherAttempts, 5000);
      log(`window watcher stopped (${reason}); retrying in ${delay}ms`);
      watcherRestart = schedule(startWatcher, delay);
    };
    child.on('exit', (code) => restart(`exit ${code}`));
    child.on('error', (error) => restart(`error ${error?.message ?? error}`));
  }

  function handleWatcherLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message.event === 'ready' || message.event === 'change') {
      const fresh = snapshotFrom({ ok: true, ...message });
      if (!fresh) return;
      const previous = snapshot;
      snapshot = fresh;
      if (bootKick) bootKick(true);
      if (bootState === 'pending') void bootRestore(`watcher-${message.event}`);
      if (message.event === 'change') {
        const changed = !previous || boundsKey(previous.bounds) !== boundsKey(fresh.bounds);
        if (changed && !fresh.minimized && !fresh.maximized) remember(fresh.bounds);
      }
      return;
    }
    if (message.event === 'fatal') {
      log(`window watcher fatal: ${message.error}`);
      return;
    }
    if (message.event === 'waiting') {
      log('window watcher is waiting for the desktop window');
    }
  }

  function stopWatcher() {
    if (watcherRestart) {
      clearTimeout(watcherRestart);
      watcherRestart = null;
    }
    if (watcher) {
      try {
        watcher.kill();
      } catch {
        /* already gone */
      }
      watcher = null;
    }
  }

  /**
   * Apply the remembered geometry once, as soon as the shell window exists.
   *
   * The desktop shell creates its window hidden and only shows it after the web
   * app has loaded, so at Host start there is usually no visible window for a
   * second or two. The PowerShell agent therefore also reports hidden windows,
   * and this routine waits for one, places it, verifies the placement survived
   * the shell's own layout pass, and only then releases the "remember" guard.
   */
  function launchAgeFrom(startedAt) {
    if (typeof startedAt !== 'string') return null;
    const started = Date.parse(startedAt);
    if (!Number.isFinite(started)) return null;
    return Math.max(0, Date.now() - started);
  }

  function bootSummary() {
    return {
      state: bootState,
      restoredAt: bootRestoredAt,
      launchAgeMs: bootLaunchAgeMs,
      reason: bootReason,
    };
  }

  async function finishBoot(applied, reason) {
    if (bootState === 'done') return;
    bootApplied = applied;
    bootReason = reason;
    bootState = 'done';
    bootRestoredAt = new Date().toISOString();
    if (bootTimer) {
      clearTimeout(bootTimer);
      bootTimer = null;
    }
    if (bootDeadline) {
      clearTimeout(bootDeadline);
      bootDeadline = null;
    }
    const kick = bootKick;
    bootKick = null;
    if (kick) kick(true);
    log(
      `boot restore finished: applied=${applied} reason=${reason} launchAgeMs=${bootLaunchAgeMs ?? 'n/a'} target=${state.saved ? boundsKey(state.saved) : 'none'}`,
    );
    await persist({ ...state, lastRestore: { at: bootRestoredAt, applied, reason } }).catch(() => {});
  }

  function waitForWindow(ms) {
    return new Promise((resolve) => {
      let settled = false;
      bootKick = () => {
        if (settled) return;
        settled = true;
        bootKick = null;
        if (bootTimer) {
          clearTimeout(bootTimer);
          bootTimer = null;
        }
        resolve(true);
      };
      bootTimer = schedule(() => {
        bootTimer = null;
        if (settled) return;
        settled = true;
        bootKick = null;
        resolve(false);
      }, ms);
    });
  }

  async function bootRestore(reason = 'startup') {
    if (disposed || bootState === 'done') return;
    if (bootState === 'running') return;
    bootState = 'running';
    bootBaseline = snapshot ? boundsKey(snapshot.bounds) : null;
    bootLaunchAgeMs = launchAgeFrom(snapshot?.startedAt);
    log(`boot restore starting (${reason}) baseline=${bootBaseline ?? 'n/a'} launchAgeMs=${bootLaunchAgeMs ?? 'n/a'}`);
    bootDeadline = schedule(() => {
      bootDeadline = null;
      if (bootState !== 'done') void finishBoot(false, 'timeout');
    }, RESTORE_DEADLINE_MS);

    try {
      if (!state.settings.restoreOnStart) {
        await finishBoot(false, 'restore-disabled');
        return;
      }
      if (!isBounds(state.saved)) {
        await finishBoot(false, 'nothing-saved');
        return;
      }
      if (bootLaunchAgeMs !== null && bootLaunchAgeMs > LAUNCH_AGE_LIMIT_MS) {
        // The shell has been running for a while: this is a hot reload, not a
        // launch, and moving the window now would fight the user.
        await finishBoot(false, 'stale-launch');
        return;
      }

      const target = boundsKey(state.saved);
      const deadline = Date.now() + RESTORE_WAIT_MS;
      let attempts = 0;

      while (!disposed && bootState !== 'done') {
        if (Date.now() > deadline) {
          await finishBoot(false, snapshot ? 'window-never-visible' : 'window-never-appeared');
          return;
        }
        if (!snapshot || !snapshot.visible) {
          // Poll instead of only waiting for watcher events: the watcher may be
          // silent (or not started yet) when the shell first shows the window.
          const fresh = snapshotFrom(await runAgent('get', {}, 20000));
          if (fresh) snapshot = fresh;
          if (!snapshot || !snapshot.visible) {
            await waitForWindow(500);
            continue;
          }
        }
        if (!bootBaseline) bootBaseline = boundsKey(snapshot.bounds);
        bootLaunchAgeMs = launchAgeFrom(snapshot.startedAt) ?? bootLaunchAgeMs;
        if (attempts === 0 && bootLaunchAgeMs !== null && bootLaunchAgeMs > LAUNCH_AGE_LIMIT_MS) {
          // The first time we can see the window we learn how old the app is:
          // if it has been running for a while this is a hot reload, not a
          // launch, and the window must stay where the user put it.
          await finishBoot(false, 'stale-launch');
          return;
        }

        const current = boundsKey(snapshot.bounds);
        if (current === target) {
          await finishBoot(true, 'already-placed');
          return;
        }
        if (attempts > 0 && current !== bootBaseline) {
          await finishBoot(false, 'user-took-over');
          return;
        }
        if (attempts >= RESTORE_ATTEMPTS) {
          await finishBoot(false, 'attempts-exhausted');
          return;
        }

        attempts += 1;
        const result = await runAgent('set', { ...state.saved }, 20000);
        const fresh = snapshotFrom(result);
        if (fresh) snapshot = fresh;
        log(
          `boot restore attempt ${attempts}: ok=${Boolean(fresh)} current=${fresh ? boundsKey(fresh.bounds) : 'n/a'} visible=${fresh ? fresh.visible : 'n/a'}`,
        );
        if (fresh && boundsKey(fresh.bounds) === target) {
          // The shell tends to lay the window out right after showing it, so a
          // single successful set proves nothing; verify it a moment later.
          await delay(300 + attempts * 300);
          const check = snapshotFrom(await runAgent('get', {}, 20000));
          if (check) snapshot = check;
          if (check && boundsKey(check.bounds) === target) {
            await finishBoot(true, 'placed');
            return;
          }
          log(`boot restore: the window moved again after placement (${check ? boundsKey(check.bounds) : 'n/a'})`);
        }
        await delay(600);
      }
    } catch (error) {
      log(`boot restore crashed: ${error?.message ?? error}`);
      await finishBoot(false, 'error');
    }
  }

  async function handleRequest(req, res, pathname) {
    const method = (req.method || 'GET').toUpperCase();
    const action = pathname.startsWith(`${ROUTE_PATH}/`)
      ? pathname.slice(ROUTE_PATH.length + 1).replace(/\/+$/, '')
      : pathname === ROUTE_PATH
        ? 'state'
        : null;
    if (action === null) {
      writeJson(res, 404, { ok: false, error: 'unknown endpoint' });
      return;
    }

    if (READ_ACTIONS.has(action)) {
      if (method !== 'GET') {
        writeJson(res, 405, { ok: false, error: `method ${method} is not allowed` });
        return;
      }
      await ensureLoaded();
      const fresh = await currentSnapshot(true);
      writeJson(res, 200, {
        ok: Boolean(fresh),
        snapshot: fresh,
        saved: state.saved,
        settings: state.settings,
        platform: process.platform,
        stateFile: stateFile(),
        logFile: logFile(),
        boot: bootSummary(),
        lastRestore: state.lastRestore ?? null,
        error: fresh ? undefined : 'the desktop window could not be found',
      });
      return;
    }

    if (!WRITE_ACTIONS.has(action)) {
      writeJson(res, 404, { ok: false, error: `unknown endpoint: ${action}` });
      return;
    }

    if (method !== 'POST') {
      writeJson(res, 405, { ok: false, error: `method ${method} is not allowed` });
      return;
    }

    let body = {};
    try {
      body = await readBody(req);
    } catch (error) {
      writeJson(res, 400, { ok: false, error: error.message });
      return;
    }

    await ensureLoaded();

    switch (action) {
      case 'apply': {
        const bounds = normaliseBounds(body);
        if (!bounds) {
          writeJson(res, 400, { ok: false, error: 'x, y, width and height are required numbers' });
          return;
        }
        const result = await applyBounds(bounds, { remember: false });
        const saved = result.ok ? await rememberNow(result.snapshot.bounds) : state.saved;
        writeJson(res, result.ok ? 200 : 500, { ...result, saved, settings: state.settings });
        return;
      }
      case 'preset': {
        const fresh = snapshot || (await currentSnapshot(false));
        const workArea = fresh?.workArea ?? null;
        const bounds = presetBounds(String(body.preset || ''), workArea, fresh?.bounds);
        if (!bounds) {
          writeJson(res, 400, { ok: false, error: `unknown preset: ${body.preset}` });
          return;
        }
        const result =
          body.preset === 'fill' || body.preset === 'maximise'
            ? snapshotFrom(await runAgent('fill'))
            : snapshotFrom(await runAgent('set', bounds));
        if (!result) {
          writeJson(res, 500, { ok: false, error: 'the desktop window could not be resized' });
          return;
        }
        snapshot = result;
        const saved = await rememberNow(result.bounds);
        writeJson(res, 200, { ok: true, snapshot: result, saved, settings: state.settings });
        return;
      }
      case 'settings': {
        const settings = updateSettings({
          restoreOnStart: body.restoreOnStart,
          rememberManual: body.rememberManual,
        });
        writeJson(res, 200, { ok: true, settings, saved: state.saved, snapshot });
        return;
      }
      case 'save': {
        const fresh = await currentSnapshot(true);
        if (!fresh) {
          writeJson(res, 500, { ok: false, error: 'the desktop window could not be found' });
          return;
        }
        remember(fresh.bounds, true);
        if (saveTimer) {
          clearTimeout(saveTimer);
          timers.delete(saveTimer);
          saveTimer = null;
        }
        const pending = pendingSave;
        pendingSave = null;
        if (pending) await persist({ ...state, saved: pending });
        writeJson(res, 200, { ok: true, saved: state.saved, snapshot: fresh, settings: state.settings });
        return;
      }
      case 'restore': {
        if (!isBounds(state.saved)) {
          writeJson(res, 400, { ok: false, error: 'no remembered window bounds yet' });
          return;
        }
        const result = await applyBounds(state.saved);
        writeJson(res, result.ok ? 200 : 500, { ...result, saved: state.saved, settings: state.settings });
        return;
      }
      case 'center': {
        // Centre the requested size (the values being typed into the form), so
        // "centre" also applies the width and height the user just entered.
        // Without those values, keep the size the window has right now.
        const width = Number(body.width);
        const height = Number(body.height);
        let size = {};
        if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
          size = { width: Math.round(width), height: Math.round(height) };
        } else if (snapshot) {
          size = { width: snapshot.bounds.width, height: snapshot.bounds.height };
        } else {
          const current = await currentSnapshot(true);
          if (current) size = { width: current.bounds.width, height: current.bounds.height };
        }
        const fresh = snapshotFrom(await runAgent('center', size));
        if (!fresh) {
          writeJson(res, 500, { ok: false, error: 'the desktop window could not be found' });
          return;
        }
        snapshot = fresh;
        const saved = await rememberNow(fresh.bounds);
        writeJson(res, 200, { ok: true, snapshot: fresh, saved, settings: state.settings });
        return;
      }
      case 'reset': {
        const fresh = snapshotFrom(await runAgent('center', { width: 1280, height: 820 }));
        if (!fresh) {
          writeJson(res, 500, { ok: false, error: 'the desktop window could not be found' });
          return;
        }
        snapshot = fresh;
        const saved = await rememberNow(fresh.bounds);
        writeJson(res, 200, { ok: true, snapshot: fresh, saved, settings: state.settings });
        return;
      }
      case 'unmaximise': {
        const fresh = snapshotFrom(await runAgent('restore'));
        if (!fresh) {
          writeJson(res, 500, { ok: false, error: 'the desktop window could not be found' });
          return;
        }
        snapshot = fresh;
        writeJson(res, 200, { ok: true, snapshot: fresh, saved: state.saved, settings: state.settings });
        return;
      }
      case 'boot': {
        // The renderer pings this as soon as its module runs, which is the
        // earliest moment the page exists. If the boot restore already failed
        // (for example because the window was still hidden), this is the cue to
        // try again; once it is done this is a no-op.
        void bootRestore('boot-ping');
        writeJson(res, 200, {
          ok: true,
          boot: bootSummary(),
          saved: state.saved,
          settings: state.settings,
        });
        return;
      }

      default:
        writeJson(res, 404, { ok: false, error: `unknown endpoint: ${action}` });
    }
  }

  const removeRoute = webServer.register({
    kind: 'prefix',
    path: ROUTE_PATH,
    // WebServer authenticates every route before calling the handler; the
    // default is 'required', stated here explicitly so the contract cannot
    // silently drift. The admitted peer is passed as the third argument.
    auth: 'required',
    handler: (req, res) => {
      let pathname;
      try {
        pathname = new URL(req.url ?? '/', 'http://dsh.internal').pathname;
      } catch {
        writeJson(res, 400, { ok: false, error: 'invalid request url' });
        return;
      }
      handleRequest(req, res, pathname).catch((error) => {
        log(`request failed: ${error?.stack ?? error}`);
        if (!res.headersSent) writeJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        else res.end();
      });
    },
  });

  ctx.effect(() => () => {
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    stopWatcher();
    removeRoute();
  }, 'window-bounds: routes and watcher');

  void (async () => {
    await ensureLoaded();
    void rotateLog();
    startWatcher();
    await bootRestore('startup');
  })().catch((error) => log(`startup failed: ${error?.stack ?? error}`));
}
