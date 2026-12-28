# Window Controls for DeepSeek Harness Desktop

**English** | [简体中文](README.zh.md)

`dsh-window-controls` is a plugin for **DeepSeek Harness Desktop on Windows**. It lets you set the size and position of the desktop window, apply presets, and remember the geometry so the next launch opens where you left it.

Everything lives in **Settings → Window** inside the app. No terminal needed after installation.

## Features

- **Position and size** — enter `X`, `Y`, `width` and `height` and press **Apply**. Values are clamped to the current monitor's work area; the minimum is `520 × 600`, and the window is kept on screen so it can never be lost (at least half its width and its title bar stay reachable).
- **Centre** — centres the window using the width and height currently typed in the form (the current size when they are empty). `Enter` in any field applies the values too.
- **Presets** — Compact `1000 × 700`, Standard `1280 × 820`, Large `1440 × 900`, Left half, Right half, Wide `75%`, and Fill screen. They are computed from the work area of the monitor the window is on, so they also work on secondary displays.
- **Remember** — two switches, both on by default:
  - *Restore the last size when the desktop app starts* — waits for the window to appear, applies the remembered geometry, then re-checks it and re-applies if the shell has overwritten it. It stops as soon as the window is somewhere else because you moved it. A plugin reload inside a long-running app is never treated as a launch, so it never moves a window you are using.
  - *Remember size changes I make by hand* — a background watcher polls the window and saves new geometry after a short debounce. Changes made by the shell while startup is still settling do not overwrite the saved geometry.
- **Remember current / Restore saved / Reset to default** — explicit buttons for the same state.
- **Live readout** — the page polls the real window rectangle, so dragging or resizing by hand is reflected within a couple of seconds. The maximised state is shown and can be undone with **Restore**.
- **Bilingual UI** — English and 简体中文, following the active DSH locale; built-in dictionaries keep the page readable even when the locale service is unavailable.

## Requirements

- **Windows** (Win32 calls through `powershell.exe`; nothing else is wired up).
- **DeepSeek Harness Desktop 0.3.x or 0.4.x** — developed and tested on `0.3.0-rc.4` and `0.4.0-rc.1`; the manifest declares `engines.dsh: ^0.3.0-rc.4 || ^0.4.0-rc.1`.
- Windows PowerShell 5.1. The plugin invokes it with `-NoProfile -NonInteractive -ExecutionPolicy Bypass`; a machine policy that blocks `Bypass` would prevent window commands.
- The desktop app only. A browser tab pointed at the web GUI has no desktop window to move, and the page says so.

## Install

### From npm (recommended)

