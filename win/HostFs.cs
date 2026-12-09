// Synchronous file access exposed to the renderer page as chrome.webview.hostObjects.fs.
// Only attached while the converter page (render.html) is loaded, never to a rendered document.
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace MarkdownZuPDF
{
    [ComVisible(true)]
    [ClassInterface(ClassInterfaceType.AutoDual)]
    public class HostFs
    {
        public string ReadText(string path) => File.ReadAllText(path, Encoding.UTF8);
        public bool Exists(string path) => File.Exists(path) || Directory.Exists(path);
        public bool IsDirectory(string path) => Directory.Exists(path);
    }
}
