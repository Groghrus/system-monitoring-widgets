import { initWidget } from "../common/widget";
import { fmtSpeedMBsPad, fmtGb } from "../common/format";

const box = document.querySelector<HTMLElement>("#diskRows")!;

interface DiskRow {
  root: HTMLElement;
  pct: HTMLElement;
  bar: HTMLElement;
  free: HTMLElement;
  io: HTMLElement;
}

const rows = new Map<string, DiskRow>();

/** Строка диска: кликабельна — открывает диск в проводнике/файловом менеджере. */
function buildRow(mount: string, fsType: string): DiskRow {
  const root = document.createElement("div");
  root.className = "disk";

  const head = document.createElement("div");
  head.className = "disk-head";
  const name = document.createElement("span");
  name.className = "disk-name";
  name.textContent = mount + " ";
  const type = document.createElement("span");
  type.className = "disk-type dim";
  type.textContent = fsType;
  name.appendChild(type);
  const pct = document.createElement("span");
  head.append(name, pct);

  const barWrap = document.createElement("div");
  barWrap.className = "bar";
  const bar = document.createElement("i");
  barWrap.appendChild(bar);

  const sub = document.createElement("div");
  sub.className = "disk-sub";
  const free = document.createElement("span");
  const io = document.createElement("span");
  sub.append(free, io);

  root.append(head, barWrap, sub);
  root.addEventListener("click", () => window.widgetApi.openDisk(mount));
  box.appendChild(root);

  return { root, pct, bar, free, io };
}

initWidget("disks", (s) => {
  const seen = new Set<string>();

  for (const d of s.disks) {
    seen.add(d.mount);
    let r = rows.get(d.mount);
    if (!r) {
      r = buildRow(d.mount, d.fsType);
      rows.set(d.mount, r);
    }
    const warn = d.usedPct >= 85;
    r.pct.textContent = Math.round(d.usedPct) + "%";
    r.pct.className = warn ? "c-warn" : "";
    r.bar.className = warn ? "f-warn" : "f-disk";
    r.bar.style.width = Math.max(0, Math.min(100, d.usedPct)) + "%";
    r.free.textContent = "СВОБОДНО " + fmtGb(d.freeGb) + " / " + fmtGb(d.totalGb);
    r.io.textContent = "R " + fmtSpeedMBsPad(d.readMBs) + " · W " + fmtSpeedMBsPad(d.writeMBs);
  }

  // раздел исчез (флешку вынули) — убираем строку
  for (const [mount, r] of rows) {
    if (!seen.has(mount)) {
      r.root.remove();
      rows.delete(mount);
    }
  }
});
