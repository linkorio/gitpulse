# GitPulse · Установка из исходников

Распакуйте архив в доступную для записи папку. Для первой сборки нужны интернет, Rust stable с Cargo, Node.js 22 с npm и [системные зависимости Tauri](https://v2.tauri.app/start/prerequisites/). Установщик загружает Tauri CLI 2 через npx. Токен GitLab для установки не нужен.

## macOS

Установите инструменты разработчика Xcode Command Line Tools. Откройте Terminal в распакованной папке и выполните `bash Install.command`. Скрипт соберёт [DMG](https://v2.tauri.app/distribute/dmg/) для архитектуры текущего Mac и откроет его. Перетащите GitPulse в «Программы». Сертификат издателя и нотариальное заверение Apple не настроены.

## Linux

Установите зависимости разработки Tauri для своего дистрибутива, включая WebKitGTK 4.1. Выполните `bash install.sh` из распакованной папки от обычного пользователя. Скрипт соберёт [DEB](https://v2.tauri.app/distribute/debian/) для apt или [RPM](https://v2.tauri.app/distribute/rpm/) для dnf. Подтвердите установку клавишей Y и Enter либо нажмите Enter, чтобы только сохранить пакет.

Путь к пакету выводится после сборки. Файлы находятся в `desktop/target/release/bundle/`. После установки запустите GitPulse и нажмите «Подключить GitLab».
