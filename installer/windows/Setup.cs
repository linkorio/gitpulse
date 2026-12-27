// Offline Windows setup for machines without the Tauri CLI or NSIS.
using System;
using System.IO;
using System.Windows.Forms;

static class Setup
{
    const string Title = "GitPulse";
    const string Payload = "gitpulse-desktop.exe";

    [STAThread]
    static int Main()
    {
        Application.EnableVisualStyles();
        try
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                      "Programs", "GitPulse");
            string exe = Path.Combine(dir, Payload);
            string link = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                                       "GitPulse.lnk");
            bool installed = File.Exists(exe);
            DialogResult choice = MessageBox.Show(
                installed ? "Обновить GitPulse?\n\nДа — обновить\nНет — удалить программу\nОтмена — выйти"
                          : "Установить GitPulse для текущего пользователя?\n\n" + dir,
                Title, installed ? MessageBoxButtons.YesNoCancel : MessageBoxButtons.OKCancel,
                MessageBoxIcon.Question);
            if (choice == DialogResult.Cancel) return 0;
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic shortcut = shell.CreateShortcut(link);
            bool ownLink = !File.Exists(link) ||
                String.Equals((string)shortcut.TargetPath, exe, StringComparison.OrdinalIgnoreCase);
            if (choice == DialogResult.No)
            {
                if (MessageBox.Show("Удалить GitPulse? Настройки останутся на компьютере.", Title,
                    MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2)
                    != DialogResult.OK) return 0;
                File.Delete(exe);
                if (ownLink) File.Delete(link);
                if (Directory.GetFileSystemEntries(dir).Length == 0) Directory.Delete(dir);
                MessageBox.Show("GitPulse удалён.", Title);
                return 0;
            }
            if (!ownLink) throw new IOException("Ярлык GitPulse уже занят другой установкой.");
            Directory.CreateDirectory(dir);
            string temp = Path.Combine(dir, Path.GetRandomFileName());
            try
            {
                using (var source = typeof(Setup).Assembly.GetManifestResourceStream(Payload))
                using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write))
                    source.CopyTo(output);
                if (installed) File.Replace(temp, exe, null);
                else File.Move(temp, exe);
            }
            finally { File.Delete(temp); }
            shortcut.TargetPath = exe;
            shortcut.WorkingDirectory = dir;
            shortcut.Save();
            MessageBox.Show("GitPulse установлен. Откройте его в меню «Пуск».", Title);
            return 0;
        }
        catch (Exception e)
        {
            MessageBox.Show("Закройте GitPulse и повторите попытку.\n\n" + e.Message,
                            Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
