import { initWidget } from "../common/widget";
import { ringSetup, barSetup, Spark } from "../common/chart";

function $<T extends HTMLElement>(sel: string): T {
  return document.querySelector<T>(sel)!;
}
function circle(sel: string): SVGCircleElement {
  return document.querySelector<SVGCircleElement>(sel)!;
}

const ring = (k: "cpu" | "ram" | "gpu" | "swap") =>
  ringSetup(circle(`[data-ring="${k}"]`), $<HTMLElement>(`[data-num="${k}"]`));

const set = {
  cpu: ring("cpu"),
  ram: ring("ram"),
  gpu: ring("gpu"),
  swap: ring("swap"),
};

const coresBox = document.querySelector<HTMLElement>("#cores")!;
let coreBars: Array<(p: number) => void> = [];
const cpuNow = $<HTMLElement>("#cpuNow");
const gpuCell = $<HTMLElement>("[data-gpu-cell]");

const spark = new Spark(
  document.querySelector<SVGPolylineElement>(".spark-line")!,
  document.querySelector<SVGPolygonElement>(".spark-area")!,
  { len: 44, max: "pct" },
);

document.querySelector<HTMLElement>(".w-title")!.addEventListener("click", () => {
  window.widgetApi.openTaskManager();
});

initWidget("system", (s) => {
  set.cpu(s.cpu.loadPct);
  set.ram(s.ram.usedPct);
  set.gpu(s.gpu ? s.gpu.utilizationPct : null);
  set.swap(s.swap.totalMb > 0 ? s.swap.usedPct : null);

  if (coreBars.length !== s.cpu.cores.length) {
    coresBox.innerHTML = "";
    coreBars = s.cpu.cores.map(() => {
      const el = document.createElement("div");
      el.className = "core-bar";
      coresBox.appendChild(el);
      return barSetup(el, true);
    });
  }
  s.cpu.cores.forEach((c, i) => coreBars[i](c));

  const temp = s.cpu.temperatureC != null ? " · " + Math.round(s.cpu.temperatureC) + "°" : "";
  const speed = s.cpu.speedGhz != null ? " · " + s.cpu.speedGhz.toFixed(1) + " ГГц" : "";
  cpuNow.textContent = Math.round(s.cpu.loadPct) + "%" + temp + speed;

  spark.push(s.cpu.loadPct);

  if (s.gpu) {
    const mem = s.gpu.memoryUsedMb != null ? " · VRAM " + Math.round(s.gpu.memoryUsedMb) + " МБ" : "";
    const gtemp = s.gpu.temperatureC != null ? " · " + Math.round(s.gpu.temperatureC) + "°" : "";
    gpuCell.title = s.gpu.name + mem + gtemp;
  } else {
    gpuCell.title = "GPU не найден";
  }
});
