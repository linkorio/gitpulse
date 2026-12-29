# Установка GitPulse

[English](en/install.md)

[Скачайте установщик для своей системы](download.md). Если скачали ZIP из GitHub Actions, сначала распакуйте архив.

Если готового пакета для macOS или Linux нет, установите [зависимости для сборки из исходников](../installer/unix/INSTALL.md). Из корня репозитория выполните `bash installer/unix/install.command`.

Для создания архивов с исходниками выполните `bash installer/unix/package.sh` из корня проекта. В `target/` появятся два архива. После распаковки откройте терминал в папке `GitPulse-macOS` и выполните `bash Install.command` или в папке `GitPulse-Linux` и выполните `bash install.sh`.

| Система | Пакет | Установка |
|---|---|---|
| Windows x64 | `.exe` | Выберите язык и следуйте подсказкам мастера для текущего пользователя. |
| macOS Intel и Apple Silicon | `.dmg` | Откройте образ, перетащите GitPulse в «Программы» и извлеките образ. |
| Ubuntu и Debian x64 | `.deb` | В папке загрузки выполните `sudo apt install ./имя-файла.deb`, подставив имя пакета. |
| Fedora x64 | `.rpm` | Выполните `sudo dnf install ./имя-файла.rpm`, подставив имя пакета. |

Пакеты собираются без сертификатов издателя и нотариального заверения Apple. Система может предупредить о неизвестном издателе или заблокировать запуск. Для публичного распространения настройте подпись для [Windows](https://v2.tauri.app/distribute/sign/windows/) и [macOS](https://v2.tauri.app/distribute/sign/macos/).

### Мастер установки Windows

При сборке из текущих исходников установщик копирует [Apache License 2.0](../LICENSE) и [сведения об авторстве](../NOTICE) в папку программы под именами `GitPulse-LICENSE.txt` и `GitPulse-NOTICE.txt`. Для старых сборок смотрите лицензию в самом установщике.

Для работы GitPulse нужен WebView2 Runtime. Перед обновлением закройте GitPulse. При переходе со старого пакета NSIS сначала удалите его через список установленных приложений Windows.

1. Выберите русский или английский язык и нажмите **Далее**. Прочитайте лицензию в мастере. Для продолжения примите условия. Кнопка **Отмена** закрывает мастер.
2. Выберите папку с правом записи. По умолчанию это `%LOCALAPPDATA%\Programs\GitPulse`. Ярлык в меню «Пуск» создаётся автоматически, на рабочем столе — по желанию.
3. Проверьте параметры. При необходимости нажмите **Назад**, затем **Установить**.
4. На последнем экране мастер поблагодарит за установку и предложит открыть приложение. Снимите флажок **Запустить GitPulse**, если хотите завершить установку без запуска. Ссылка **Документация на GitHub** открывает руководство в браузере.

Для обновления снова запустите мастер. Для удаления откройте список установленных приложений Windows. Настройки и кэш остаются на диске.

## Настройки команды

Для настройки откройте [Команда → Состав команды](gitlab.md#2-задайте-состав-команды). Состав сохраняется локально для адреса GitLab. Чтобы задать список через файл, скопируйте созданный при первом запуске образец `team.example.json` рядом под именем `team.json` и укажите логины и почтовые адреса участников.

| Система | Папка настроек |
|---|---|
| Windows | `%APPDATA%\dev.gitpulse.desktop` |
| macOS | `~/Library/Application Support/dev.gitpulse.desktop` |
| Linux | `$XDG_CONFIG_HOME/dev.gitpulse.desktop`, обычно `~/.config/dev.gitpulse.desktop` |

Для [подключения GitLab](gitlab.md) откройте форму в верхней панели. В установочные пакеты входит только образец команды. Токен и адрес сервера в него не включаются.

## Сборка

В GitHub Actions выберите **GitPulse installers → Run workflow**. Сборка также запускается при отправке тега вида `v0.1.0`. Пакеты доступны в разделе **Artifacts** запуска. Публикация релиза не выполняется.

**Windows x64** требует Rust stable, [зависимости Tauri](https://v2.tauri.app/start/prerequisites/) и [Inno Setup 7](https://jrsoftware.org/isdl.php). Для переносного компилятора задайте в переменной `ISCC` полный путь к `ISCC.exe`. Закройте запущенную копию EXE. Из корня проекта выполните

```powershell
cargo build --release --locked --manifest-path desktop/Cargo.toml
.\installer\windows\build.cmd
```

Готовый мастер находится в `desktop\target\GitPulse-Setup-x64.exe`. Для сборки без сети с загруженными зависимостями добавьте `--offline` после `cargo build`.

Для macOS и Linux установите [зависимости Tauri](https://v2.tauri.app/start/prerequisites/), Rust stable и Node.js с npm. Выполняйте команды из `desktop`.

**macOS**

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx --yes "@tauri-apps/cli@2" build --target universal-apple-darwin --bundles dmg -- --locked
```

**Linux**

```sh
npx --yes "@tauri-apps/cli@2" build --bundles deb,rpm -- --locked
```

Ищите пакеты в `desktop/target/release/bundle/`, для универсальной сборки macOS — в `desktop/target/universal-apple-darwin/release/bundle/`.

[Обновление и удаление](operations.md) · [Проверка выпуска](release.md) · [Оглавление](home.md)
