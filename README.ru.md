# system-monitoring-widgets

[English](#english) | [Русский](#русский)

<a id="english"></a>

## English

Cross-platform mini widgets for system monitoring, built with Electron for **Windows 10/11** and **Linux (Ubuntu)**. Three borderless always-on-top widgets: **System** (CPU/RAM/GPU/swap), **Network & Time**, **Disks**.

### Features

- **Desktop widgets** — frameless, draggable, positions are remembered.
- **Always on top** — global switch in the tray menu.
- **Themes** — Glass (translucent glass, acrylic blur on Windows 11), Neon HUD (terminal-style glow), and Ubuntu (Yaru): flat GNOME/libadwaita style with Ubuntu orange accents.
- **Tray** — enable/disable each widget, theme, autostart, quit.
- **Disks** — usage, free space, read/write speed; **click a disk to open it** in the file manager.
- **System** — click the widget title to open Task Manager (Windows) / system monitor (Linux).
- **Network** — LAN and public WAN IP, gateway, Wi-Fi SSID and signal, ping, speeds and total traffic.
- **GPU** — auto-detection: NVIDIA (`nvidia-smi`), AMD on Linux (sysfs `amdgpu`), any vendor on Windows (GPU Engine/Adapter Memory counters).
- **Auto-update** — checks GitHub Releases 10 seconds after startup in the packaged app and offers download/restart. Disabled in `npm start`.

### Quick start

```bash
npm install
npm start        # build + run
```

Node.js ≥ 18 is required.

### Building installers

```bash
npm run dist:win     # NSIS installer (release/*.exe)
npm run dist:linux   # .deb + AppImage (release/*) — run this on Linux
npm run dist         # all targets
```

Linux packages must be built **on Linux** (Windows cannot run the Linux `mksquashfs`/`fpm` toolchain correctly). On Ubuntu, `fpm` may be needed for the `deb` target:

```bash
sudo apt install ruby-dev build-essential && sudo gem install fpm
```

### Project structure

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

### Cross-platform notes

| | Windows 10/11 | Ubuntu/Linux |
|---|---|---|
| CPU/RAM/network/disks | WMI/registry (systeminformation) | /proc, sysfs |
| GPU load/VRAM | GPU Engine counters (any vendor) | NVIDIA: nvidia-smi; AMD: sysfs amdgpu |
| GPU temperature | NVIDIA only (nvidia-smi) | NVIDIA + AMD (hwmon) |
| CPU temperature | depends on WMI sensor (may be «—») | lm-sensors |
| Disk activity | PhysicalDisk counters (locale-independent) | /proc/diskstats |
| Background blur | Windows 11 — acrylic; Win10 — translucency | translucency (may differ on Wayland) |
| Tray | native | GNOME requires the AppIndicator extension |

### Development

```bash
npm run typecheck   # check main + renderer types
npm run build       # build without running
npm run icon        # regenerate tray PNG icons
```

### Troubleshooting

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

### Version and build size

Version is pinned to **0.1.0**. `electron-builder.yml` keeps only the Russian Chromium locale (`electronLanguages: [ru]`) and uses `compression: maximum`. Installer size is about 71 MB.

<a id="русский"></a>

## Русский

Кроссплатформенные мини-виджеты мониторинга системы на Electron для **Windows 10/11** и **Linux (Ubuntu)**. Три безрамочных виджета поверх окон: **Система** (CPU/RAM/GPU/swap), **Сеть · Время**, **Диски**.

### Возможности

- **Виджеты на рабочем столе** — безрамочные, перетаскиваются мышью, позиции запоминаются.
- **Режим «поверх всех окон»** — глобальный переключатель в трее.
- **Темы** — Glass (полупрозрачное стекло, на Windows 11 — с acrylic-размытием), Neon HUD (терминальная, со свечением) и Ubuntu (Yaru): плоский стиль GNOME/libadwaita, акцент — фирменный оранжевый Ubuntu.
- **Трей** — вкл/выкл каждого виджета отдельно, тема, автозапуск, выход.
- **Диски** — занятость, свободное место, скорость чтения/записи; **клик по диску открывает его** в проводнике/файловом менеджере.
- **Система** — клик по заголовку виджета открывает Диспетчер задач (Windows) / системный монитор (Linux).
- **Сеть** — IP (LAN + WAN/публичный), шлюз, SSID и сигнал Wi-Fi, ping, скорости и суммарный трафик.
- **GPU** — авто-детект: NVIDIA (`nvidia-smi`), AMD на Linux (sysfs `amdgpu`), любой вендор на Windows (счётчики GPU Engine/Adapter Memory).
- **Автообновление** — в собранной версии проверяет GitHub Releases через 10 секунд после старта и предлагает скачать и перезапустить. В `npm start` отключено.

### Быстрый старт

```bash
npm install
npm start        # сборка + запуск
```

Требуется Node.js ≥ 18.

### Сборка установщиков

```bash
npm run dist:win     # NSIS-установщик (release/*.exe)
npm run dist:linux   # .deb + AppImage (release/*) — собирать на Linux
npm run dist         # всё сразу
```

Linux-пакеты нужно собирать **на Linux**: на Windows не запускаются `mksquashfs`/`fpm`. На Ubuntu для цели `deb` может понадобиться `fpm`:

```bash
sudo apt install ruby-dev build-essential && sudo gem install fpm
```

### Структура

```
src/
├─ shared/types.ts          # общие типы (Snapshot, AppConfig, WidgetApi)
├─ main/                    # главный процесс, вся работа с системой
│  ├─ index.ts              # точка входа, IPC, автообновление
│  ├─ widgets.ts            # окна виджетов: позиции, show/hide, always-on-top
│  ├─ tray.ts               # меню трея
│  ├─ config.ts             # config.json в userData
│  ├─ metrics.ts            # poller: systeminformation → снапшот → рассылка
│  ├─ gpu/                  # провайдеры GPU: nvidia-smi / amdgpu sysfs / счётчики Windows
│  ├─ net-extra.ts          # SSID, сигнал Wi-Fi, ping шлюза
│  └─ diskio-linux.ts       # /proc/diskstats
├─ preload.ts               # contextBridge
└─ renderer/                # HTML/CSS/TS (esbuild бандлит страницы в IIFE)
   ├─ common/               # base.css, темы, chart.ts, widget.ts
   └─ system/ network/ disks/
```

- **TypeScript везде**; `tsc` компилирует главный процесс, `esbuild` — страницы.
- Рендерер изолирован (`contextIsolation`, без `nodeIntegration`), все системные вызовы — в главном процессе.
- Метрики: CPU/RAM/сеть — 1 с, диски — 2 с, GPU — 2 с, температуры/Wi-Fi/ping — 5 с.

### Кроссплатформенные нюансы

| Что | Windows 10/11 | Ubuntu/Linux |
|---|---|---|
| CPU/RAM/сеть/диски | WMI/реестр (systeminformation) | /proc, sysfs |
| GPU загрузка/VRAM | счётчики GPU Engine (любой вендор) | NVIDIA: nvidia-smi; AMD: sysfs amdgpu |
| GPU температура | только NVIDIA (nvidia-smi) | NVIDIA + AMD (hwmon) |
| Температура CPU | зависит от WMI-датчика (может быть «—») | lm-sensors |
| Активность дисков | счётчики PhysicalDisk (локали-независимые) | /proc/diskstats |
| Размытие фона | Windows 11 — acrylic; Win10 — полупрозрачность | полупрозрачность (Wayland может отличаться) |
| Трей | стандартный | GNOME требует расширение AppIndicator |

### Разработка

```bash
npm run typecheck   # проверка типов main + renderer
npm run build       # сборка без запуска
npm run icon        # перегенерация PNG-иконок трея
```

### Устранение неполадок

**`npx electron .` падает с "Electron failed to install correctly"** — в глобальном npm-конфиге включён `ignore-scripts=true`, поэтому postinstall Electron (скачивание бинарника) не выполняется. Два варианта:

```bash
# вариант 1: разрешить скрипты
npm config set ignore-scripts false
npm rebuild electron

# вариант 2: не трогать конфиг, скачать бинарник руками
node node_modules/electron/install.js
# если скрипт молча не сделал ничего — скачайте zip своей версии Electron
# (https://github.com/electron/electron/releases) и распакуйте в node_modules/electron/dist,
# затем создайте node_modules/electron/path.txt с содержимым: electron.exe
```

### Версия и размер сборки

Версия зафиксирована: **0.1.0**. В `electron-builder.yml` оставлена только русская локаль Chromium (`electronLanguages: [ru]`) и включено `compression: maximum`. Инсталлятор — около 71 МБ.
