# Установка GitPulse

[Скачайте установщик для своей системы](download.md). Если скачали ZIP из GitHub Actions, сначала распакуйте архив.

Если готового пакета для macOS или Linux нет, установите [зависимости для сборки из исходников](../installer/unix/INSTALL.md). Из корня репозитория выполните `bash installer/unix/install.command`.

Для создания архивов с исходниками выполните `bash installer/unix/package.sh` из корня проекта. В `target/` появятся два архива. После распаковки откройте терминал в папке `GitPulse-macOS` и выполните `bash Install.command` или в папке `GitPulse-Linux` и выполните `bash install.sh`.

| Система | Пакет | Установка |
|---|---|---|
| Windows x64 | `*-setup.exe` | Запустите мастер NSIS и выберите язык. Установка выполняется для текущего пользователя. |
| macOS Intel и Apple Silicon | `.dmg` | Откройте образ, перетащите GitPulse в «Программы» и извлеките образ. |
| Ubuntu и Debian x64 | `.deb` | В папке загрузки выполните `sudo apt install ./имя-файла.deb`, подставив имя пакета. |
| Fedora x64 | `.rpm` | Выполните `sudo dnf install ./имя-файла.rpm`, подставив имя пакета. |

Пакеты собираются без сертификатов издателя и нотариального заверения Apple. Система может предупредить о неизвестном издателе или заблокировать запуск. Для публичного распространения настройте подпись для [Windows](https://v2.tauri.app/distribute/sign/windows/) и [macOS](https://v2.tauri.app/distribute/sign/macos/).

### Отдельная офлайн-сборка для Windows

Для `GitPulse-Setup-x64.exe` нужны .NET Framework 4.x и установленный WebView2 Runtime. Мастер помещает приложение в `%LOCALAPPDATA%\Programs\GitPulse` и добавляет ярлык в меню «Пуск». Сохраните установщик. Для обновления или удаления закройте GitPulse и снова откройте установщик. Удаление сохраняет пользовательские настройки. Используйте один способ установки на компьютере.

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

Для локальной сборки на целевой ОС установите [зависимости Tauri](https://v2.tauri.app/start/prerequisites/), Rust stable и Node.js с npm. Перейдите в `desktop` и выполните команды для своей системы.

**Windows**

```powershell
npx --yes "@tauri-apps/cli@2" build --bundles nsis -- --locked
```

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

**Офлайн-сборка Windows без Node.js и NSIS** выполняется из корня проекта с уже загруженными зависимостями Cargo. Закройте запущенную копию EXE перед сборкой.

```powershell
cargo build --release --locked --offline --manifest-path desktop/Cargo.toml
.\installer\windows\build.cmd
```

Результат находится в `desktop\target\GitPulse-Setup-x64.exe`.

[Обновление и удаление](operations.md) · [Проверка выпуска](release.md) · [Оглавление](home.md)
