#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

fail() { printf '%s\n' "$1" >&2; exit 1; }
case "$(uname -s)" in
  Darwin) format=dmg ;;
  Linux)
    if command -v apt >/dev/null; then format=deb
    elif command -v dnf >/dev/null; then format=rpm
    else fail 'Поддерживаются системы с apt или dnf.'
    fi ;;
  *) fail 'Запустите установщик на macOS или Linux.' ;;
esac

for tool in cargo rustc npx; do
  command -v "$tool" >/dev/null || fail "Не найден $tool. Проверьте требования в INSTALL.md."
done
unset GITLAB_URL GITLAB_TOKEN GITLAB_PROJECT_ID
cd desktop
export CARGO_TARGET_DIR="$PWD/target"
printf 'Сборка GitPulse (%s). При первом запуске потребуется интернет.\n' "$format"
npx --yes '@tauri-apps/cli@2' build --bundles "$format" -- --locked

shopt -s nullglob
packages=("$CARGO_TARGET_DIR/release/bundle/$format/"*."$format")
[[ ${#packages[@]} -eq 1 ]] || fail "Проверьте содержимое $CARGO_TARGET_DIR/release/bundle/$format. Ожидался один пакет."
package=${packages[0]}
printf 'Пакет создан: %s\n' "$package"
if [[ "$format" == dmg ]]; then
  echo 'Перетащите GitPulse в «Программы» в открывшемся окне.'
  open "$package"
  exit 0
fi

printf 'Установить пакет через sudo? [y/N] '
read -r answer || exit 0
case "$answer" in
  y|Y|д|Д)
    if [[ "$format" == deb ]]; then
      sudo apt install "$package"
    else
      sudo dnf install "$package"
    fi ;;
  *) echo 'Пакет оставлен для ручной установки.' ;;
esac
