import { spawn, execFile } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import type { GpuMetric } from "../../shared/types";

export interface GpuCounterSample {
  phys: number;
  util: number;
  vramMB: number;
}
export interface DiskCounterSample {
  disk: number;
  readMBs: number;
  writeMBs: number;
}
export interface NetCounterSample {
  rxMBs: number;
  txMBs: number;
}

/**
 * Постоянный процесс PowerShell, сэмплирующий счётчики производительности Windows:
 *   GPU Engine / GPU Adapter Memory  — загрузка + VRAM любого вендора (AMD/Intel/NVIDIA)
 *   PhysicalDisk Read/Write Bytes/sec — активность физических дисков
 * Имена счётчиков локализованы (Perflib), поэтому сначала переводим английские
 * имена в имена текущего языка через реестр.
 * Протокол вывода — простые ASCII-строки:
 *   G:0=34/2048;1=5/512     (phys=util%/vramMB)
 *   D:0=1.2/0.5;1=0/0       (disk=readMBs/writeMBs)
 */
export const PS_SCRIPT = [
  "$ErrorActionPreference='SilentlyContinue'",
  "function Get-PerfName([string]$en){",
  "  $cur=$null",
  "  try{ $cur=(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Perflib\\CurrentLanguage' -Name Counter).Counter }catch{}",
  "  if(-not $cur){ return $en }",
  "  $nine=$null",
  "  try{ $nine=(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Perflib\\009' -Name Counter).Counter }catch{}",
  "  if(-not $nine){ return $en }",
  "  $idx=-1",
  "  for($i=0;$i -lt $nine.Count;$i+=2){ if(([string]$nine[$i+1]).Trim() -eq $en){ $idx=[int]$nine[$i]; break } }",
  "  if($idx -lt 0){ return $en }",
  "  for($i=0;$i -lt $cur.Count;$i+=2){ if([int]$cur[$i] -eq $idx){ return [string]$cur[$i+1] } }",
  "  return $en",
  "}",
  "$setEng=Get-PerfName 'GPU Engine'",
  "$ctrUtil=Get-PerfName 'Utilization Percentage'",
  "$setMem=Get-PerfName 'GPU Adapter Memory'",
  "$ctrVram=Get-PerfName 'Dedicated Usage'",
  "$setDisk=Get-PerfName 'PhysicalDisk'",
  "$ctrR=Get-PerfName 'Disk Read Bytes/sec'",
  "$ctrW=Get-PerfName 'Disk Write Bytes/sec'",
  "$setNet=Get-PerfName 'Network Interface'",
  "$ctrNrx=Get-PerfName 'Bytes Received/sec'",
  "$ctrNtx=Get-PerfName 'Bytes Sent/sec'",
  "$paths=@(",
  "  ('\\' + $setEng + '(*)\\' + $ctrUtil),",
  "  ('\\' + $setMem + '(*)\\' + $ctrVram),",
  "  ('\\' + $setDisk + '(*)\\' + $ctrR),",
  "  ('\\' + $setDisk + '(*)\\' + $ctrW),",
  "  ('\\' + $setNet + '(*)\\' + $ctrNrx),",
  "  ('\\' + $setNet + '(*)\\' + $ctrNtx)",
  ")",
  "$valid=@()",
  "foreach($pp in $paths){",
  "  $ok=$true",
  "  try{ $null=Get-Counter $pp -MaxSamples 1 -ErrorAction Stop }catch{ $ok=$false }",
  "  if($ok){ $valid += $pp }",
  "}",
  "if($valid.Count -eq 0){ exit 1 }",
  "Get-Counter $valid -SampleInterval 2 -Continuous | ForEach-Object {",
  "  $sum=@{}; $mem=@{}; $rr=@{}; $wr=@{}; $sumNrx=[double]0; $sumNtx=[double]0",
  "  foreach($s in $_.CounterSamples){",
  "    $p=[string]$s.Path",
  "    if($p -like ('*' + $setEng + '*')){",
  "      if($s.InstanceName -match 'phys_(\\d+)'){",
  "        $k=[int]$Matches[1]",
  "        if(-not $sum.ContainsKey($k)){$sum[$k]=[double]0}",
  "        $sum[$k]=[double]$sum[$k]+[double]$s.CookedValue",
  "      }",
  "    } elseif($p -like ('*' + $setMem + '*')){",
  "      if($s.InstanceName -match '^phys_(\\d+)$'){",
  "        $mem[[int]$Matches[1]]=[math]::Round([double]$s.CookedValue/1MB)",
  "      }",
  "    } elseif($p -like ('*' + $ctrR + '*')){",
  "      if($s.InstanceName -match '^(\\d+)'){",
  "        $k=[int]$Matches[1]",
  "        if(-not $rr.ContainsKey($k)){$rr[$k]=[double]0}",
  "        $rr[$k]=[double]$rr[$k]+[double]$s.CookedValue",
  "      }",
  "    } elseif($p -like ('*' + $ctrW + '*')){",
  "      if($s.InstanceName -match '^(\\d+)'){",
  "        $k=[int]$Matches[1]",
  "        if(-not $wr.ContainsKey($k)){$wr[$k]=[double]0}",
  "        $wr[$k]=[double]$wr[$k]+[double]$s.CookedValue",
  "      }",
  "    } elseif($p -like ('*' + $ctrNrx + '*')){",
  "      if($s.InstanceName -notmatch 'loopback'){ $sumNrx=[double]$sumNrx+[double]$s.CookedValue }",
  "    } elseif($p -like ('*' + $ctrNtx + '*')){",
  "      if($s.InstanceName -notmatch 'loopback'){ $sumNtx=[double]$sumNtx+[double]$s.CookedValue }",
  "    }",
  "  }",
  "  $g=@()",
  "  foreach($k in $sum.Keys){",
  "    $v=[double]0",
  "    if($mem.ContainsKey($k)){$v=[double]$mem[$k]}",
  "    $g+=([string]$k + '=' + [math]::Round([math]::Min([double]$sum[$k],100)) + '/' + [math]::Round($v))",
  "  }",
  "  $d=@()",
  "  foreach($k in $rr.Keys){",
  "    $w=[double]0",
  "    if($wr.ContainsKey($k)){$w=[double]$wr[$k]}",
  "    $d+=([string]$k + '=' + [math]::Round([double]$rr[$k]/1MB,2) + '/' + [math]::Round([double]$w/1MB,2))",
  "  }",
  "  Write-Output ('G:' + ($g -join ';'))",
  "  Write-Output ('D:' + ($d -join ';'))",
  "  Write-Output ('N:' + [math]::Round($sumNrx/1MB,3) + '/' + [math]::Round($sumNtx/1MB,3))",
  "}",
].join("\n");

