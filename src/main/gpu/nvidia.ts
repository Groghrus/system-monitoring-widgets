import type { GpuMetric } from "../../shared/types";
import { execText, firstLine } from "../exec";

let smiPath: string | null | undefined; // undefined = ещё не искали

async function probe(): Promise<string | null> {
  if (smiPath !== undefined) return smiPath;
  const candidates =
    process.platform === "win32"
      ? [
          "nvidia-smi",
          "C:\\Windows\\System32\\nvidia-smi.exe",
          "C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe",
        ]
      : ["nvidia-smi", "/usr/bin/nvidia-smi", "/usr/local/bin/nvidia-smi"];
  for (const c of candidates) {
    const out = await execText(c, ["--query-gpu=name", "--format=csv,noheader"], 4000);
    if (out && !/error/i.test(out)) {
      smiPath = c;
      return c;
    }
  }
  smiPath = null;
  return null;
}

/** Метрики NVIDIA GPU через nvidia-smi (Windows + Linux). null — если NVIDIA нет. */
export async function collectNvidia(): Promise<GpuMetric | null> {
  const p = await probe();
  if (!p) return null;
  const out = await firstLine(
    await execText(
      p,
      [
        "--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,name",
        "--format=csv,noheader,nounits",
      ],
      3000,
    ),
  );
  if (!out) return null;
  const [u, mu, mt, t, ...nameParts] = out.split(",").map((s) => s.trim());
  const name = nameParts.join(",").trim() || "NVIDIA GPU";
  const num = (v: string | undefined): number | null => {
    const n = Number(v);
    return v !== undefined && Number.isFinite(n) ? n : null;
  };
  const temp = num(t);
  return {
    name,
    vendor: "nvidia",
    source: "nvidia-smi",
    utilizationPct: num(u),
    memoryUsedMb: num(mu),
    memoryTotalMb: num(mt),
    temperatureC: temp !== null && temp > 0 ? temp : null,
  };
}
