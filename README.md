# system-monitoring-widgets

[Русский / bilingual version](README.ru.md)

Cross-platform mini widgets for system monitoring, built with Electron for **Windows 10/11** and **Linux (Ubuntu)**. Three borderless always-on-top widgets: **System** (CPU/RAM/GPU/swap), **Network & Time**, **Disks**.

## Features

- **Desktop widgets** — frameless, draggable, positions are remembered.
- **Always on top** — global switch in the tray menu.
- **Themes** — Glass (translucent glass, acrylic blur on Windows 11), Neon HUD (terminal-style glow), and Ubuntu (Yaru): flat GNOME/libadwaita style with Ubuntu orange accents.
- **Tray** — enable/disable each widget, theme, autostart, quit.
- **Disks** — usage, free space, read/write speed; **click a disk to open it** in the file manager.
- **System** — click the widget title to open Task Manager (Windows) / system monitor (Linux).
- **Network** — LAN and public WAN IP, gateway, Wi-Fi SSID and signal, ping, speeds and total traffic.
- **GPU** — auto-detection: NVIDIA (`nvidia-smi`), AMD on Linux (sysfs `amdgpu`), any vendor on Windows (GPU Engine/Adapter Memory counters).
- **Auto-update** — checks GitHub Releases 10 seconds after startup in the packaged app and offers download/restart. Disabled in `npm start`.

## Quick start

```bash
npm install
npm start        # build + run
```

Node.js ≥ 18 is required.

## Building installers

```bash
npm run dist:win     # NSIS installer (release/*.exe)
npm run dist:linux   # .deb + AppImage (release/*) — run this on Linux
npm run dist         # all targets
```

Linux packages must be built **on Linux** (Windows cannot run the Linux `mksquashfs`/`fpm` toolchain correctly). On Ubuntu, `fpm` may be needed for the `deb` target:

```bash
sudo apt install ruby-dev build-essential && sudo gem install fpm
```

## Project structure

```
src/
├─ shared/types.ts          # shared types (Snapshot, AppConfig, WidgetApi)
├─ main/                    # main process: all system work
│  ├─ index.ts              # entry point, IPC, auto-update
│  ├─ widgets.ts            # windows: positions, show/hide, always-on-top
│  ├─ tray.ts               # tray menu
│  ├─ config.ts             # config.json in userData
│  ├─ metrics.ts            # poller: systeminformation -> snapshot -> broadcast
│  ├─ gpu/                  # GPU providers: nvidia-smi / amdgpu sysfs / Windows counters
│  ├─ net-extra.ts          # SSID, Wi-Fi signal, gateway ping
│  └─ diskio-linux.ts       # /proc/diskstats
├─ preload.ts               # contextBridge
└─ renderer/                # HTML/CSS/TS (esbuild bundles pages into IIFE)
   ├─ common/               # base.css, themes, chart.ts, widget.ts
   └─ system/ network/ disks/
```

- **TypeScript everywhere**; `tsc` compiles the main process, `esbuild` bundles the pages.
- Renderer is isolated (`contextIsolation`, no `nodeIntegration`); all system calls live in the main process.
- Metrics: CPU/RAM/network — 1 s, disks — 2 s, GPU — 2 s, temperatures/Wi-Fi/ping — 5 s.

## Cross-platform notes

| | Windows 10/11 | Ubuntu/Linux |
|---|---|---|
| CPU/RAM/network/disks | WMI/registry (systeminformation) | /proc, sysfs |
| GPU load/VRAM | GPU Engine counters (any vendor) | NVIDIA: nvidia-smi; AMD: sysfs amdgpu |
| GPU temperature | NVIDIA only (nvidia-smi) | NVIDIA + AMD (hwmon) |
| CPU temperature | depends on WMI sensor (may be «—») | lm-sensors |
| Disk activity | PhysicalDisk counters (locale-independent) | /proc/diskstats |
| Background blur | Windows 11 — acrylic; Win10 — translucency | translucency (may differ on Wayland) |
| Tray | native | GNOME requires the AppIndicator extension |

## Development

```bash
npm run typecheck   # check main + renderer types
npm run build       # build without running
npm run icon        # regenerate tray PNG icons
```

## Troubleshooting

**`npx electron .` fails with "Electron failed to install correctly"** — the global npm config has `ignore-scripts=true`, so Electron's postinstall download is skipped. Either:

```bash
# option 1: allow scripts
npm config set ignore-scripts false
npm rebuild electron

# option 2: keep the config and fetch the binary manually
node node_modules/electron/install.js
# if it does nothing, download the zip for your version from
# https://github.com/electron/electron/releases and extract it into
# node_modules/electron/dist, then write "electron.exe" into node_modules/electron/path.txt
```

## Auto-update

`electron-updater` with the GitHub Releases provider (`Groghrus/system-monitoring-widgets`) is enabled. The packaged app checks for updates 10 seconds after startup and offers to download and restart. Checks are disabled in `npm start`.

To publish an update, attach the artifacts from `release/` to a GitHub Release: the installer, `latest.yml` and `.blockmap` for Windows; `.deb`/AppImage and `latest-linux.yml` for Linux. electron-builder generates these automatically.

## Version and build size

Version is pinned to **0.1.0**. `electron-builder.yml` keeps only the Russian Chromium locale (`electronLanguages: [ru]`) and uses `compression: maximum`. Installer size is about 71 MB.