class WinCounters {
  private proc: ChildProcess | null = null;
  private gpuLines: GpuCounterSample[] = [];
  private diskLines: DiskCounterSample[] = [];
  private netLines: NetCounterSample | null = null;
  private adapterNames: string[] = [];
  private started = false;
  private stopping = false;
  private restarts = 0;
  private lastAt = 0;

  start(): void {
    if (process.platform !== "win32") return;
    if (this.started) return;
    this.started = true;
    this.stopping = false;
    this.restarts = 0;
    this.loadAdapterNames();
    this.spawnPs();
  }

  stop(): void {
    this.stopping = true;
    this.started = false;
    this.proc?.kill();
    this.proc = null;
  }

  gpuSample(): GpuCounterSample[] | null {
    if (Date.now() - this.lastAt > 15000) return null;
    return this.gpuLines;
  }

  diskSample(): DiskCounterSample[] | null {
    if (Date.now() - this.lastAt > 15000) return null;
    return this.diskLines;
  }

  netSample(): NetCounterSample | null {
    if (Date.now() - this.lastAt > 15000) return null;
    return this.netLines;
  }

  getAdapterNames(): string[] {
    return this.adapterNames;
  }

  private loadAdapterNames(): void {
    const cmd =
      "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; " +
      "Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }";
    execFile(
      "powershell.exe",
      ["-NoProfile", "-Command", cmd],
      { timeout: 15000, windowsHide: true, encoding: "utf8" },
      (err, out) => {
        if (!err && typeof out === "string") {
          this.adapterNames = out
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
        }
      },
    );
  }

