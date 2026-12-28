#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

msg() { case "${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}" in ru*) printf '%s' "$1" ;; *) printf '%s' "$2" ;; esac; }
fail() { printf '%s\n' "$1" >&2; exit 1; }
case "$(uname -s)" in
  Darwin) format=dmg ;;
  Linux)
    if command -v apt >/dev/null; then format=deb
    elif command -v dnf >/dev/null; then format=rpm
    else fail "$(msg 'Поддерживаются системы с apt или dnf.' 'This installer requires apt or dnf.')"
    fi ;;
  *) fail "$(msg 'Запустите установщик на macOS или Linux.' 'Run this installer on macOS or Linux.')" ;;
esac

for tool in cargo rustc npx; do
  command -v "$tool" >/dev/null || fail "$(msg "Не найден $tool. Проверьте требования в INSTALL.md." "Missing $tool. See INSTALL.en.md for prerequisites.")"
done
unset GITLAB_URL GITLAB_TOKEN GITLAB_PROJECT_ID
cd desktop
export CARGO_TARGET_DIR="$PWD/target"
echo "$(msg "Сборка GitPulse ($format). При первом запуске потребуется интернет." "Building GitPulse ($format). The first run requires internet access.")"
npx --yes '@tauri-apps/cli@2' build --bundles "$format" -- --locked

shopt -s nullglob
packages=("$CARGO_TARGET_DIR/release/bundle/$format/"*."$format")
[[ ${#packages[@]} -eq 1 ]] || fail "$(msg "Ожидался один пакет в" "Expected one package in") $CARGO_TARGET_DIR/release/bundle/$format"
package=${packages[0]}
printf '%s %s\n' "$(msg 'Пакет создан:' 'Package created:')" "$package"
if [[ "$format" == dmg ]]; then
  echo "$(msg 'Перетащите GitPulse в «Программы» в открывшемся окне.' 'Drag GitPulse to Applications in the new window.')"
  open "$package"
  exit 0
fi

msg 'Установить пакет через sudo? [y/N] ' 'Install with sudo? [y/N] '
read -r answer || exit 0
case "$answer" in
  y|Y|д|Д)
    if [[ "$format" == deb ]]; then
      sudo apt install "$package"
    else
      sudo dnf install "$package"
    fi ;;
  *) echo "$(msg 'Пакет оставлен для ручной установки.' 'Package saved for manual installation.')" ;;
esac
