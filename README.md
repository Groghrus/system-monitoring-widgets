# system-monitoring-widgets

Кроссплатформенные мини-виджеты мониторинга системы на Electron для **Windows 10/11** и **Linux (Ubuntu)**.
Три безрамочных виджета поверх окон: **Система** (CPU/RAM/GPU/swap), **Сеть · Время**, **Диски**.

## Возможности

- **Виджеты на рабочем столе** — безрамочные, перетаскиваются мышью, позиции запоминаются.
- **Режим «поверх всех окон»** — глобальный переключатель в трее.
- **Темы** — Glass (полупрозрачное стекло, на Windows 11 — с acrylic-размытием), Neon HUD (терминальная, со свечением) и Ubuntu (Yaru): плоский стиль GNOME/libadwaita, акцент — фирменный оранжевый Ubuntu.
- **Трей** — вкл/выкл каждого виджета отдельно, тема, автозапуск, выход.
- **Диски** — занятость, свободное место, скорость чтения/записи; **клик по диску открывает его** в проводнике/файловом менеджере.
- **Система** — клик по заголовку виджета открывает Диспетчер задач (Windows) / системный монитор (Linux).
- **Сеть** — IP (LAN + WAN/публичный, как Rainmeter), шлюз, SSID и сигнал Wi-Fi, ping, скорости и суммарный трафик.
- **GPU** — авто-детект: NVIDIA (`nvidia-smi`), AMD на Linux (sysfs `amdgpu`), любой вендор на Windows (счётчики GPU Engine/Adapter Memory).

## Быстрый старт

```bash
npm install
npm start        # сборка + запуск
```

Требуется Node.js ≥ 18.

## Сборка установщиков

```bash
npm run dist:win     # NSIS-установщик (release/*.exe)
npm run dist:linux   # .deb + AppImage (release/*)
npm run dist         # всё сразу
```

## Структура

```
src/
├─ shared/types.ts          # общие типы (Snapshot, AppConfig, WidgetApi)
├─ main/                   # главный процесс (Node.js, вся работа с системой)
│  ├─ index.ts             # точка входа, IPC
│  ├─ widgets.ts           # окна виджетов: позиции, show/hide, always-on-top
│  ├─ tray.ts              # меню трея
│  ├─ config.ts            # config.json в userData
│  ├─ metrics.ts           # poller: systeminformation → снапшот → рассылка
│  ├─ gpu/                 # провайдеры GPU: nvidia-smi / amdgpu sysfs / счётчики Windows
│  ├─ net-extra.ts         # SSID, сигнал Wi-Fi, ping шлюза
│  └─ diskio-linux.ts      # /proc/diskstats
├─ preload.ts              # contextBridge
└─ renderer/               # HTML/CSS/TS (esbuild бандлит страницы в IIFE)
   ├─ common/              # base.css, темы, chart.ts, widget.ts
   ├─ system/ network/ disks/
```

- **TypeScript везде**; `tsc` компилирует главный процесс, `esbuild` — страницы.
- Рендерер изолирован (`contextIsolation`, без `nodeIntegration`), все системные вызовы — в главном процессе.
- Метрики: CPU/RAM/сеть — 1 с, диски — 2 с, GPU — 2 с, температуры/Wi-Fi/ping — 5 с.

## Кроссплатформенные нюансы

| Что | Windows 10/11 | Ubuntu/Linux |
|---|---|---|
| CPU/RAM/сеть/диски | WMI/реестр (systeminformation) | /proc, sysfs |
| GPU загрузка/VRAM | счётчики GPU Engine (любой вендор) | NVIDIA: nvidia-smi; AMD: sysfs amdgpu |
| GPU температура | только NVIDIA (nvidia-smi) | NVIDIA + AMD (hwmon) |
| Температура CPU | зависит от WMI-датчика (может быть «—») | lm-sensors |
| Активность дисков | счётчики PhysicalDisk (локали-независимые) | /proc/diskstats |
| Размытие фона | Windows 11 — acrylic; Win10 — полупрозрачность | полупрозрачность (Wayland может отличаться) |
| Трей | стандартный | GNOME требует расширение AppIndicator |

## Разработка

```bash
npm run typecheck   # проверка типов main + renderer
npm run build       # сборка без запуска
npm run icon        # перегенерация PNG-иконок трея
```

## Устранение неполадок

**`npx electron .` падает с "Electron failed to install correctly"** — в глобальном npm-конфиге
включён `ignore-scripts=true`, поэтому postinstall Electron (скачивание бинарника) не выполняется.
Два варианта:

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

## Автообновление

Подключён `electron-updater` с провайдером GitHub Releases (`Groghrus/system-monitoring-widgets`).
В собранной версии через 10 секунд после старта приложение проверяет релизы; при наличии новой
версии предлагает скачать, затем — перезапуститься. В `npm start` проверка отключена.

Чтобы обновление заработало, при публикации релиза на GitHub нужно приложить артефакты из `release/`:
установщик, `latest.yml` и `.blockmap`. electron-builder создаёт их автоматически при `npm run dist:win`.

## Версия и размер сборки

Версия зафиксирована: **0.1.0**. В `electron-builder.yml` оставлена только русская локаль Chromium
(`electronLanguages: [ru]`) и включено `compression: maximum`. Инсталлятор — около 71 МБ.

