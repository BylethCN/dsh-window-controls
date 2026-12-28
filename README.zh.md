# DeepSeek Harness 桌面窗口控制

[English](README.md) | **简体中文**

`dsh-window-controls` 是一个面向 **Windows 上的 DeepSeek Harness 桌面版**的插件：可以设置桌面窗口的大小与位置、套用预设，并记住窗口几何，让下次启动回到你离开时的样子。

安装后一切都在应用内的 **设置 → 窗口** 里完成，不需要终端。

## 功能

- **位置与大小** —— 填写 `X`、`Y`、`宽度`、`高度` 后点 **应用**。数值会被收敛到当前显示器的工作区内：最小 `520 × 600`，并且至少保留一半宽度和标题栏，窗口不会跑到无法找回的地方。
- **居中** —— 按上方填写的宽高把窗口摆到屏幕中间（留空则保持当前尺寸）。在任意输入框按 `Enter` 也会应用。
- **快速预设** —— 紧凑 `1000 × 700`、标准 `1280 × 820`、大 `1440 × 900`、左半屏、右半屏、宽屏 `75%`、填满屏幕。预设按窗口所在显示器的工作区计算，外接屏同样适用。
- **记忆** —— 两个默认开启的开关：
  - *启动桌面应用时恢复上次的大小* —— 等窗口真正出现后套用记忆的几何，再复查一次；如果被桌面壳自己的布局覆盖就重新应用。一旦发现窗口在别的位置（说明是你手动挪的）就立刻停手。插件在运行已久的应用里重载时不会被当作一次新启动，绝不会移动你正在使用的窗口。
  - *自动记住我手动调整后的窗口* —— 后台监视器轮询窗口，静止约 0.7 秒后把新的几何写入记忆。启动尚未稳定时桌面壳自己摆出的默认位置不会覆盖已记忆的值。
- **记住当前窗口 / 恢复记忆 / 恢复默认** —— 手动管理同一份记忆的按钮。
- **实时读数** —— 页面定时读取真实窗口矩形，手动拖动、缩放会在一两秒内反映出来；已最大化时会显示并可点 **取消最大化**。
- **中英双语界面** —— 跟随 DSH 当前语言；内置词典在 locale 服务不可用时也能正常显示中文。

## 运行要求

- **Windows**（通过 `powershell.exe` 调用 Win32，其他平台未适配）。
- **DeepSeek Harness 桌面版 0.3.x 或 0.4.x** —— 在 `0.3.0-rc.4` 与 `0.4.0-rc.1` 上开发和实测；清单声明 `engines.dsh: ^0.3.0-rc.4 || ^0.4.0-rc.1`。
- Windows PowerShell 5.1。插件用 `-NoProfile -NonInteractive -ExecutionPolicy Bypass` 调用；如果机器策略禁止 `Bypass`，窗口命令会失败。
- 仅限桌面应用。浏览器标签页打开同一个 Web GUI 时没有可移动的桌面窗口，页面会直接说明。

## 安装

### 从 npm 安装（推荐）

