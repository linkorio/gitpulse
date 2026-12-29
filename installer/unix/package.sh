#!/usr/bin/env bash
# Create source distributions without including untracked user data or build output.
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p target
for platform in macOS Linux; do
  folder="GitPulse-$platform"
  staging=$(mktemp -d "target/$folder.XXXXXXXX")
  base="$staging/$folder"
  mkdir -p "$base"/{ui,src,desktop/src,desktop/icons,installer/unix}
  cp Cargo.toml Cargo.lock LICENSE NOTICE team.example.json "$base/"
  cp src/{activity,cache,gitlab,lib,main,projects,team}.rs "$base/src/"
  cp ui/{activity,app,calendar,connection,groups,i18n,lines,navigation,team,theme}.js "$base/ui/"
  cp ui/{index,person,project}.html ui/demo.json ui/style.css "$base/ui/"
  cp desktop/{Cargo.toml,Cargo.lock,tauri.conf.json,build.rs} "$base/desktop/"
  cp desktop/src/{main,export,vault}.rs "$base/desktop/src/"
  cp desktop/icons/icon.{png,ico,icns} "$base/desktop/icons/"
  cp installer/unix/INSTALL{,.en}.md "$base/"
  launcher=Install.command
  if [[ "$platform" == Linux ]]; then launcher=install.sh; fi
  tr -d '\r' < installer/unix/install.command > "$base/installer/unix/install.command"
  printf '%s\n' '#!/usr/bin/env bash' 'set -e' 'cd "$(dirname "$0")"' 'exec bash installer/unix/install.command' > "$base/$launcher"
  chmod 755 "$base/$launcher"
  tar -czf "target/$folder-source.tar.gz" -C "$staging" "$folder"
  printf '%s\n' "target/$folder-source.tar.gz"
done
