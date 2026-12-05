import { Menu, Tray, nativeImage } from "electron";
import path from "node:path";
import type { Theme, WidgetId } from "../shared/types";
import { getConfig } from "./config";

const WIDGET_LABELS: Record<WidgetId, string> = {
  system: "Система",
  network: "Сеть · Время",
  disks: "Диски",
};

export interface TrayHandlers {
  onToggleWidget(id: WidgetId): void;
  onAlwaysOnTop(v: boolean): void;
  onTheme(t: Theme): void;
  onTransparent(v: boolean): void;
  onAutostart(v: boolean): void;
  onQuit(): void;
}

let tray: Tray | null = null;
let handlers: TrayHandlers | null = null;

export function createTray(h: TrayHandlers): Tray {
  handlers = h;
  const iconPath = path.join(__dirname, "..", "..", "assets", "tray-icon-16.png");
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip("SysMon Widgets");
  refreshTray();
  return tray;
}

export function refreshTray(): void {
  if (!tray || !handlers) return;
  const cfg = getConfig();
  const template = [
    ...(Object.keys(WIDGET_LABELS) as WidgetId[]).map((id) => ({
      label: WIDGET_LABELS[id],
      type: "checkbox" as const,
      checked: cfg.widgets[id]?.visible ?? true,
      click: () => handlers?.onToggleWidget(id),
    })),
    { type: "separator" as const },
    {
      label: "Поверх всех окон",
      type: "checkbox" as const,
      checked: cfg.alwaysOnTop,
      click: (it: Electron.MenuItem) => handlers?.onAlwaysOnTop(Boolean(it.checked)),
    },
    {
      label: "Прозрачный фон",
      type: "checkbox" as const,
      checked: cfg.transparent,
      click: (it: Electron.MenuItem) => handlers?.onTransparent(Boolean(it.checked)),
    },
    {
      label: "Тема",
      submenu: [
        {
          label: "Glass",
          type: "radio" as const,
          checked: cfg.theme === "glass",
          click: () => handlers?.onTheme("glass"),
        },
        {
          label: "Neon HUD",
          type: "radio" as const,
          checked: cfg.theme === "neon",
          click: () => handlers?.onTheme("neon"),
        },
        {
          label: "Ubuntu (Yaru)",
          type: "radio" as const,
          checked: cfg.theme === "ubuntu",
          click: () => handlers?.onTheme("ubuntu"),
        },
      ],
    },
    {
      label: "Автозапуск",
      type: "checkbox" as const,
      checked: cfg.autostart,
      click: (it: Electron.MenuItem) => handlers?.onAutostart(Boolean(it.checked)),
    },
    { type: "separator" as const },
    { label: "Выход", click: () => handlers?.onQuit() },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}
