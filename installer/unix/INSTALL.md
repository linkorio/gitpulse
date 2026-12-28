# GitPulse · Установка из исходников

[English](INSTALL.en.md)

Для первой сборки нужны интернет, Rust stable с Cargo, Node.js 22 с npm и [системные зависимости Tauri](https://v2.tauri.app/start/prerequisites/). Установщик загружает Tauri CLI 2 через npx. Токен GitLab для установки не нужен.

На macOS установите Xcode Command Line Tools, на Linux — зависимости разработки Tauri, включая WebKitGTK 4.1. Запускайте скрипт от обычного пользователя.

## Запуск из репозитория на macOS и Linux

Если вы клонировали репозиторий или распаковали ZIP с GitHub, откройте терминал в корне проекта, где находятся `Cargo.toml` и папка `installer`. Выполните обе команды. Имя скрипта начинается со строчной `i`.

```sh
cd installer/unix
bash install.command
```

Если терминал уже открыт в `installer/unix`, выполните только вторую команду.

## Запуск из архива для вашей системы

Если вы скачали один из архивов ниже, распакуйте его и откройте терминал в указанной папке. В этих архивах есть дополнительные скрипты запуска.

| Архив | Папка | Команда |
|---|---|---|
| `GitPulse-macOS-source.tar.gz` | `GitPulse-macOS` | `bash Install.command` |
| `GitPulse-Linux-source.tar.gz` | `GitPulse-Linux` | `bash install.sh` |

## macOS

Скрипт соберёт [DMG](https://v2.tauri.app/distribute/dmg/) для архитектуры текущего Mac и откроет его. Перетащите GitPulse в «Программы». Сертификат издателя и нотариальное заверение Apple не настроены.

## Linux

Скрипт соберёт [DEB](https://v2.tauri.app/distribute/debian/) для apt или [RPM](https://v2.tauri.app/distribute/rpm/) для dnf. Подтвердите установку клавишей Y и Enter либо нажмите Enter, чтобы только сохранить пакет.

Путь к пакету выводится после сборки. Файлы находятся в `desktop/target/release/bundle/`. После установки запустите GitPulse и нажмите «Подключить GitLab».
