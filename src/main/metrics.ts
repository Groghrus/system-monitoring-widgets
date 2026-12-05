import si from "systeminformation";
import os from "node:os";
import https from "node:https";
import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import type { CpuMetric, DiskMetric, GpuMetric, MemMetric, NetworkMetric, Snapshot } from "../shared/types";
import { collectNvidia } from "./gpu/nvidia";
import { collectAmdSysfs } from "./gpu/amdgpu-linux";
import { collectWinGpu, winCounters, type DiskCounterSample } from "./gpu/win-counters";
import { defaultIface, pingMs, wifiInfo, type IfaceInfo } from "./net-extra";
import { linuxDiskIo } from "./diskio-linux";
import { execText } from "./exec";

const B = 1024 * 1024;
const round1 = (v: number): number => Math.round(v * 10) / 10;
const pct = (a: number, b: number): number => (b > 0 ? round1((a / b) * 100) : 0);

const SKIP_FS = new Set([
  "tmpfs", "devtmpfs", "squashfs", "overlay", "iso9660", "ramfs", "proc", "sysfs",
  "devfs", "efivarfs", "cgroup", "cgroup2", "vfat", "fuse.gvfsd-fuse", "fuse.portal",
  "hugetlbfs", "mqueue", "tracefs", "debugfs", "bpf", "nsfs", "autofs",
]);

export class MetricsCollector {
  private em = new EventEmitter();
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private tickN = 0;
  private last: Snapshot | null = null;

  private gpuMode: "nvidia" | "amdgpu" | "win" | null = null;
  private gpuFails = 0;
  private gpu: GpuMetric | null = null;

  private tempC: number | null = null;
  private speedGhz: number | null = null;
  private wifi: { ssid: string | null; signalPct: number | null } | null = null;
  private ping: number | null = null;
  private wanIp: string | null = null;
  private ifInfo: (IfaceInfo & { ip: string | null }) | null = null;
  private netStats: { rxSec: number; txSec: number; rxTotMb: number; txTotMb: number } | null = null;
  private prevLinuxNet: { rx: number; tx: number; t: number } | null = null;
  private lastWinNetAt = 0;
  private sessRxMb = 0;
  private sessTxMb = 0;
  private fsRows: DiskMetric[] = [];
  private mountToDiskIdx = new Map<string, number>(); // win: точка монтирования -> PhysicalDrive N
  private mountToDev = new Map<string, string>(); // linux: точка монтирования -> имя устройства

  get lastSnapshot(): Snapshot | null {
    return this.last;
  }

  start(intervalMs = 1000): void {
    if (this.timer) return;
    if (process.platform === "win32") winCounters.start();
    void this.tick();
    this.timer = setInterval(() => void this.tick(), intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    winCounters.stop();
  }

  onSnapshot(cb: (s: Snapshot) => void): void {
    this.em.on("snapshot", cb);
  }

  private async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const t = ++this.tickN;
    try {
      const [load, mem] = await Promise.all([si.currentLoad(), si.mem()]);

      if (t % 3 === 1) {
        void si.cpuCurrentSpeed()
          .then((sp) => {
            this.speedGhz = sp.avg && sp.avg > 0 ? round1(sp.avg) : null;
          })
          .catch(() => {});
      }
      if (t % 5 === 1) {
        void this.refreshTemp();
        void this.refreshWifi();
        void this.refreshPing();
      }
      if (t === 5 || t % 30 === 5) {
        void this.refreshWan();
      }
      if (t === 1 || t % 30 === 0) void this.refreshIface();
      if (t === 1 || t % 10 === 0) void this.refreshFs();
      if (t === 1 || t % 60 === 0) void this.refreshBlockMap();
      if (t % 2 === 0) {
        void this.collectGpu().then((g) => {
          if (g) this.gpu = g;
        });
      }
      void this.refreshNetStatsTick();

      const cpu: CpuMetric = {
        loadPct: round1(load.currentLoad ?? 0),
        cores: (load.cpus ?? []).map((c) => round1(c.load ?? 0)),
        speedGhz: this.speedGhz,
        temperatureC: this.tempC,
      };
      const ram: MemMetric = {
        usedPct: pct(mem.used, mem.total),
        usedMb: Math.round(mem.used / B),
        totalMb: Math.round(mem.total / B),
      };
      const swap: MemMetric = {
        usedPct: mem.swaptotal > 0 ? pct(mem.swapused, mem.swaptotal) : 0,
        usedMb: Math.round(mem.swapused / B),
        totalMb: Math.round(mem.swaptotal / B),
      };

      const snap: Snapshot = {
        time: Date.now(),
        uptimeSec: Math.floor(os.uptime()),
        cpu,
        ram,
        swap,
        gpu: this.gpu,
        net: this.buildNet(),
        disks: this.enrichDiskIo(),
      };
      this.last = snap;
      this.em.emit("snapshot", snap);
    } catch {
      // неудачный тик пропускаем: виджеты продолжают показывать последний снапшот
    } finally {
      this.busy = false;
    }
  }

