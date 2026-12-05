import { BrowserWindow, screen } from "electron";
import type { WebContents } from "electron";
import path from "node:path";
import type { AppConfig, Snapshot, Theme, WidgetId } from "../shared/types";
import { getConfig, patchConfig } from "./config";

interface WidgetDef {
  width: number;
  height: number;
  file: string;
}

const DEFS: Record<WidgetId, WidgetDef> = {
  system: { width: 292, height: 240, file: "system/system.html" },
  network: { width: 292, height: 310, file: "network/network.html" },
  disks: { width: 356, height: 210, file: "disks/disks.html" },
};

const FALLBACK_POS: Record<WidgetId, { x: number; y: number }> = {
  system: { x: 60, y: 60 },
  network: { x: 60, y: 340 },
  disks: { x: 60, y: 700 },
};

const wins = new Map<WidgetId, BrowserWindow>();
const saveTimers = new Map<WidgetId, NodeJS.Timeout>();
const shown = new Set<WidgetId>();
let quitting = false;

export function setQuitting(v: boolean): void {
  quitting = v;
}

function ensureOnScreen(x: number, y: number): { x: number; y: number } {
  const displays = screen.getAllDisplays();
  const ok = displays.some((d) => {
    const b = d.workArea;
    return x >= b.x - 40 && x < b.x + b.width - 60 && y >= b.y - 20 && y < b.y + b.height - 60;
  });
  if (ok) return { x, y };
  const wa = displays[0]?.workArea ?? { x: 60, y: 60 };
  return { x: wa.x + 60, y: wa.y + 60 };
}

export function createWidgets(cfg: AppConfig): void {
  for (const id of Object.keys(DEFS) as WidgetId[]) {
    const def = DEFS[id];
    const st = cfg.widgets[id] ?? { visible: true };
    const base = st.x != null && st.y != null ? { x: st.x, y: st.y } : FALLBACK_POS[id];
    const pos = ensureOnScreen(base.x, base.y);

    const win = new BrowserWindow({
      width: def.width,
      height: def.height,
      x: pos.x,
      y: pos.y,
      frame: false,
      transparent: true,
      resizable: false,
      movable: true,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "..", "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.setAlwaysOnTop(cfg.alwaysOnTop, "screen-saver");
    applyMaterial(win, cfg.theme, cfg.transparent);

    void win.loadFile(path.join(__dirname, "..", "renderer", def.file));

    win.webContents.on("did-finish-load", () => {
      win.webContents.send("theme:set", getConfig().theme);
      win.webContents.send("bg:set", getConfig().transparent);
    });

    win.on("moved", () => {
      const [x, y] = win.getPosition();
      const t = saveTimers.get(id);
      if (t) clearTimeout(t);
      saveTimers.set(
        id,
        setTimeout(() => {
          saveTimers.delete(id);
          const cur = getConfig().widgets[id] ?? { visible: true };
          patchConfig({ widgets: { ...getConfig().widgets, [id]: { ...cur, x, y } } });
        }, 500),
      );
    });

    // Alt+F4/программное закрытие — прячем окно, приложение живёт в трее
    win.on("close", (e) => {
      if (!quitting) {
        e.preventDefault();
        win.hide();
      }
    });

    // страховка: если снапшот не придёт, окно всё равно покажется
    setTimeout(() => {
      if (!shown.has(id) && !win.isDestroyed() && (getConfig().widgets[id] ?? { visible: true }).visible) {
        shown.add(id);
        win.showInactive();
      }
    }, 4000);

    wins.set(id, win);
  }
}

/** Рендерер загрузился и получил первый снапшот: подгоняем размер и показываем. */
export async function onWidgetReady(id: WidgetId, wc: WebContents): Promise<void> {
  const win = wins.get(id);
  if (!win || win.isDestroyed() || shown.has(id)) return;
  shown.add(id);
  try {
    const h = await wc.executeJavaScript("Math.ceil(document.body.scrollHeight)");
    win.setContentSize(DEFS[id].width, Math.max(120, Math.min(800, Number(h) + 2)));
  } catch {
    // размер по умолчанию
  }
  if (getConfig().widgets[id]?.visible ?? true) win.showInactive();
}

export function resizeWidget(id: WidgetId, h: number): void {
  const win = wins.get(id);
  if (!win || win.isDestroyed()) return;
  win.setContentSize(DEFS[id].width, Math.max(120, Math.min(800, Math.round(h) + 2)));
}

export function toggleWidget(id: WidgetId): void {
  const win = wins.get(id);
  if (!win || win.isDestroyed()) return;
  const st = getConfig().widgets[id] ?? { visible: true };
  const visible = !win.isVisible();
  if (visible) win.showInactive();
  else win.hide();
  patchConfig({ widgets: { ...getConfig().widgets, [id]: { ...st, visible } } });
}

export function setAlwaysOnTopAll(v: boolean): void {
  for (const w of wins.values()) {
    if (!w.isDestroyed()) w.setAlwaysOnTop(v, "screen-saver");
  }
}

/** Windows 11: acrylic-размытие только для Glass в прозрачном режиме. */
function applyMaterial(win: BrowserWindow, theme: Theme, transparent: boolean): void {
  if (process.platform !== "win32") return;
  const wm = win as unknown as { setBackgroundMaterial?: (m: string) => void };
  try {
    wm.setBackgroundMaterial?.(theme === "glass" && transparent ? "acrylic" : "none");
  } catch {
    // старые версии Electron/Windows — работает как без него
  }
}

export function applyThemeAll(t: Theme): void {
  const transparent = getConfig().transparent;
  for (const w of wins.values()) {
    if (w.isDestroyed()) continue;
    w.webContents.send("theme:set", t);
    applyMaterial(w, t, transparent);
  }
}

/** Вкл/выкл прозрачности фона виджетов (пункта «Прозрачный фон» в трее). */
export function setBgAll(transparent: boolean): void {
  const theme = getConfig().theme;
  for (const w of wins.values()) {
    if (w.isDestroyed()) continue;
    w.webContents.send("bg:set", transparent);
    applyMaterial(w, theme, transparent);
  }
}

export function broadcastSnapshot(s: Snapshot): void {
  for (const w of wins.values()) {
    if (!w.isDestroyed() && w.isVisible()) w.webContents.send("metrics:snapshot", s);
  }
}

export function persistPositions(): void {
  const widgets = { ...getConfig().widgets };
  for (const [id, w] of wins.entries()) {
    if (w.isDestroyed()) continue;
    const [x, y] = w.getPosition();
    widgets[id] = { ...(widgets[id] ?? { visible: true }), x, y };
  }
  patchConfig({ widgets });
}
