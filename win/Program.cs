// Entry point: resolves the embedded WebView2 assemblies, unpacks the web assets
// once per version and starts the window (or the headless --convert mode).
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Windows.Forms;

namespace MarkdownZuPDF
{
    internal static class Program
    {
        [DllImport("kernel32.dll")]
        private static extern bool AttachConsole(int processId);

        [STAThread]
        private static int Main(string[] args)
        {
            // Must be registered before any WebView2 type is touched.
            AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
            {
                var name = new AssemblyName(e.Name).Name + ".dll";
                using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
                {
                    if (stream == null) return null;
                    var bytes = new byte[stream.Length];
                    stream.Read(bytes, 0, bytes.Length);
                    return Assembly.Load(bytes);
                }
            };
            return Run(args);
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static int Run(string[] args)
        {
            bool headless = args.Contains("--convert");
            if (headless) AttachConsole(-1);

            string appDir;
            try
            {
                appDir = ExtractAssets();
            }
            catch (Exception ex)
            {
                MessageBox.Show("Die Programmdateien konnten nicht entpackt werden:\n" + ex.Message, "Markdown zu PDF",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 2;
            }

            var files = args
                .Where(a => !a.StartsWith("--") && File.Exists(a))
                .Select(Path.GetFullPath)
                .ToList();

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var form = new MainForm(appDir, files, headless);
            Application.Run(form);
            return form.ExitCode;
        }

        public static string DataRoot =>
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MarkdownZuPDF");

        // Unpacks assets.zip + WebView2Loader.dll into %LOCALAPPDATA%\MarkdownZuPDF\app-<hash>.
        private static string ExtractAssets()
        {
            var asm = Assembly.GetExecutingAssembly();
            byte[] zip = ReadResource(asm, "assets.zip");
            string hash;
            using (var sha = SHA1.Create())
                hash = BitConverter.ToString(sha.ComputeHash(zip)).Replace("-", "").Substring(0, 12).ToLowerInvariant();

            string dir = Path.Combine(DataRoot, "app-" + hash);
            string marker = Path.Combine(dir, ".complete");
            if (File.Exists(marker)) return dir;

            // Remove older unpacked versions.
            if (Directory.Exists(DataRoot))
            {
                foreach (var old in Directory.GetDirectories(DataRoot, "app-*"))
                {
                    try { Directory.Delete(old, true); } catch { /* in use by another instance */ }
                }
            }

            string tmp = dir + ".tmp-" + Guid.NewGuid().ToString("N").Substring(0, 6);
            Directory.CreateDirectory(tmp);
            using (var ms = new MemoryStream(zip))
            using (var archive = new ZipArchive(ms, ZipArchiveMode.Read))
                archive.ExtractToDirectory(tmp);
            File.WriteAllBytes(Path.Combine(tmp, "WebView2Loader.dll"), ReadResource(asm, "WebView2Loader.dll"));
            File.WriteAllText(Path.Combine(tmp, ".complete"), hash);

            try { Directory.Move(tmp, dir); }
            catch (IOException)
            {
                // Another instance finished first.
                try { Directory.Delete(tmp, true); } catch { }
                if (!File.Exists(marker)) throw;
            }
            return dir;
        }

        private static byte[] ReadResource(Assembly asm, string name)
        {
            using (var s = asm.GetManifestResourceStream(name))
            {
                if (s == null) throw new FileNotFoundException("Eingebettete Ressource fehlt: " + name);
                using (var ms = new MemoryStream())
                {
                    s.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }
    }
}
