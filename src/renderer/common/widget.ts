import type { Snapshot, Theme, WidgetId, WidgetApi } from "../../shared/types";

declare global {
  interface Window {
    widgetApi: WidgetApi;
  }
}

let readySent = false;
let lastH = 0;

/**
 * Общая инициализация страницы виджета: подписка на метрики и тему,
 * автоматическая подгонка высоты окна, сигнал готовности главному процессу.
 */
export function initWidget(id: WidgetId, onSnap: (s: Snapshot) => void): void {
  window.widgetApi.onTheme((t: Theme) => {
    document.documentElement.dataset.theme = t;
  });
  window.widgetApi.onBg((transparent: boolean) => {
    document.documentElement.dataset.solid = transparent ? "0" : "1";
  });

  window.widgetApi.onSnapshot((s: Snapshot) => {
    onSnap(s);

    const h = document.body.scrollHeight;
    if (Math.abs(h - lastH) > 2) {
      lastH = h;
      window.widgetApi.resize(id, h);
    }
    if (!readySent) {
      readySent = true;
      window.widgetApi.ready(id);
    }
  });

  // страховка: сообщить готовность, даже если метрики не пришли
  setTimeout(() => {
    if (!readySent) {
      readySent = true;
      window.widgetApi.ready(id);
    }
  }, 2500);
}
