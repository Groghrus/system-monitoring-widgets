export type Theme = "glass" | "neon" | "ubuntu";
export type WidgetId = "system" | "network" | "disks";

export interface GpuMetric {
  name: string;
  vendor: "nvidia" | "amd" | "intel" | "other";
  source: "nvidia-smi" | "amdgpu-sysfs" | "win-gpu-counters";
  utilizationPct: number | null;
  memoryUsedMb: number | null;
  memoryTotalMb: number | null;
  temperatureC: number | null;
}

export interface CpuMetric {
  loadPct: number;
  cores: number[];
  speedGhz: number | null;
  temperatureC: number | null;
}

export interface MemMetric {
  usedPct: number;
  usedMb: number;
  totalMb: number;
}

export interface NetworkMetric {
  iface: string | null;
  ifaceKind: string | null;
  vpn: boolean;
  ssid: string | null;
  signalPct: number | null;
  ip: string | null;
  gateway: string | null;
  wanIp: string | null;
  pingMs: number | null;
  rxMBs: number;
  txMBs: number;
  rxTotalMb: number;
  txTotalMb: number;
}

export interface DiskMetric {
  mount: string;
  fsType: string;
  usedPct: number;
  usedGb: number;
  totalGb: number;
  freeGb: number;
  readMBs: number | null;
  writeMBs: number | null;
}

export interface Snapshot {
  time: number;
  uptimeSec: number;
  cpu: CpuMetric;
  ram: MemMetric;
  swap: MemMetric;
  gpu: GpuMetric | null;
  net: NetworkMetric | null;
  disks: DiskMetric[];
}

export interface WidgetState {
  visible: boolean;
  x?: number;
  y?: number;
}

export interface AppConfig {
  theme: Theme;
  alwaysOnTop: boolean;
  autostart: boolean;
  transparent: boolean;
  widgets: Record<WidgetId, WidgetState>;
}

/** API, которое preload открывает в рендерер через contextBridge */
export interface WidgetApi {
  onSnapshot(cb: (s: Snapshot) => void): void;
  onTheme(cb: (t: Theme) => void): void;
  onBg(cb: (transparent: boolean) => void): void;
  ready(id: WidgetId): void;
  resize(id: WidgetId, heightPx: number): void;
  openDisk(mount: string): void;
  openTaskManager(): void;
}
