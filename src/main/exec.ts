import { execFile, spawn } from "node:child_process";

/** Запуск команды и возврат stdout (или null при ошибке/таймауте). */
export function execText(cmd: string, args: string[], timeoutMs = 2500): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { timeout: timeoutMs, windowsHide: true, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        resolve(err ? null : stdout);
      },
    );
  });
}

export function firstLine(s: string | null): string | null {
  if (!s) return null;
  const line = s
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)[0];
  return line ?? null;
}

/** Диспетчер задач (Windows) / системный монитор (Linux: GNOME/KDE/XFCE/MATE). */
export function openTaskManager(): void {
  if (process.platform === "win32") {
    // Прямой spawn может получить EACCES (например, если у taskmgr.exe стоит
    // флаг совместимости «Запуск от имени администратора»), поэтому фолбэк
    // через cmd start — он корректно обрабатывает UAC.
    const p = spawn("taskmgr.exe", [], { detached: true, stdio: "ignore" });
    p.once("error", () => {
      const c = spawn("cmd.exe", ["/c", "start", "", "taskmgr.exe"], {
        detached: true,
        stdio: "ignore",
      });
      c.once("error", () => {
        // больше ничего не придумываем
      });
      c.unref();
    });
    p.unref();
    return;
  }
  const candidates = [
    "gnome-system-monitor",
    "plasma-systemmonitor",
    "ksysguard",
    "xfce4-taskmanager",
    "mate-system-monitor",
  ];
  const attempt = (idx: number): void => {
    if (idx >= candidates.length) return;
    const p = spawn(candidates[idx], [], { detached: true, stdio: "ignore" });
    p.once("error", () => attempt(idx + 1));
    p.once("spawn", () => p.unref());
  };
  attempt(0);
}
