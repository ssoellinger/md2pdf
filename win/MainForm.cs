// Main window: hosts the shared HTML UI in one WebView2 and converts documents in a
// second WebView2 (behind it) using the bundled markdown-it pipeline + Page.printToPDF.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MarkdownZuPDF
{
    public class MainForm : Form
    {
        private readonly string appDir;
        private readonly List<string> startFiles;
        private readonly bool headless;
        private readonly WebView2 ui = new WebView2 { Dock = DockStyle.Fill };
        private readonly WebView2 renderer = new WebView2 { Dock = DockStyle.Fill };
        private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        private readonly HostFs hostFs = new HostFs();
        private string renderPageUrl;

        public int ExitCode { get; private set; }

        public MainForm(string appDir, List<string> startFiles, bool headless)
        {
            this.appDir = appDir;
            this.startFiles = startFiles;
            this.headless = headless;

            Text = "Markdown zu PDF";
            ClientSize = new Size(620, 640);
            MinimumSize = new Size(480, 520);
            BackColor = Color.FromArgb(0xf6, 0xf4, 0xef);
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            if (headless)
            {
                // Window must exist for WebView2, but stays invisible.
                ShowInTaskbar = false;
                Opacity = 0;
                StartPosition = FormStartPosition.Manual;
                Location = new Point(-20000, -20000);
            }

            Controls.Add(renderer);
            Controls.Add(ui);
            ui.BringToFront();
            Load += async (s, e) => await InitAsync();
        }

        private async Task InitAsync()
        {
            try
            {
                CoreWebView2Environment.SetLoaderDllFolderPath(appDir);
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.DataRoot, "WebView2"));
                await renderer.EnsureCoreWebView2Async(env);
                await ui.EnsureCoreWebView2Async(env);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                Fail("Microsoft Edge WebView2 ist nicht installiert.\nDownload: https://go.microsoft.com/fwlink/p/?LinkId=2124703");
                return;
            }
            catch (Exception ex)
            {
                Fail("WebView2 konnte nicht gestartet werden:\n" + ex.Message);
                return;
            }

            ConfigureRenderer();
            renderPageUrl = new Uri(Path.Combine(appDir, "render.html")).AbsoluteUri;

            if (headless)
            {
                await RunHeadlessAsync();
                return;
            }

            ConfigureUi();
            ui.CoreWebView2.Navigate(new Uri(Path.Combine(appDir, "ui", "index.html")).AbsoluteUri);
        }

        private void Fail(string message)
        {
            if (headless) Console.Error.WriteLine(message);
            else MessageBox.Show(message, "Markdown zu PDF", MessageBoxButtons.OK, MessageBoxIcon.Error);
            ExitCode = 2;
            Close();
        }

        private async Task RunHeadlessAsync()
        {
            foreach (var file in startFiles)
            {
                var r = await ConvertAsync(file, new Dictionary<string, object>());
                if (r.ContainsKey("error"))
                {
                    ExitCode = 1;
                    Console.Error.WriteLine("FEHLER " + file + ": " + r["error"]);
                }
                else
                {
                    var warnings = (List<string>)r["warnings"];
                    Console.WriteLine("OK " + r["output"] + (warnings.Count > 0 ? " (" + string.Join("; ", warnings) + ")" : ""));
                }
            }
            Close();
        }

        // ---------- UI bridge ----------

        private void ConfigureUi()
        {
            var core = ui.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            // Files dropped outside the drop zone must not navigate the UI.
            core.NavigationStarting += (s, e) =>
            {
                if (!e.Uri.EndsWith("/ui/index.html", StringComparison.OrdinalIgnoreCase)) e.Cancel = true;
            };
            core.AddScriptToExecuteOnDocumentCreatedAsync(File.ReadAllText(Path.Combine(appDir, "ui", "bridge-webview2.js")));
            core.WebMessageReceived += async (s, e) => await OnUiMessage(e);
            core.NavigationCompleted += (s, e) =>
            {
                if (startFiles.Count > 0)
                {
                    Post(new Dictionary<string, object> { { "type", "files" }, { "files", startFiles.ToArray() } });
                    startFiles.Clear();
                }
            };
        }

        private void Post(object message) => ui.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));

        private async Task OnUiMessage(CoreWebView2WebMessageReceivedEventArgs e)
        {
            var msg = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
            object id = msg["id"];
            string cmd = (string)msg["cmd"];
            msg.TryGetValue("arg", out object arg);
            object result = null;
            try
            {
                switch (cmd)
                {
                    case "pickFiles":
                        using (var d = new OpenFileDialog { Multiselect = true, Title = "Markdown-Dateien auswählen",
                            Filter = "Markdown (*.md;*.markdown;*.mdown;*.mkd)|*.md;*.markdown;*.mdown;*.mkd|Alle Dateien (*.*)|*.*" })
                            result = d.ShowDialog(this) == DialogResult.OK ? d.FileNames : new string[0];
                        break;
                    case "pickFolder":
                        using (var d = new FolderBrowserDialog { Description = "Zielordner wählen" })
                            result = d.ShowDialog(this) == DialogResult.OK ? d.SelectedPath : "";
                        break;
                    case "paths":
                        result = e.AdditionalObjects?.OfType<CoreWebView2File>().Select(f => f.Path).ToArray() ?? new string[0];
                        break;
                    case "convert":
                        var a = (Dictionary<string, object>)arg;
                        var options = (Dictionary<string, object>)a["options"];
                        var r = await ConvertAsync((string)a["file"], options);
                        if (r.ContainsKey("output") && Bool(options, "openAfter", true)) Open((string)r["output"]);
                        result = r;
                        break;
                    case "openFile":
                        Open((string)arg);
                        break;
                    case "showInFolder":
                        Process.Start("explorer.exe", "/select,\"" + (string)arg + "\"");
                        break;
                }
            }
            catch (Exception ex)
            {
                result = new Dictionary<string, object> { { "error", ex.Message }, { "warnings", new string[0] } };
            }
            Post(new Dictionary<string, object> { { "type", "reply" }, { "id", id }, { "result", result } });
        }

        private static void Open(string path)
        {
            try { Process.Start(new ProcessStartInfo(path) { UseShellExecute = true }); } catch { }
        }

        private static bool Bool(Dictionary<string, object> d, string key, bool def) =>
            d.TryGetValue(key, out object v) && v is bool b ? b : def;

        private static string Str(Dictionary<string, object> d, string key, string def) =>
            d.TryGetValue(key, out object v) && v is string s && s.Length > 0 ? s : def;

        // ---------- Conversion ----------

        private void ConfigureRenderer()
        {
            var core = renderer.CoreWebView2;
            core.Settings.AreDefaultScriptDialogsEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
        }

        private CoreWebView2WebErrorStatus lastNavError;

        private Task<bool> NavigateRendererAsync(string url)
        {
            var tcs = new TaskCompletionSource<bool>();
            EventHandler<CoreWebView2NavigationCompletedEventArgs> handler = null;
            handler = (s, e) =>
            {
                renderer.CoreWebView2.NavigationCompleted -= handler;
                lastNavError = e.WebErrorStatus;
                tcs.TrySetResult(e.IsSuccess);
            };
            renderer.CoreWebView2.NavigationCompleted += handler;
            renderer.CoreWebView2.Navigate(url);
            return tcs.Task;
        }

        private async Task<Dictionary<string, object>> ConvertAsync(string mdFile, Dictionary<string, object> options)
        {
            var warnings = new List<string>();
            string tmpHtml = null;
            try
            {
                // 1. Markdown -> HTML inside the converter page (fs host object attached only here).
                renderer.CoreWebView2.AddHostObjectToScript("fs", hostFs);
                if (!await NavigateRendererAsync(renderPageUrl)) throw new Exception("Konverter-Seite konnte nicht geladen werden (" + lastNavError + ", " + renderPageUrl + ").");

                var req = new Dictionary<string, object>
                {
                    { "mdFile", mdFile },
                    { "text", ReadText(mdFile) },
                    { "appRoot", appDir },
                    { "format", Str(options, "format", "A4") },
                    { "orientation", Str(options, "orientation", "portrait") },
                    { "headerFooter", Bool(options, "headerFooter", true) },
                };
                string raw = await renderer.CoreWebView2.ExecuteScriptAsync("md2pdfRender(" + json.Serialize(req) + ")");
                var res = json.Deserialize<Dictionary<string, object>>(json.Deserialize<string>(raw));
                renderer.CoreWebView2.RemoveHostObjectFromScript("fs");
                if (res.ContainsKey("error")) throw new Exception((string)res["error"]);
                if (res["warnings"] is System.Collections.ArrayList wl) warnings.AddRange(wl.Cast<string>());

                // 2. Load the document from a temp file so file:// images, styles and mermaid resolve.
                tmpHtml = Path.Combine(Path.GetTempPath(), "md2pdf-" + Guid.NewGuid().ToString("N") + ".html");
                File.WriteAllText(tmpHtml, (string)res["html"], new UTF8Encoding(false));
                await NavigateRendererAsync(new Uri(tmpHtml).AbsoluteUri);
                await WaitForRenderAsync();

                // 3. Print via DevTools so header/footer templates work like in the extension.
                string pdfJson = await renderer.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.printToPDF", json.Serialize(res["pdf"]));
                var pdf = json.Deserialize<Dictionary<string, object>>(pdfJson);
                byte[] bytes = Convert.FromBase64String((string)pdf["data"]);

                string outDir = Str(options, "outputDir", "");
                if (outDir.Length == 0 || !Directory.Exists(outDir)) outDir = Path.GetDirectoryName(mdFile);
                string output = Path.Combine(outDir, Path.GetFileNameWithoutExtension(mdFile) + ".pdf");
                File.WriteAllBytes(output, bytes);
                return new Dictionary<string, object> { { "file", mdFile }, { "output", output }, { "warnings", warnings } };
            }
            catch (Exception ex)
            {
                string msg = ex.Message;
                if (ex is IOException && msg.Contains("pdf")) msg += " (Ist die PDF noch in einem anderen Programm geöffnet?)";
                return new Dictionary<string, object> { { "file", mdFile }, { "error", msg }, { "warnings", warnings } };
            }
            finally
            {
                try { renderer.CoreWebView2.RemoveHostObjectFromScript("fs"); } catch { }
                if (tmpHtml != null) try { File.Delete(tmpHtml); } catch { }
            }
        }

        private static string ReadText(string path)
        {
            // Honors a BOM if present, defaults to UTF-8.
            using (var r = new StreamReader(path, new UTF8Encoding(false), true)) return r.ReadToEnd();
        }

        // Waits until mermaid diagrams are rendered and images are loaded (max. 20 s).
        private async Task WaitForRenderAsync()
        {
            const string check = @"(() => {
                const m = Array.from(document.querySelectorAll('.mermaid')).some(el => !el.querySelector('svg') && !el.getAttribute('data-processed'));
                const i = Array.from(document.images).some(img => !img.complete);
                return !m && !i && document.readyState === 'complete';
            })()";
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < 20000)
            {
                if (await renderer.CoreWebView2.ExecuteScriptAsync(check) == "true") break;
                await Task.Delay(100);
            }
            await Task.Delay(50);
        }
    }
}
