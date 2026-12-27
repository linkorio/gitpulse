use std::{io::Write, path::Path};

fn validate_name(name: &str) -> Result<(), String> {
    if name.len() > 120
        || !name.ends_with(".csv")
        || !name.starts_with("gitpulse-")
        || !name
            .trim_end_matches(".csv")
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-')
    {
        return Err("Некорректное имя CSV".into());
    }
    Ok(())
}

fn write_csv(path: &Path, text: &str, overwrite: bool) -> Result<(), String> {
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("csv"))
    {
        return Err("Выберите имя с расширением .csv".into());
    }
    let save = || -> std::io::Result<()> {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .create_new(!overwrite)
            .truncate(overwrite)
            .open(path)?;
        file.write_all(b"\xef\xbb\xbf")?;
        file.write_all(text.as_bytes())?;
        file.sync_all()
    };
    save().map_err(|e| format!("Не удалось сохранить CSV. {e}"))
}

#[cfg(windows)]
fn choose_file(owner: isize, name: &str) -> Result<Option<std::path::PathBuf>, String> {
    use std::{ffi::OsString, os::windows::ffi::OsStringExt};
    use windows_sys::Win32::UI::Controls::Dialogs::*;
    let mut buffer = vec![0u16; 32768];
    for (out, ch) in buffer.iter_mut().zip(name.encode_utf16()) {
        *out = ch
    }
    let filter: Vec<_> = "CSV (*.csv)\0*.csv\0\0".encode_utf16().collect();
    let extension: Vec<_> = "csv\0".encode_utf16().collect();
    let mut options = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner as _,
        lpstrFilter: filter.as_ptr(),
        nFilterIndex: 1,
        lpstrFile: buffer.as_mut_ptr(),
        nMaxFile: buffer.len() as u32,
        lpstrDefExt: extension.as_ptr(),
        Flags: OFN_EXPLORER
            | OFN_NOCHANGEDIR
            | OFN_PATHMUSTEXIST
            | OFN_OVERWRITEPROMPT
            | OFN_HIDEREADONLY,
        ..Default::default()
    };
    // SAFETY: all UTF-16 buffers are terminated and live for the synchronous dialog call.
    if unsafe { GetSaveFileNameW(&mut options) } == 0 {
        // SAFETY: read the dialog error on the calling thread immediately after failure.
        let code = unsafe { CommDlgExtendedError() };
        return if code == 0 {
            Ok(None)
        } else {
            Err(format!("Ошибка диалога сохранения Windows ({code})"))
        };
    }
    let len = buffer
        .iter()
        .position(|v| *v == 0)
        .ok_or("Слишком длинный путь")?;
    Ok(Some(OsString::from_wide(&buffer[..len]).into()))
}

#[tauri::command]
pub async fn save_csv(
    window: tauri::WebviewWindow,
    name: String,
    text: String,
) -> Result<Option<String>, String> {
    validate_name(&name)?;
    #[cfg(windows)]
    let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    #[cfg(not(windows))]
    let folder = {
        use tauri::Manager;
        window.path().download_dir().map_err(|e| e.to_string())?
    };
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        let Some(path) = choose_file(owner, &name)? else {
            return Ok(None);
        };
        #[cfg(not(windows))]
        let path = folder.join(name);
        write_csv(&path, &text, cfg!(windows))?;
        Ok(Some(path.display().to_string()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn csv_encoding_and_overwrite() {
        let path = std::env::temp_dir().join(format!(
            "gitpulse-{}-{}.csv",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let body = "\"Имя\";\"Коммиты\"\r\n\"Анна\";\"7\"";
        write_csv(&path, body, false).unwrap();
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            format!("\u{feff}{body}")
        );
        assert!(write_csv(&path, "x", false).is_err());
        write_csv(&path, "x", true).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"\xef\xbb\xbfx");
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn only_csv() {
        assert!(validate_name("gitpulse-2026-01-01-2026-12-31.csv").is_ok());
        assert!(validate_name("gitpulse-../data.csv").is_err());
        assert!(validate_name("gitpulse-report.exe").is_err());
    }
}
