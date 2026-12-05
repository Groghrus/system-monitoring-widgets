import si from "systeminformation";
import { readFileSync } from "node:fs";
import { execText } from "./exec";

export interface IfaceInfo {
  iface: string;
  kind: string | null;
  gateway: string | null;
  vpn: boolean;
}

/**
 * Имена VPN/virtual-адаптеров. Когда VPN активен, он перехватывает маршрут по
 * умолчанию — но показывать пользователю нужно физический адаптер (как Rainmeter):
 * Wi-Fi/Ethernet, его LAN-IP и шлюз роутера.
 */
const VPN_RE =
  /vpn|openvpn|tap|tun|wireguard|wintun|nordlynx|mullvad|zerotier|tailscale|hamachi|softether|anyconnect|globalprotect|protonvpn|expressvpn|surfshark|cyberghost|ppp|l2tp|sstp|ikev2|openconnect|utun|tunnel/i;

/** hex из /proc/net/route (little-endian) -> "192.168.1.1" */
function hexToIp(hex: string): string | null {
  if (!/^[0-9A-Fa-f]{8}$/.test(hex)) return null;
  const bytes = [
    parseInt(hex.slice(6, 8), 16),
    parseInt(hex.slice(4, 6), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(0, 2), 16),
  ];
  return bytes.join(".");
}

/** Шлюз по умолчанию для КАЖДОГО интерфейса (не только победившего в таблице маршрутов). */
async function readGateways(): Promise<Map<string, { gw: string; metric: number }>> {
  const out = new Map<string, { gw: string; metric: number }>();

  if (process.platform === "linux") {
    try {
      const txt = readFileSync("/proc/net/route", "utf8");
      for (const line of txt.split(/\r?\n/).slice(1)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 8) continue;
        const [iface, dest, gwHex, , , , metric] = parts;
        if (dest !== "00000000") continue;
        const gw = hexToIp(gwHex ?? "");
        if (!gw || gw === "0.0.0.0") continue;
        const m = Number(metric) || 0;
        const prev = out.get(iface);
        if (!prev || m < prev.metric) out.set(iface, { gw, metric: m });
      }
    } catch {
      // нет /proc/net/route
    }
  } else if (process.platform === "win32") {
    // Get-NetRoute локали-независим (объекты, а не локализованный текст route print)
    const res = await execText(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | " +
          "ForEach-Object { [string]$_.InterfaceAlias + '=' + [string]$_.NextHop + '=' + ([int]$_.RouteMetric + [int]$_.InterfaceMetric) }",
      ],
      8000,
    );
    if (res) {
      for (const line of res.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || !t.includes("=")) continue;
        const [iface, gw, metric] = t.split("=");
        if (!iface || !gw || gw === "0.0.0.0") continue;
        const m = Number(metric) || 0;
        const prev = out.get(iface);
        if (!prev || m < prev.metric) out.set(iface, { gw, metric: m });
      }
    }
  }
  return out;
}

/**
 * «Главный» интерфейс для виджета: физический адаптер с LAN-IP и шлюзом роутера.
 * VPN-адаптер показывается только если ничего другого нет (тогда ifaceKind = "VPN").
 */
