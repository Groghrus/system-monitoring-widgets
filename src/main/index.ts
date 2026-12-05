import { app, dialog, ipcMain, shell } from "electron";
import { autoUpdater } from "electron-updater";
import path from "node:path";
import {
  applyThemeAll,
  broadcastSnapshot,
  createWidgets,
  onWidgetReady,
  persistPositions,
  resizeWidget,
  setAlwaysOnTopAll,
  setBgAll,
  setQuitting,
  toggleWidget,
} from "./widgets";
import { createTray, refreshTray } from "./tray";
import { MetricsCollector } from "./metrics";
import { getConfig, patchConfig, saveNow } from "./config";
import { openTaskManager } from "./exec";
import type { Snapshot, Theme, WidgetId } from "../shared/types";

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(() => bootstrap());
}

// Обновления из GitHub Releases. В dev-режиме проверку не делаем.
function setupUpdater(): void {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    void dialog
      .showMessageBox({
        type: "info",
        title: "SysMon Widgets",
        message: `Доступна версия ${info.version}. Скачать обновление?`,
        buttons: ["Скачать", "Позже"],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) void autoUpdater.downloadUpdate();
      });
  });

  autoUpdater.on("update-downloaded", () => {
    void dialog
      .showMessageBox({
        type: "info",
        title: "SysMon Widgets",
        message: "Обновление скачано. Перезапустить сейчас?",
        buttons: ["Перезапустить", "Позже"],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) autoUpdater.quitAndInstall(false, true);
      });
  });

  autoUpdater.on("error", (err) => {
    console.error("[updater]", err);
  });

  // не тормозим появление виджетов на старте
  setTimeout(() => {
    void autoUpdater.checkForUpdates().catch((err) => console.error("[updater]", err));
  }, 10_000);
}

async function bootstrap(): Promise<void> {
  const cfg = getConfig();
  createWidgets(cfg);
  setupUpdater();

  const collector = new MetricsCollector();
  collector.onSnapshot((s: Snapshot) => broadcastSnapshot(s));
  collector.start(1000);

  const after = (): void => refreshTray();

  createTray({
    onToggleWidget: (id: WidgetId) => {
      toggleWidget(id);
      after();
    },
    onAlwaysOnTop: (v: boolean) => {
      setAlwaysOnTopAll(v);
      patchConfig({ alwaysOnTop: v });
      after();
    },
    onTheme: (t: Theme) => {
      applyThemeAll(t);
      patchConfig({ theme: t });
      after();
    },
    onTransparent: (v: boolean) => {
      setBgAll(v);
      patchConfig({ transparent: v });
      after();
    },
    onAutostart: (v: boolean) => {
      if (app.isPackaged) {
        try {
          app.setLoginItemSettings({ openAtLogin: v });
        } catch {
          // не критично
        }
      }
      patchConfig({ autostart: v });
      after();
    },
    onQuit: () => {
      app.quit();
    },
  });

  if (app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: cfg.autostart });
    } catch {
      // ignore
    }
  }

  ipcMain.on("widget:ready", (e, id: WidgetId) => {
    void onWidgetReady(id, e.sender).then(() => {
      const snap = collector.lastSnapshot;
      if (snap) e.sender.send("metrics:snapshot", snap);
    });
  });
  ipcMain.on("widget:resize", (_e, id: WidgetId, h: number) => {
    resizeWidget(id, h);
  });
  ipcMain.on("disk:open", (_e, mount: string) => {
    if (typeof mount !== "string" || !mount.trim()) return;
    // "C:" -> "C:\", иначе путь как есть (Linux-пути не трогаем)
    const target = /^[A-Za-z]:$/.test(mount.trim()) ? mount.trim() + path.sep : mount;
    void shell.openPath(target);
  });
  ipcMain.on("taskmgr:open", () => {
    openTaskManager();
  });

  app.on("before-quit", () => {
    setQuitting(true);
    persistPositions();
    saveNow();
    collector.stop();
  });
}

app.on("window-all-closed", () => {
  // приложение живёт в трее
});