  private async refreshTemp(): Promise<void> {
    try {
      const t = await si.cpuTemperature();
      const cores = (t.cores ?? []).filter((c) => c > 0);
      const main = t.main && t.main > 0 ? t.main : (cores[0] ?? null);
      this.tempC = main != null ? Math.round(main) : null;
    } catch {
      this.tempC = null;
    }
  }

  private async refreshWifi(): Promise<void> {
    this.wifi = await wifiInfo();
  }

  private async refreshPing(): Promise<void> {
    this.ping = await pingMs(this.ifInfo?.gateway ?? "");
  }

  /**
   * Публичный (WAN) IP через внешний сервис — как Rainmeter.
   * При активном VPN запрос идёт через туннель и возвращает IP выхода VPN.
   * Неудача не затирает последнее известное значение.
   */
  private async refreshWan(): Promise<void> {
    const tryFetch = (url: string): Promise<string | null> =>
      new Promise((resolve) => {
        const req = https.get(url, { timeout: 5000, headers: { "User-Agent": "curl/8" } }, (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            resolve(null);
            return;
          }
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (c: string) => {
            body += c;
            if (body.length > 200) req.destroy();
          });
          res.on("end", () => {
            const m = body.match(/(\d{1,3}\.){3}\d{1,3}/);
            resolve(m ? m[0] : null);
          });
        });
        req.on("timeout", () => {
          req.destroy();
          resolve(null);
        });
        req.on("error", () => resolve(null));
      });
    const ip =
      (await tryFetch("https://api.ipify.org/")) ?? (await tryFetch("https://ipv4.icanhazip.com/"));
    if (ip) this.wanIp = ip;
  }

  private async refreshIface(): Promise<void> {
    try {
      const info = await defaultIface();
      let ip: string | null = null;
      if (info) {
        const list = await si.networkInterfaces().catch(() => []);
        const match = list.find((i) => i.iface === info.iface && !i.internal);
        ip = match?.ip4 ?? null;
        if (!info.kind && match?.type) info.kind = match.type;
      }
      this.ifInfo = info ? { ...info, ip } : null;
    } catch {
      this.ifInfo = null;
    }
  }

  /**
   * Скорости сети — сумма по всем адаптерам, как Rainmeter:
   * Windows: PDH-счётчики «Network Interface» из winCounters (без спавнов),
   * Linux: дельты /proc/net/dev. «СЕССИЯ» — накоплено с запуска приложения.
   */
  private refreshNetStatsTick(): void {
    const now = Date.now();
    if (process.platform === "win32") {
      const s = winCounters.netSample();
      if (!s) return; // ждём warm-up счётчиков (~15 сек)
      const dt = this.lastWinNetAt > 0 ? Math.max((now - this.lastWinNetAt) / 1000, 0.05) : 0;
      if (dt > 0) {
        this.sessRxMb += s.rxMBs * dt;
        this.sessTxMb += s.txMBs * dt;
      }
      this.lastWinNetAt = now;
      this.netStats = {
        rxSec: s.rxMBs,
        txSec: s.txMBs,
        rxTotMb: this.sessRxMb,
        txTotMb: this.sessTxMb,
      };
      return;
    }

    if (process.platform === "linux") {
      let rx = 0;
      let tx = 0;
      try {
        const txt = readFileSync("/proc/net/dev", "utf8");
        for (const line of txt.split(/\r?\n/).slice(2)) {
          const m = line.trim().match(/^(\S+?):\s*(.*)$/);
          if (!m || m[1] === "lo") continue;
          const cols = m[2].trim().split(/\s+/);
          rx += Number(cols[0]) || 0;
          tx += Number(cols[8]) || 0;
        }
      } catch {
        return;
      }
      const p = this.prevLinuxNet;
      if (p && rx >= p.rx && tx >= p.tx) {
        const dt = Math.max((now - p.t) / 1000, 0.2);
        const rxSec = (rx - p.rx) / 1048576 / dt;
        const txSec = (tx - p.tx) / 1048576 / dt;
        this.sessRxMb += rxSec * dt;
        this.sessTxMb += txSec * dt;
        this.netStats = { rxSec, txSec, rxTotMb: this.sessRxMb, txTotMb: this.sessTxMb };
      }
      this.prevLinuxNet = { rx, tx, t: now };
    }
  }

  private async refreshFs(): Promise<void> {
    try {
      const rows = await si.fsSize();
      this.fsRows = rows
        .filter((r) => {
          const type = (r.type ?? "").toLowerCase();
          if (SKIP_FS.has(type)) return false;
          if (r.size <= 0) return false;
          if (process.platform === "linux" && /^\/(boot|snap)(\/|$)/.test(r.mount)) return false;
          return true;
        })
        .map((r) => {
          const use = (r as { use?: number }).use;
          return {
            mount: r.mount,
            fsType: r.type ?? "",
            usedPct: typeof use === "number" && use >= 0 ? round1(use) : pct(r.used, r.size),
            usedGb: round1(r.used / 1024 / 1024 / 1024),
            totalGb: round1(r.size / 1024 / 1024 / 1024),
            freeGb: round1((r.available ?? (r.size - r.used)) / 1024 / 1024 / 1024),
            readMBs: null,
            writeMBs: null,
          };
        });
    } catch {
      // оставляем прошлые данные
    }
  }

  /**
   * Мэппинг «точка монтирования → физический диск» для скоростей R/W:
   * Windows — Get-Partition (blockDevices на Windows не отдаёт буквы),
   * Linux — findmnt (фолбэк: blockDevices).
   */
  private async refreshBlockMap(): Promise<void> {
    this.mountToDiskIdx.clear();
    this.mountToDev.clear();

    if (process.platform === "win32") {
      const out = await execText(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          "Get-Partition -ErrorAction SilentlyContinue | ForEach-Object { [string]$_.DriveLetter + '=' + [string]$_.DiskNumber }",
        ],
        10000,
      );
      if (out) {
        for (const line of out.split(/\r?\n/)) {
          const t = line.trim();
          const eq = t.indexOf("=");
          if (eq <= 0) continue;
          const letter = t.slice(0, eq).trim();
          const disk = Number(t.slice(eq + 1));
          if (!letter || !Number.isFinite(disk)) continue;
          this.mountToDiskIdx.set(letter + ":", disk);
        }
      }
      return;
    }

    if (process.platform === "linux") {
      const out = await execText("findmnt", ["-rn", "-o", "SOURCE,TARGET"], 5000);
      if (out) {
        for (const line of out.split(/\r?\n/)) {
          const m = line.trim().match(/^(\S+)\s+(\/.*)$/);
          if (!m) continue;
          const dev = m[1].split("/").pop();
          if (dev) this.mountToDev.set(m[2], dev);
        }
        return;
      }
      try {
        const blocks = await si.blockDevices();
        for (const b of blocks) {
          const bany = b as unknown as { mountpoints?: string[]; mounts?: string[] };
          const mounts = bany.mountpoints ?? bany.mounts ?? [];
          const dev = (b.device ?? "").split("/").pop();
          if (!dev) continue;
          for (const mp of mounts) if (mp) this.mountToDev.set(mp, dev);
        }
      } catch {
        // не критично
      }
    }
  }

  private enrichDiskIo(): DiskMetric[] {
    if (process.platform === "linux") {
      const io = linuxDiskIo([...this.mountToDev.values()]);
      return this.fsRows.map((r) => {
        const dev = this.mountToDev.get(r.mount);
        const s = dev ? io.get(dev) : undefined;
        return s ? { ...r, readMBs: s.readMBs, writeMBs: s.writeMBs } : r;
      });
    }
    if (process.platform === "win32") {
      const sample: DiskCounterSample[] | null = winCounters.diskSample();
      return this.fsRows.map((r) => {
        const idx = this.mountToDiskIdx.get(r.mount);
        const d = idx != null ? sample?.find((x) => x.disk === idx) : undefined;
        return d ? { ...r, readMBs: d.readMBs, writeMBs: d.writeMBs } : r;
      });
    }
    return this.fsRows;
  }

  private buildNet(): NetworkMetric | null {
    if (!this.ifInfo && !this.netStats) return null;
    const w = this.wifi;
    const kind = this.ifInfo?.kind ?? null;
    const vpn = this.ifInfo?.vpn ?? false;
    const isWifi = /wireless|802\.11|wifi/i.test(kind ?? "") || !!w?.ssid;
    let ifaceKind: string | null = null;
    if (vpn) {
      ifaceKind = "VPN";
    } else if (kind) {
      if (isWifi) ifaceKind = "Wi-Fi";
      else if (/ethern|wired|802\.3/i.test(kind)) ifaceKind = "Ethernet";
      else ifaceKind = kind;
    } else if (isWifi) {
      ifaceKind = "Wi-Fi";
    }
    return {
      iface: this.ifInfo?.iface ?? null,
      ifaceKind,
      vpn,
      ssid: w?.ssid ?? null,
      signalPct: w?.signalPct ?? null,
      ip: this.ifInfo?.ip ?? null,
      gateway: this.ifInfo?.gateway ?? null,
      wanIp: this.wanIp,
      pingMs: this.ping,
      rxMBs: this.netStats?.rxSec ?? 0,
      txMBs: this.netStats?.txSec ?? 0,
      rxTotalMb: this.netStats?.rxTotMb ?? 0,
      txTotalMb: this.netStats?.txTotMb ?? 0,
    };
  }

  /** Приоритет провайдеров: nvidia-smi → amdgpu sysfs (Linux) → счётчики Windows. */
  private async collectGpu(): Promise<GpuMetric | null> {
    if (this.gpuMode === "nvidia") {
      const g = await collectNvidia();
      if (g) {
        this.gpuFails = 0;
        return g;
      }
      if (++this.gpuFails > 10) {
        this.gpuMode = null;
        this.gpuFails = 0;
      }
      return null;
    }
    if (this.gpuMode === "amdgpu") {
      const g = collectAmdSysfs();
      if (g) {
        this.gpuFails = 0;
        return g;
      }
      if (++this.gpuFails > 10) {
        this.gpuMode = null;
        this.gpuFails = 0;
      }
      return null;
    }
    if (this.gpuMode === "win") {
      const g = collectWinGpu();
      if (g) {
        this.gpuFails = 0;
        return g;
      }
      if (++this.gpuFails > 10) {
        this.gpuMode = null;
        this.gpuFails = 0;
      }
      return null;
    }

    const n = await collectNvidia();
    if (n) {
      this.gpuMode = "nvidia";
      return n;
    }
    const a = collectAmdSysfs();
    if (a) {
      this.gpuMode = "amdgpu";
      return a;
    }
    if (process.platform === "win32") {
      const w = collectWinGpu();
      if (w) {
        this.gpuMode = "win";
        return w;
      }
    }
    return null;
  }
}
