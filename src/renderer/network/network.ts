import { initWidget } from "../common/widget";
import { Spark } from "../common/chart";
import { pad2, fmtSpeedMBs, fmtSizeMb, fmtUptime, WD, MON, signalGlyphs } from "../common/format";

function $<T extends HTMLElement>(sel: string): T {
  return document.querySelector<T>(sel)!;
}

function clockTick(): void {
  const n = new Date();
  $<HTMLElement>("[data-clock]").textContent = pad2(n.getHours()) + ":" + pad2(n.getMinutes());
  $<HTMLElement>("[data-clocksec]").textContent = ":" + pad2(n.getSeconds());
  $<HTMLElement>("[data-date]").textContent =
    WD[n.getDay()] + ", " + n.getDate() + " " + MON[n.getMonth()] + " " + n.getFullYear();
}
setInterval(clockTick, 250);
clockTick();

const downSpark = new Spark(
  document.querySelector<SVGPolylineElement>(".spark-line")!,
  document.querySelector<SVGPolygonElement>(".spark-area")!,
  { len: 44, max: "auto" },
);

initWidget("network", (s) => {
  $<HTMLElement>("[data-uptime]").textContent = fmtUptime(s.uptimeSec);

  const n = s.net;
  const ifaceEl = $<HTMLElement>("[data-iface]");

  if (n) {
    if (n.ifaceKind === "Wi-Fi") {
      let line = "Wi-Fi";
      if (n.ssid) line += " · " + n.ssid;
      if (n.signalPct != null) line += " · " + signalGlyphs(n.signalPct) + " " + n.signalPct + "%";
      ifaceEl.textContent = line;
    } else if (n.vpn) {
      ifaceEl.textContent = "VPN" + (n.iface ? " · " + n.iface : "");
    } else {
      const kind = n.ifaceKind || "Сеть";
      const same = !!n.iface && n.iface.toLowerCase() === kind.toLowerCase();
      ifaceEl.textContent = same ? kind : n.iface ? kind + " · " + n.iface : kind;
    }
  } else {
    ifaceEl.textContent = "нет соединения";
  }

  $<HTMLElement>("[data-ping]").textContent =
    n && n.pingMs != null ? "PING " + Math.round(n.pingMs) + " ms" : "PING — ms";

  $<HTMLElement>("[data-downtxt]").textContent = "↓ " + fmtSpeedMBs(n ? n.rxMBs : null);
  $<HTMLElement>("[data-uptxt]").textContent = "↑ " + fmtSpeedMBs(n ? n.txMBs : null);
  downSpark.push(n ? n.rxMBs : 0);

  $<HTMLElement>("[data-totals]").textContent = n
    ? "СЕССИЯ: ↓ " + fmtSizeMb(n.rxTotalMb) + " · ↑ " + fmtSizeMb(n.txTotalMb)
    : "СЕССИЯ: —";

  $<HTMLElement>("[data-ips]").textContent =
    n && n.ip ? "IP: " + n.ip + (n.gateway ? " · ШЛЮЗ: " + n.gateway : "") : "IP: —";

  $<HTMLElement>("[data-wan]").textContent = "ВНЕШНИЙ IP: " + (n?.wanIp ?? "—");
});
