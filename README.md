<div align="center">

<img src="build/appicon.png" width="120" alt="Nens" />

# Nens

**A lighter Lens — a desktop Kubernetes client that ships as one binary**

[![Release](https://img.shields.io/github/v/release/khanhsnd/nens-k8s?label=release&color=2563eb)](https://github.com/khanhsnd/nens-k8s/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/khanhsnd/nens-k8s/total?color=16a34a)](https://github.com/khanhsnd/nens-k8s/releases)
[![Go](https://img.shields.io/badge/go-1.25%2B-00ADD8)](go.mod)
[![Wails](https://img.shields.io/badge/wails-v2.13.0-df0000)](https://wails.io)
[![Stars](https://img.shields.io/github/stars/khanhsnd/nens-k8s?style=flat)](https://github.com/khanhsnd/nens-k8s/stargazers)

## Download

[Windows x64 (.exe)](https://github.com/khanhsnd/nens-k8s/releases/latest) ·
[Windows x64 portable (.zip)](https://github.com/khanhsnd/nens-k8s/releases/latest) ·
[macOS universal (.zip)](https://github.com/khanhsnd/nens-k8s/releases/latest) ·
[Linux x64 (.tar.gz)](https://github.com/khanhsnd/nens-k8s/releases/latest)

Asset names carry the version, so every link opens the same latest-release page.

</div>

> **macOS note**: Nens is not signed with an Apple Developer certificate, so macOS may block the app. Run this after unzipping:
>
> ```bash
> xattr -dr com.apple.quarantine /Applications/nens.app
> ```

Built with [Wails v2](https://wails.io) (Go + React), so there is no Electron bundle behind it.

## What it does

- Connect to any context in your kubeconfig, add or paste extra kubeconfig files
- Live resource tables backed by informers, virtualized, with Excel-style cell selection
- YAML view, edit and server-side apply; create new objects from templates
- ConfigMap and Secret data as a form: masked Secret values, text/base64 per key, add/remove keys
- Container logs and an interactive shell as dockable panels
- Port forwarding
- API discovery, so CRDs show up as first-class kinds
- Cluster overview with node/pod metrics from `metrics.k8s.io`
- Helm releases: list, values, history, rollback, uninstall

## Install

Download the asset for your platform from the latest release:

```
https://github.com/khanhsnd/nens-k8s/releases/latest
```

Nothing is signed or notarized yet, so each platform needs one extra step.

### Windows 10/11 x64 — `nens-<version>-windows-x64-setup.exe`

Run the installer. SmartScreen will warn: **More info** → **Run anyway**.

### Windows 10/11 x64, portable — `nens-<version>-windows-x64-portable.zip`

No installer and no administrator prompt: unzip anywhere (a USB stick works) and run `nens.exe`.
It needs the WebView2 runtime, which Windows 10/11 already ship. Settings and imported kubeconfigs
still live in `%AppData%\Nens`, so the installed and the portable copy share them.

### macOS 12+ universal — `nens-<version>-macos-universal.zip`

Unzip and move `nens.app` to Applications — or install it from the tap:

```bash
brew install --cask khanhsnd/tap/nens
```

Either way the app is unsigned, so Gatekeeper needs the quarantine flag cleared on first run:

```bash
xattr -dr com.apple.quarantine /Applications/nens.app
```

### Linux x64 — `nens-<version>-linux-x64.tar.gz`

Needs GTK3 and WebKit2GTK 4.0. On Debian/Ubuntu:

```bash
sudo apt install libgtk-3-0 libwebkit2gtk-4.0-37
```

Ubuntu 24.04 and later dropped that package — there build from source with
`wails build -platform linux/amd64 -tags webkit2_41` against `libwebkit2gtk-4.1-dev`.

Then unpack and run:

```bash
tar -xzf nens-*-linux-x64.tar.gz && ./nens-*-linux-x64/nens
```

Every release ships a `checksums.txt` you can verify a download against.

## Update

**Settings → Updates** checks GitHub Releases on demand — it never polls in the background.

- **Windows** — *Install and restart* downloads and installs the new version in place.
- **Windows portable** — the button opens the release page; download the new zip and replace `nens.exe`.
- **macOS / Linux** — the button opens the release page; download the new asset and repeat the install steps above.

## Troubleshooting

Everything Nens writes about itself is in one folder — **Settings → Open folder**, or `%AppData%\Nens`
on Windows (paste it into the Explorer address bar):

| File | What it holds |
| --- | --- |
| `nens.log` | Everything the app logs; the previous file rolls to `nens.log.1` at 4 MiB |
| `nens-hang.txt` | Written when the window stops responding: every goroutine's stack at that moment |
| `nens-crash.txt` | A fatal Go error's trace, when the app vanished instead of freezing |
| `webview2.log` | WebView2's own log — only when started with `NENS_WEBVIEW_LOG=1` (below) |

Before 0.2.4 the Windows build wrote nothing to `nens.log` — the file existed and stayed at 0 KB.
Update first if that is what you see.

None of them carries a token, a kubeconfig credential or an object's contents, so they are safe to
attach to an issue.

### The window opens frozen, or never opens

Each launch writes these lines in order. The last one in `nens.log` says how far it got:

1. `nens starting` — with the Windows build and the `webview2` runtime version. `not installed` there
   is the answer: install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
2. `window and webview created`
3. `page loaded`
4. `frontend running` — the UI rendered.

If the window then freezes, `the window stopped responding` follows within two minutes and points
at `nens-hang.txt`; send both files.

A GPU driver that hangs WebView2 looks exactly like this. To try without hardware acceleration,
start Nens from PowerShell with:

```powershell
$env:NENS_DISABLE_GPU = '1'; & "$env:ProgramFiles\Nens\nens.exe"
```

For a per-user install the exe is in `$env:LOCALAPPDATA\Programs\Nens`; for the portable zip, wherever
it was unzipped. `nens starting … gpu_disabled=true` in the log confirms it took effect. Add
`$env:NENS_LOG_LEVEL = 'debug'` the same way for a more detailed log, and
`$env:NENS_WEBVIEW_LOG = '1'` for WebView2's own log in `webview2.log`.

Windows keeps its own record of a frozen window, with no change to Nens: **Event Viewer → Windows
Logs → Application**, filtered to *Application Hang* (event 1002) and *Application Error* (event
1000) for `nens.exe` or `msedgewebview2.exe`. A faulting module named there — often an antivirus or
screen-overlay DLL — is usually the whole answer.

## Build from source

Needs Go 1.25+, Node with pnpm, and the [Wails CLI](https://wails.io/docs/gettingstarted/installation).

```bash
wails dev
```

```bash
wails build
```

## Donate 🙏

This is a free side project

[![Buy me a coffee on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/khanhsnd)

```
https://ko-fi.com/khanhsnd
```

No paywall, no telemetry, no nagging — the button stays here and that's it.
