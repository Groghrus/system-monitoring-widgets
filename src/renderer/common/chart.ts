type PctSetter = (pct: number | null) => void;

/** Круговой индикатор: возвращает сеттер процента (null → «—»). */
export function ringSetup(circle: SVGCircleElement, num: HTMLElement): PctSetter {
  const r = Number(circle.getAttribute("r")) || 24;
  const C = 2 * Math.PI * r;
  circle.style.strokeDasharray = String(C);
  circle.style.strokeDashoffset = String(C);
  return (p) => {
    if (p == null) {
      circle.style.strokeDashoffset = String(C);
      num.textContent = "—";
      return;
    }
    const v = Math.max(0, Math.min(100, p));
    circle.style.strokeDashoffset = String(C * (1 - v / 100));
    num.textContent = Math.round(v) + "%";
  };
}

/** Полоса: горизонтальная (по умолчанию) или вертикальная (мини-бары ядер). */
export function barSetup(bar: HTMLElement, vertical = false): PctSetter {
  return (p) => {
    const v = p == null ? 0 : Math.max(0, Math.min(100, p));
    if (vertical) bar.style.height = Math.max(3, v) + "%";
    else bar.style.width = v + "%";
  };
}

/** Живой график (спарклайн) с заливкой области под линией. */
export class Spark {
  private pts: number[] = [];

  constructor(
    private poly: SVGPolylineElement,
    private area: SVGPolygonElement | null,
    private opts: { len: number; max?: "pct" | "auto" },
  ) {}

  push(v: number): void {
    this.pts.push(v);
    if (this.pts.length > this.opts.len) this.pts.shift();
    this.redraw();
  }

  private redraw(): void {
    const n = this.pts.length;
    if (n < 2) return;
    const max = this.opts.max === "auto" ? Math.max(...this.pts) * 1.15 || 1 : 100;
    let s = "";
    for (let i = 0; i < n; i++) {
      const x = (i * 120) / (n - 1);
      const clamped = Math.max(0, Math.min(max, this.pts[i]));
      const y = 27 - (clamped / max) * 25;
      s += x.toFixed(1) + "," + y.toFixed(1) + " ";
    }
    this.poly.setAttribute("points", s.trim());
    this.area?.setAttribute("points", s.trim() + " 120,30 0,30");
  }
}
