#!/usr/bin/env node
/**
 * Пост-обработка .deb от electron-builder для Ubuntu 23.10+.
 *
 * Проблема: postinst, который генерирует electron-builder, проверяет
 * `unshare --user true` ОТ ИМЕНИ ROOT. Root всегда может создать user namespace —
 * даже когда AppArmor запрещает это обычному пользователю. Из-за этого на Ubuntu
 * 23.10+ (apparmor_restrict_unprivileged_userns=1) скрипт ошибочно выставляет
 * chrome-sandbox в 0755, песочница Chromium не может запуститься и приложение
 * падает с FATAL:setuid_sandbox_host.cc при запуске из меню GNOME.
 *
 * Что делает этот скрипт:
 * 1) кладёт в пакет AppArmor-профиль /etc/apparmor.d/system-monitoring-widgets
 *    с разрешением userns (штатный механизм Ubuntu, как у VS Code/Discord);
 * 2) дописывает в postinst перезагрузку профиля через apparmor_parser;
 * 3) пересобирает deb (xz -9) и синхронизирует release/latest-linux.yml —
 *    electron-builder считает sha512/size ДО патча, и манифест автообновления
 *    обязан соответствовать итоговому файлу, иначе обновление упадёт на проверке.
 *
 * Примечание: `chmod 4755` на chrome-sandbox тут НЕ нужен — запасная SUID-песочница
 * не работает из-за пробела в пути '/opt/SysMon Widgets/...': помощник Chromium
 * обрезает путь на пробеле (в журнале: "LaunchProcess: failed to execvp: /opt/SysMon").
 * Пока в имени продукта есть пробел, единственный рабочий вариант — профиль с userns.
 *
 * Использование: node scripts/patch-deb.mjs [путь-к-deb]
 * (по умолчанию — release/system-monitoring-widgets_0.1.0_amd64.deb)
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const MARK = "# --- smw: Ubuntu 23.10+ sandbox fix ---";

const deb = path.resolve(process.argv[2] ?? "release/system-monitoring-widgets_0.1.0_amd64.deb");
if (!existsSync(deb)) {
  console.warn(`[patch-deb] ${deb} не найден — пропускаю (deb не собирался?)`);
  process.exit(0);
}

const profileSrc = path.join("scripts", "apparmor-profile");
if (!existsSync(profileSrc)) {
  console.error(`[patch-deb] не найден ${profileSrc}`);
  process.exit(1);
}

const tmp = mkdtempSync(path.join(os.tmpdir(), "smw-deb-"));
console.log(`[patch-deb] распаковываю ${deb}`);
execFileSync("dpkg-deb", ["-R", deb, tmp], { stdio: "inherit" });

// 1) AppArmor-профиль внутрь пакета
const profileDest = path.join(tmp, "etc", "apparmor.d", "system-monitoring-widgets");
mkdirSync(path.dirname(profileDest), { recursive: true });
cpSync(profileSrc, profileDest);

// 2) postinst: перезагрузка AppArmor-профиля
const postinst = path.join(tmp, "DEBIAN", "postinst");
let script = readFileSync(postinst, "utf8");
if (!script.includes(MARK)) {
  script += [
    "",
    MARK,
    // Профиль с разрешением userns для песочницы Chromium (Ubuntu 23.10+).
    // На системах без AppArmor или со старым парсером просто пропускаем.
    "if command -v apparmor_parser >/dev/null 2>&1 && [ -f /etc/apparmor.d/system-monitoring-widgets ]; then",
    "    apparmor_parser -r /etc/apparmor.d/system-monitoring-widgets || true",
    "fi",
    "",
  ].join("\n");
  writeFileSync(postinst, script);
}

// 3) собрать обратно; --root-owner-group держит владельцем всех файлов root:root
console.log(`[patch-deb] собираю обратно (root:root, xz -9)`);
execFileSync("dpkg-deb", ["--root-owner-group", "-Zxz", "-z9", "-b", tmp, deb], { stdio: "inherit" });
rmSync(tmp, { recursive: true, force: true });

// 4) синхронизировать latest-linux.yml с итоговым deb (sha512/size)
const yml = path.join(path.dirname(deb), "latest-linux.yml");
if (existsSync(yml)) {
  const debName = path.basename(deb);
  const sha512 = createHash("sha512").update(readFileSync(deb)).digest("base64");
  const size = statSync(deb).size;
  const lines = readFileSync(yml, "utf8").split("\n");
  let inDebEntry = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^ {2}- url: |^path: /.test(line)) {
      inDebEntry = line.includes(debName);
      continue;
    }
    if (inDebEntry && /^(\s*)sha512: /.test(line)) {
      lines[i] = line.replace(/^(\s*)sha512: .*$/, `$1sha512: ${sha512}`);
    } else if (inDebEntry && /^(\s*)size: /.test(line)) {
      lines[i] = line.replace(/^(\s*)size: .*$/, `$1size: ${size}`);
      inDebEntry = false;
    }
  }
  writeFileSync(yml, lines.join("\n"));
  console.log("[patch-deb] latest-linux.yml синхронизирован (sha512, size под итоговый deb)");
} else {
  console.warn("[patch-deb] latest-linux.yml не найден рядом с deb — пропускаю синхронизацию");
}

console.log(`[patch-deb] готово: ${deb}`);
console.log("[patch-deb] проверка: dpkg-deb -c " + deb + " | grep apparmor");