  private spawnPs(): void {
    if (this.stopping || !this.started) return;
    try {
      const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT], {
        windowsHide: true,
      });
      this.proc = p;
      let buf = "";
      p.stdout?.setEncoding("utf8");
      p.stdout?.on("data", (d: string) => {
        buf += d;
        let idx: number;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (line) this.ingest(line);
        }
      });
      p.on("exit", () => {
        this.proc = null;
        if (!this.stopping && this.started && this.restarts < 3) {
          this.restarts++;
          setTimeout(() => this.spawnPs(), 8000);
        }
      });
    } catch {
      // PowerShell недоступен — провайдер просто не даст данных
    }
  }

  private ingest(line: string): void {
    if (line.startsWith("G:")) {
      const gpus: GpuCounterSample[] = [];
      for (const part of line.slice(2).split(";")) {
        if (!part) continue;
        const eq = part.indexOf("=");
        if (eq < 0) continue;
        const phys = Number(part.slice(0, eq));
        const right = part.slice(eq + 1);
        const slash = right.indexOf("/");
        if (slash < 0) continue;
        const util = Number(right.slice(0, slash));
        const vram = Number(right.slice(slash + 1));
        gpus.push({ phys, util: Number.isFinite(util) ? util : 0, vramMB: Number.isFinite(vram) ? vram : 0 });
      }
      this.gpuLines = gpus;
      this.lastAt = Date.now();
    } else if (line.startsWith("D:")) {
      const disks: DiskCounterSample[] = [];
      for (const part of line.slice(2).split(";")) {
        if (!part) continue;
        const eq = part.indexOf("=");
        if (eq < 0) continue;
        const disk = Number(part.slice(0, eq));
        const right = part.slice(eq + 1);
        const slash = right.indexOf("/");
        if (slash < 0) continue;
        const r = Number(right.slice(0, slash));
        const w = Number(right.slice(slash + 1));
        disks.push({
          disk,
          readMBs: Number.isFinite(r) ? r : 0,
          writeMBs: Number.isFinite(w) ? w : 0,
        });
      }
      this.diskLines = disks;
      this.lastAt = Date.now();
    } else if (line.startsWith("N:")) {
      const rest = line.slice(2);
      const slash = rest.indexOf("/");
      if (slash < 0) return;
      const rx = Number(rest.slice(0, slash));
      const tx = Number(rest.slice(slash + 1));
      if (Number.isFinite(rx) && Number.isFinite(tx)) {
        this.netLines = { rxMBs: rx, txMBs: tx };
        this.lastAt = Date.now();
      }
    }
  }
}

export const winCounters = new WinCounters();
function vendorOf(name: string): GpuMetric["vendor"] {
  if (/nvidia/i.test(name)) return "nvidia";
  if (/radeon|amd/i.test(name)) return "amd";
  if (/intel|arc/i.test(name)) return "intel";
  return "other";
}

/**
 * GPU-метрики для любого вендора на Windows через счётчики.
 * Выбирает адаптер: предпочитает дискретную карту (Radeon/NVIDIA) интегрированной,
 * при равенстве — более загруженную.
 */
export function collectWinGpu(): GpuMetric | null {
  const s = winCounters.gpuSample();
  if (!s || s.length === 0) return null;
  const names = winCounters.getAdapterNames();
  let bestIdx = -1;
  let bestScore = -1;
  s.forEach((g, i) => {
    const name = names[g.phys] ?? "";
    const score = (/nvidia|radeon|amd/i.test(name) ? 10000 : 0) + g.util;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  });
  if (bestIdx < 0) return null;
  const g = s[bestIdx];
  const name = names[g.phys] ?? `GPU ${g.phys}`;
  return {
    name,
    vendor: vendorOf(name),
    source: "win-gpu-counters",
    utilizationPct: Math.max(0, Math.min(100, g.util)),
    memoryUsedMb: g.vramMB > 0 ? g.vramMB : null,
    memoryTotalMb: null,
    temperatureC: null,
  };
}