`dsh-window-controls` is published on [npm](https://www.npmjs.com/package/dsh-window-controls). The plugin market picks it up automatically; from the CLI:

```sh
dsh plugin --profile desktop add dsh-window-controls
```

### Prebuilt release package

Every release also ships a prebuilt archive: [dsh-window-controls.tgz](https://github.com/BylethCN/dsh-window-controls/releases/latest/download/dsh-window-controls.tgz). If npm is unreachable, the plugin market installs this archive automatically — no Git installation, checkout or local build is needed. To install it by hand without the market, download that `.tgz` and add it through **Plugins → Add plugin** in DSH Desktop. The package has no runtime dependencies and no install scripts.

### From source

Installing from the repository makes pnpm fetch it with Git, so this form additionally requires Git on `PATH` and Git/HTTPS access to GitHub. In DSH Desktop open the **Plugins** page and add `https://github.com/BylethCN/dsh-window-controls` through **Add plugin** (or choose a local checkout folder). From the CLI:

```sh
dsh plugin --profile desktop add https://github.com/BylethCN/dsh-window-controls
```

If pnpm reports `ERR_PNPM_GIT_FETCH_FAILED` for this repository, pnpm could not fetch it with Git on that machine (for example Git is not installed, or a proxy/firewall blocks GitHub). That is a source-install failure, not a plugin error: install the prebuilt `.tgz` above instead.

If **Settings → Window** does not appear yet, restart DSH once. The page is also reachable from the plugin's entry on the Plugins page.

### Moving the workspace

A local bundle is installed as a `link:` dependency with a directory junction in the profile. Moving or renaming the folder breaks that link and DSH reports the bundle as unavailable — reinstall it from the new location (`remove_bundle`, then `install_bundle` with the new absolute path). The remembered geometry lives in the profile and is not lost.

## Remembered state

The plugin stores its state in `window-bounds.json` inside the active DSH profile directory (normally `%DSH_HOME%\profiles\<profile>`). The desktop shell does not export `DSH_PROFILE_DIR` to the Host process, so the plugin recovers the profile directory from the shell's launch arguments (`<dsh install> <profile dir> <runtime>`), falling back to `%DSH_PROFILE_DIR%` and then `%DSH_HOME%\profiles\<profile>`.

```json
{
  "version": 2,
  "settings": { "restoreOnStart": true, "rememberManual": true },
  "saved": { "x": 240, "y": 66, "width": 1440, "height": 900, "maximized": false, "savedAt": "…" },
  "lastRestore": { "at": "…", "applied": true, "reason": "placed" }
}
```

Version 1 files are read as-is. A diagnostic log sits next to it as `window-bounds.log` (rotated to `.1` past 128 KiB); it records loading, watcher events, every restore decision and failed writes. The Settings page shows the last restore outcome and the log path under **Remember**.

### Startup restore outcomes

| `reason` | Meaning |
| --- | --- |
| `placed` | The remembered geometry was applied and survived the re-check. |
| `already-placed` | The window was already at the remembered geometry. |
| `restore-disabled` / `nothing-saved` | Switched off, or no geometry remembered yet. |
| `stale-launch` | The app had been running for more than three minutes — a plugin reload, not a launch — so the window was left alone. |
| `user-took-over` | The window ended up somewhere that is neither the shell baseline nor the remembered target; the plugin assumed you moved it and stopped. |
| `attempts-exhausted` / `timeout` / `window-never-appeared` / `window-never-visible` | The shell never settled on the remembered geometry; see the log. |
| `error` | The agent or PowerShell failed; details are in the log. |

## How it works

The renderer has no native window API, so the work happens on the Host side:

- **`index.js`** — registers a prefix HTTP route `/window-bounds/api` on the DSH web server with `auth: 'required'`: `GET state`, `POST apply | center | preset | settings | save | restore | reset | unmaximise | boot`. Authentication and Host/Origin checks are done by the WebServer itself before the handler runs; the plugin reads no cookies and calls no connection helper. It also owns the state file, the diagnostic log, the geometry watcher and the startup state machine. The page pings `POST boot` when it loads so a page reload also repairs a window that drifted.
- **`agent.ps1`** — a small PowerShell helper that talks to Win32. It walks up from the Host process to find the desktop window, then uses `SetWindowPos` with `SWP_NOZORDER | SWP_NOACTIVATE` (never steals focus) and `DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)` so the numbers are the visible edges rather than the invisible resize border. The shell's process owns several top-level windows and short-lived helper processes have invisible Chromium windows of their own; the agent ranks a process's windows so the real `BrowserWindow` (class `Chrome_WidgetWin_1`, with a document title) beats helper surfaces (`Chrome_WidgetWin_0`, untitled), and accepts a hidden window only from ancestors — which makes the window targetable during the seconds before the shell shows it.
- **`client.js`** — the Settings page registered into `slots` → `settings.section` (id `window-bounds`, order 30). Plain `React.createElement`, theme tokens only, local dictionaries for `en`, `en-US`, `zh`, `zh-CN`, `zh-Hans`, `zh-Hant`, `zh-TW`, `zh-HK`.

One-shot actions spawn `powershell.exe` per call and print a single JSON line. The watcher is a separate long-running process that emits `ready` / `waiting` / `change` / `fatal` lines — including a fresh `ready` when the shell finally shows the window — and is restarted with backoff if it dies.

## Privacy

No dependencies, no network requests, no telemetry. The plugin reads and writes only its two files in the profile directory and talks only to the local DSH page through its own route. Window geometry is obtained by spawning the bundled PowerShell helper on the local machine.

## Development and tests

Requires Node.js 24+. `npm test` loads the client bundle with a stub module loader or drives the Host half against `test/fake-agent.mjs` (selected with the `WINDOW_BOUNDS_AGENT_JS` test seam). The tests use temporary profile directories and a fake window, so they never move the real desktop window:

| Test | What it covers |
| --- | --- |
| `test/client-load-test.mjs` | module id, slot registration, locale dictionaries and label language |
| `test/restore-boot-test.mjs` | hidden window → shown → shell overwrites geometry → retried and restored |
| `test/restore-skip-test.mjs` | a hot reload (`stale-launch`) never moves the window |
| `test/watch-remember-test.mjs` | watcher `change` → debounce → geometry persisted |

`npm pack --dry-run` lists exactly the runtime files shipped in the package.

The real window path was verified on Windows with DSH Desktop 0.3.0-rc.4: startup restore after a cold restart, hot reload untouched, manual apply/centre/preset/restore, and unauthenticated requests to `/window-bounds/api/state` rejected by the WebServer with `401`.

Version 1.3.0 was also verified on DSH Desktop 0.4.0-rc.1: the plugin loaded against the new runtime, the `window-bounds` settings section was registered and active, the unauthenticated `/window-bounds/api/state` request returned `401`, the watcher started, and the window was moved to the remembered geometry with the agent.

## Uninstall

Remove the plugin through the plugin manager. The profile's `window-bounds.json` and `window-bounds.log` are left behind, so reinstalling keeps your geometry.

## License

[MIT](LICENSE) © 2026 BylethCN
