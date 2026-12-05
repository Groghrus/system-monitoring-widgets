import { readdirSync, readFileSync } from "node:fs";
import type { GpuMetric } from "../../shared/types";

function readNum(p: string): number | null {
  try {
    return Number(readFileSync(p, "utf8").trim());
  } catch {
    return null;
  }
}

/**
 * Метрики AMD GPU на Linux через sysfs amdgpu:
 *   gpu_busy_percent, mem_info_vram_used/total, hwmon temp1_input.
 * null — если amdgpu-карта не найдена.
 */
export function collectAmdSysfs(): GpuMetric | null {
  if (process.platform !== "linux") return null;
  let cards: string[];
  try {
    cards = readdirSync("/sys/class/drm").filter((d) => /^card\d+$/.test(d));
  } catch {
    return null;
  }

  for (const card of cards) {
    const dev = `/sys/class/drm/${card}/device`;
    const busy = readNum(`${dev}/gpu_busy_percent`);
    if (busy === null) continue;

    const used = readNum(`${dev}/mem_info_vram_used`);
    const total = readNum(`${dev}/mem_info_vram_total`);

    let temp: number | null = null;
    try {
      const hwmons = readdirSync(`${dev}/hwmon`);
      for (const h of hwmons) {
        const v = readNum(`${dev}/hwmon/${h}/temp1_input`);
        if (v !== null && v > 0) {
          temp = v / 1000;
          break;
        }
      }
    } catch {
      // hwmon может отсутствовать
    }

    let name = "AMD GPU";
    try {
      const n = readFileSync(`${dev}/product_name`, "utf8").trim();
      if (n) name = n;
    } catch {
      // product_name есть не во всех ядрах
    }

    return {
      name,
      vendor: "amd",
      source: "amdgpu-sysfs",
      utilizationPct: busy,
      memoryUsedMb: used !== null ? used / 1024 / 1024 : null,
      memoryTotalMb: total !== null ? total / 1024 / 1024 : null,
      temperatureC: temp,
    };
  }
  return null;
}
