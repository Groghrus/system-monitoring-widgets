export const pad2 = (n: number): string => String(n).padStart(2, "0");

export function fmtSpeedMBs(mbs: number | null): string {
  if (mbs == null) return "—";
  return mbs >= 1 ? mbs.toFixed(2) + " МБ/с" : Math.max(0, mbs * 1024).toFixed(0) + " КБ/с";
}

/**
 * Скорость фиксированной ширины — для колонок (R/W у дисков):
 * число дополнено пробелами слева, строка не меняет длину и не «дёргается».
 */
export function fmtSpeedMBsPad(mbs: number | null): string {
  if (mbs == null) return "—";
  if (mbs >= 1024) return (mbs / 1024).toFixed(1).padStart(6) + " ГБ/с";
  if (mbs >= 1) return mbs.toFixed(1).padStart(6) + " МБ/с";
  return Math.max(0, mbs * 1024).toFixed(0).padStart(6) + " КБ/с";
}

export function fmtSizeMb(mb: number): string {
  return mb >= 1024 ? (mb / 1024).toFixed(1) + " ГБ" : Math.round(mb) + " МБ";
}

export function fmtGb(gb: number): string {
  return gb >= 1 ? Math.round(gb * 10) / 10 + " ГБ" : Math.round(gb * 1024) + " МБ";
}

export function fmtUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? d + "д " + h + "ч" : h + "ч " + pad2(m) + "м";
}

export const WD = [
  "ВОСКРЕСЕНЬЕ", "ПОНЕДЕЛЬНИК", "ВТОРНИК", "СРЕДА", "ЧЕТВЕРГ", "ПЯТНИЦА", "СУББОТА",
];
export const MON = [
  "ЯНВАРЯ", "ФЕВРАЛЯ", "МАРТА", "АПРЕЛЯ", "МАЯ", "ИЮНЯ",
  "ИЮЛЯ", "АВГУСТА", "СЕНТЯБРЯ", "ОКТЯБРЯ", "НОЯБРЯ", "ДЕКАБРЯ",
];

export function signalGlyphs(pct: number): string {
  return pct > 85 ? "▂▄▆█" : pct > 65 ? "▂▄▆" : pct > 40 ? "▂▄" : "▁";
}