export async function defaultIface(): Promise<IfaceInfo | null> {
  let list: Awaited<ReturnType<typeof si.networkInterfaces>> = [];
  try {
    list = await si.networkInterfaces();
  } catch {
    return null;
  }
  const candidates = list.filter((i) => !i.internal && !!i.ip4);
  if (candidates.length === 0) return null;

  const gateways = await readGateways();

  let best: (typeof candidates)[number] | null = null;
  let bestScore = -Infinity;
  for (const i of candidates) {
    const vpn = VPN_RE.test(i.iface ?? "");
    const gw = gateways.get(i.iface);
    let score = 0;
    if (gw) score += 4; // есть свой шлюз — реальный кандидат
    if (!vpn) score += 2;
    else score -= 2;
    if (i.virtual) score -= 1;
    if (/wireless|wired/i.test(i.type ?? "")) score += 1;
    if (gw) score -= (gw.metric || 0) / 10000; // при равенстве — меньшая метрика лучше
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (!best) return null;

  return {
    iface: best.iface,
    kind: best.type ?? null,
    gateway: gateways.get(best.iface)?.gw ?? null,
    vpn: VPN_RE.test(best.iface ?? ""),
  };
}

/** Ping: сначала шлюз, при отказе — внешний адрес (1.1.1.1).
 *  Windows: Test-Connection (объекты, локали-независимо; текст ping.exe в RU-локали
 *  печатает кириллицу в OEM-кодировке и не парсится).
 *  Linux: обычный ping (вывод в C-локали). */
export async function pingMs(host: string): Promise<number | null> {
  const targets =
    process.platform === "win32"
      ? host
        ? [host, "1.1.1.1"]
        : ["1.1.1.1"]
      : host
        ? [host, "1.1.1.1"]
        : [];
  for (const t of targets) {
    const v = process.platform === "win32" ? await testConnection(t) : await pingLinux(t);
    if (v != null) return v;
  }
  return null;
}

async function testConnection(host: string): Promise<number | null> {
  const safe = host.replace(/'/g, "");
  const out = await execText(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      "$r = Test-Connection -ComputerName '" +
        safe +
        "' -Count 1 -ErrorAction SilentlyContinue | Select-Object -First 1; " +
        "if ($r) { $v = $r.ResponseTime; if ($null -eq $v) { $v = $r.Latency }; 'OK=' + [int]$v } else { 'FAIL' }",
    ],
    6000,
  );
  const t = (out ?? "").trim();
  if (t.startsWith("OK=")) {
    const n = Number(t.slice(3));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

async function pingLinux(host: string): Promise<number | null> {
  const out = await execText("ping", ["-c", "1", "-W", "2", host], 3000);
  if (!out) return null;
  const m = out.match(/[=<]([\d.,]+)\s*(ms|мсек|мс)/i);
  return m ? Number(m[1].replace(",", ".")) : null;
}

/** SSID + уровень сигнала Wi-Fi (Windows: netsh, Linux: nmcli → /proc/net/wireless). */
export async function wifiInfo(): Promise<{ ssid: string | null; signalPct: number | null } | null> {
  if (process.platform === "win32") {
    const out = await execText("netsh", ["wlan", "show", "interfaces"], 4000);
    if (!out) return null;
    const lines = out.split(/\r?\n/);
    // RU-локаль: строка «Имя (SSID) : ...», EN: «SSID : ...»; BSSID пропускаем
    const ssidLine = lines.find((l) => /SSID\s*:/.test(l) && !/BSSID/.test(l));
    const ssid = ssidLine?.match(/:\s*(.*)$/)?.[1]?.trim() || null;
    const sigLine = lines.find((l) => /сигнал|signal/i.test(l));
    const signalPct = sigLine?.match(/(\d+)\s*%/)?.[1];
    if (!ssid && !signalPct) return null;
    return { ssid, signalPct: signalPct ? Number(signalPct) : null };
  }

  // Linux: сначала nmcli, затем /proc/net/wireless
  const nm = await execText("nmcli", ["-t", "-f", "IN-USE,SIGNAL,SSID", "dev", "wifi"], 3000);
  if (nm) {
    const line = nm
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /^\*:/i.test(l) || /^yes:/i.test(l));
    if (line) {
      const m = line.match(/^(?:\*|yes):(\d*):(.*)$/i);
      if (m) {
        return { ssid: m[2] || null, signalPct: m[1] ? Number(m[1]) : null };
      }
    }
  }
  try {
    const txt = readFileSync("/proc/net/wireless", "utf8");
    const rows = txt.split(/\r?\n/).slice(2);
    for (const r of rows) {
      const parts = r.trim().split(/[:\s]+/).filter(Boolean);
      if (parts.length >= 3) {
        const iface = parts[0];
        const link = Number(parts[2]);
        if (/wl|wlan|wlp/i.test(iface) && Number.isFinite(link) && link >= 0) {
          const ssidOut = await execText("iwgetid", ["-r"], 2000);
          return {
            ssid: ssidOut?.trim() || null,
            signalPct: Math.min(100, Math.round((link / 70) * 100)),
          };
        }
      }
    }
  } catch {
    // нет /proc/net/wireless
  }
  return null;
}
