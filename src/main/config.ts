import { app } from "electron";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { AppConfig } from "../shared/types";

const DEFAULTS: AppConfig = {
  theme: "glass",
  alwaysOnTop: true,
  autostart: false,
  transparent: true,
  widgets: {
    system: { visible: true, x: 60, y: 60 },
    network: { visible: true, x: 60, y: 340 },
    disks: { visible: true, x: 60, y: 700 },
  },
};

function file(): string {
  return path.join(app.getPath("userData"), "config.json");
}

function load(): AppConfig {
  try {
    if (!existsSync(file())) return structuredClone(DEFAULTS);
    const raw = JSON.parse(readFileSync(file(), "utf8")) as Partial<AppConfig>;
    return {
      ...structuredClone(DEFAULTS),
      ...raw,
      widgets: { ...structuredClone(DEFAULTS.widgets), ...(raw.widgets ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

let cfg: AppConfig = load();
let saveTimer: NodeJS.Timeout | null = null;

export function getConfig(): AppConfig {
  return cfg;
}

export function patchConfig(patch: Partial<AppConfig>): AppConfig {
  cfg = { ...cfg, ...patch };
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow(), 400);
  return cfg;
}

export function saveNow(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    mkdirSync(path.dirname(file()), { recursive: true });
    writeFileSync(file(), JSON.stringify(cfg, null, 2));
  } catch {
    // не критично: настройки просто не сохранятся
  }
}