`dsh-window-controls` 已发布到 [npm](https://www.npmjs.com/package/dsh-window-controls)。插件市场会自动识别；命令行方式：

```sh
dsh plugin --profile desktop add dsh-window-controls
```

### 预构建发布包

每个版本也会附上预构建包：[dsh-window-controls.tgz](https://github.com/BylethCN/dsh-window-controls/releases/latest/download/dsh-window-controls.tgz)。如果 npm 不可达，插件市场会自动改用这个预构建包安装——不需要安装 Git、克隆仓库或本地构建。不走市场、手动安装时，下载上面的 `.tgz`，在 DSH 桌面版的 **插件 → 添加插件** 中选择它即可。这个包没有运行时依赖，也没有安装脚本。

### 从源码安装

从仓库安装时，pnpm 会用 Git 拉取源码，因此这条路径额外要求 `PATH` 里有 Git，并且能访问 GitHub。在 DSH 桌面版的 **插件** 页通过 **添加插件** 填入 `https://github.com/BylethCN/dsh-window-controls`（或选择一个本地仓库目录）。命令行方式：

```sh
dsh plugin --profile desktop add https://github.com/BylethCN/dsh-window-controls
```

如果 pnpm 对这个仓库报 `ERR_PNPM_GIT_FETCH_FAILED`，说明那台机器上 pnpm 无法用 Git 拉取（例如没装 Git，或者代理/防火墙挡住了 GitHub）。这是源码安装失败，不是插件本身出错：改用上面的预构建 `.tgz` 即可。

如果 **设置 → 窗口** 还没出现，重启一次 DSH。插件页中该插件的条目也能进入这一设置页。

### 移动工作区之后

本地安装的 bundle 在 profile 里是一条 `link:` 依赖加一个目录 junction。把插件所在文件夹移动或改名后链接会失效，DSH 会提示该 bundle 无法解析——这时从新位置重新安装即可（`remove_bundle`，再用新的绝对路径 `install_bundle`）。记忆文件保存在 profile 目录里，不会丢。

## 记忆存在哪里

状态保存在当前 DSH profile 目录下的 `window-bounds.json`（通常位于 `%DSH_HOME%\profiles\<profile>`）。桌面壳不会向 Host 进程导出 `DSH_PROFILE_DIR`，所以插件从壳的启动参数（`<DSH 安装目录> <profile 目录> <运行时>`）里恢复 profile 路径，找不到时再依次退回 `%DSH_PROFILE_DIR%` 与 `%DSH_HOME%\profiles\<profile>`。

```json
{
  "version": 2,
  "settings": { "restoreOnStart": true, "rememberManual": true },
  "saved": { "x": 240, "y": 66, "width": 1440, "height": 900, "maximized": false, "savedAt": "…" },
  "lastRestore": { "at": "…", "applied": true, "reason": "placed" }
}
```

版本 1 的文件可以直接读取。旁边还有诊断日志 `window-bounds.log`（超过 128 KiB 时轮转为 `.1`），记录加载、监视器事件、每次恢复决策和写入失败。**记忆** 区域会显示最近一次启动恢复的结果以及日志路径。

### 启动恢复结果（`reason`）

| `reason` | 含义 |
| --- | --- |
| `placed` | 已套用记忆的几何，并且复查后仍然保持。 |
| `already-placed` | 窗口本来就在记忆的几何上。 |
| `restore-disabled` / `nothing-saved` | 启动恢复已关闭，或还没有记忆过。 |
| `stale-launch` | 应用已经运行超过三分钟——这是插件热重载而不是新启动，所以没有动窗口。 |
| `user-took-over` | 窗口既不在桌面壳的默认位置也不是记忆目标，插件认为是你手动移动了它并停止。 |
| `attempts-exhausted` / `timeout` / `window-never-appeared` / `window-never-visible` | 桌面壳始终没有稳定在记忆的几何上，具体看日志。 |
| `error` | agent 或 PowerShell 出错，详情在日志里。 |

## 工作原理

渲染进程没有原生窗口 API，所以工作放在 Host 侧：

- **`index.js`** —— 在 DSH WebServer 上注册前缀路由 `/window-bounds/api` 并声明 `auth: 'required'`：`GET state`，`POST apply | center | preset | settings | save | restore | reset | unmaximise | boot`。认证以及 Host/Origin 校验由 WebServer 在进入处理器之前统一完成，插件不读 Cookie、也不调用任何 connection 辅助方法。它还负责状态文件、诊断日志、几何监视器和启动状态机；页面加载时会 ping `POST boot`，因此刷新页面也能修正漂移的窗口。
- **`agent.ps1`** —— 一个调用 Win32 的 PowerShell 小助手。它从 Host 进程沿父进程链向上找桌面窗口，用 `SetWindowPos`（`SWP_NOZORDER | SWP_NOACTIVATE`，从不抢焦点）摆位，并用 `DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)` 读取可见边缘，所以数值是屏幕上看得到的矩形，不包含不可见的缩放边框。桌面壳的进程拥有多个顶层窗口，短命辅助进程也有自己不可见的 Chromium 窗口；agent 会按窗口类别和标题排序，让真正的 `BrowserWindow`（类名 `Chrome_WidgetWin_1`、有文档标题）优先于辅助表面（`Chrome_WidgetWin_0`、无标题），并且只接受来自祖先进程链的隐藏窗口——这样在桌面壳还没显示窗口的那几秒也能定位到它。
- **`client.js`** —— 注册到 `slots` → `settings.section` 的设置页（id `window-bounds`，order 30）。纯 `React.createElement`，只用主题 token，内置 `en`、`en-US`、`zh`、`zh-CN`、`zh-Hans`、`zh-Hant`、`zh-TW`、`zh-HK` 词典。

一次性动作每次调用都会起一个 `powershell.exe` 并输出一行 JSON。监视器是独立常驻进程，输出 `ready` / `waiting` / `change` / `fatal` 行——桌面壳真正显示窗口时还会再报一次 `ready`——异常退出时按退避策略重启。

## 隐私

没有第三方依赖、不发网络请求、没有遥测。插件只读写 profile 目录里的那两个文件，并且只通过自己的路由与本机 DSH 页面通信；窗口几何由本机运行的 PowerShell 助手获取。

## 开发与测试

需要 Node.js 24+。`npm test` 会用桩模块加载器检查客户端 bundle，或者通过 `WINDOW_BOUNDS_AGENT_JS` 测试接缝用 `test/fake-agent.mjs` 驱动 Host 半边；测试使用临时 profile 目录和假窗口，不会移动真实的桌面窗口：

| 测试 | 覆盖内容 |
| --- | --- |
| `test/client-load-test.mjs` | 模块 id、slot 注册、词典与标签语言 |
| `test/restore-boot-test.mjs` | 隐藏窗口 → 显示 → 被壳覆盖 → 重试并恢复 |
| `test/restore-skip-test.mjs` | 热重载（`stale-launch`）不移动窗口 |
| `test/watch-remember-test.mjs` | 监视器 `change` → 防抖 → 写入记忆 |

`npm pack --dry-run` 可以查看实际打包发布的运行时文件。

真实窗口路径已在 Windows + DSH Desktop 0.3.0-rc.4 上验证：冷启动后恢复记忆、热重载不移动窗口、应用/居中/预设/恢复记忆各按钮，以及未认证访问 `/window-bounds/api/state` 被 WebServer 以 `401` 拒绝。

1.3.0 也在 DSH Desktop 0.4.0-rc.1 上验证过：插件在新运行时中成功加载，`window-bounds` 设置分区已注册并处于 active 状态，未认证访问 `/window-bounds/api/state` 返回 `401`，watcher 正常启动，并通过 agent 把窗口设置为记忆的几何。

## 卸载

通过插件管理器移除即可。profile 里的 `window-bounds.json` 与 `window-bounds.log` 会保留，重新安装后记忆仍在。

## 许可证

[MIT](LICENSE) © 2026 BylethCN
