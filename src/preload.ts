import { contextBridge, ipcRenderer } from "electron";
import type { Snapshot, Theme, WidgetId } from "./shared/types";

contextBridge.exposeInMainWorld("widgetApi", {
  onSnapshot: (cb: (s: Snapshot) => void): void => {
    ipcRenderer.on("metrics:snapshot", (_e, s: Snapshot) => cb(s));
  },
  onTheme: (cb: (t: Theme) => void): void => {
    ipcRenderer.on("theme:set", (_e, t: Theme) => cb(t));
  },
  onBg: (cb: (transparent: boolean) => void): void => {
    ipcRenderer.on("bg:set", (_e, v: boolean) => cb(v));
  },
  ready: (id: WidgetId): void => {
    ipcRenderer.send("widget:ready", id);
  },
  resize: (id: WidgetId, heightPx: number): void => {
    ipcRenderer.send("widget:resize", id, Math.round(heightPx));
  },
  openDisk: (mount: string): void => {
    ipcRenderer.send("disk:open", mount);
  },
  openTaskManager: (): void => {
    ipcRenderer.send("taskmgr:open");
  },
});
