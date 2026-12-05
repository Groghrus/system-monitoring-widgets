import { readFileSync } from "node:fs";

export interface DiskIo {
  readMBs: number;
  writeMBs: number;
}

const prev = new Map<string, { r: number; w: number; t: number }>();

/**
 * Скорость чтения/записи по разделам через /proc/diskstats (Linux).
 * devices — базовые имена (sda1, nvme0n1p2, ...). Считает дельты между вызовами.
 */
export function linuxDiskIo(devices: string[]): Map<string, DiskIo> {
  const out = new Map<string, DiskIo>();
  if (process.platform !== "linux" || devices.length === 0) return out;
  let text: string;
  try {
    text = readFileSync("/proc/diskstats", "utf8");
  } catch {
    return out;
  }
  const now = Date.now();
  for (const line of text.split(/\r?\n/)) {
    const m = line
      .trim()
      .match(/^\d+\s+\d+\s+(\S+)\s+(\d+)\s+\d+\s+(\d+)\s+\d+\s+(\d+)\s+\d+\s+(\d+)/);
    if (!m) continue;
    const name = m[1];
    if (!devices.includes(name)) continue;
    const sectorsRead = Number(m[3]);
    const sectorsWritten = Number(m[5]);
    const p = prev.get(name);
    prev.set(name, { r: sectorsRead, w: sectorsWritten, t: now });
    if (!p) continue;
    const dt = Math.max((now - p.t) / 1000, 0.001);
    const readMBs = Math.max(0, ((sectorsRead - p.r) * 512) / 1048576 / dt);
    const writeMBs = Math.max(0, ((sectorsWritten - p.w) * 512) / 1048576 / dt);
    out.set(name, {
      readMBs: Math.round(readMBs * 100) / 100,
      writeMBs: Math.round(writeMBs * 100) / 100,
    });
  }
  return out;
}
