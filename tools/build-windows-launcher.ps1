param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path,
  [string]$OutputExe = (Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..')).Path 'BANHANG.exe')
)

$ErrorActionPreference = 'Stop'

$ProjectRoot = (Resolve-Path $ProjectRoot).Path
$sourcePath = Join-Path $ProjectRoot 'dist-launcher\BanHangLauncher.cs'
$sourceDir = Split-Path -Parent $sourcePath
New-Item -ItemType Directory -Path $sourceDir -Force | Out-Null

$escapedProjectRoot = $ProjectRoot.Replace('\', '\\').Replace('"', '\"')
$source = @"
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

public static class BanHangLauncher
{
    private const string AppDir = "$escapedProjectRoot";
    private const string AppPort = "3101";
    private static readonly string AppUrl = "http://127.0.0.1:" + AppPort;
    private static readonly string HealthUrl = AppUrl + "/api/health";

    [STAThread]
    public static void Main()
    {
        try
        {
            if (!Directory.Exists(AppDir))
            {
                MessageBox.Show("Kh\u00f4ng t\u00ecm th\u1ea5y th\u01b0 m\u1ee5c app: " + AppDir, "BANHANG", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            var indexPath = Path.Combine(AppDir, "dist", "index.html");
            if (!File.Exists(indexPath))
            {
                RunHidden("cmd.exe", "/c cd /d \"" + AppDir + "\" && npm.cmd run build >> \".pos-build.out.log\" 2>> \".pos-build.err.log\"", true);
            }

            if (!File.Exists(indexPath))
            {
                MessageBox.Show("Kh\u00f4ng build \u0111\u01b0\u1ee3c giao di\u1ec7n. Xem file .pos-build.err.log trong th\u01b0 m\u1ee5c app.", "BANHANG", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            if (!IsHealthy())
            {
                RunHidden(
                    "cmd.exe",
                    "/c cd /d \"" + AppDir + "\" && set POS_API_PORT=" + AppPort + "&& node \".\\src\\server\\index.js\" >> \".pos-server-3101.out.log\" 2>> \".pos-server-3101.err.log\"",
                    false
                );
            }

            if (WaitForHealth() && WaitForUi())
            {
                Process.Start(new ProcessStartInfo(AppUrl) { UseShellExecute = true });
                return;
            }

            MessageBox.Show("Kh\u00f4ng m\u1edf \u0111\u01b0\u1ee3c app b\u00e1n h\u00e0ng. H\u00e3y ki\u1ec3m tra Node.js, th\u01b0 m\u1ee5c dist v\u00e0 file .pos-server-3101.err.log trong th\u01b0 m\u1ee5c app.", "BANHANG", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "BANHANG", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static void RunHidden(string fileName, string arguments, bool wait)
    {
        var process = Process.Start(new ProcessStartInfo
        {
            FileName = fileName,
            Arguments = arguments,
            WorkingDirectory = AppDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden
        });

        if (wait && process != null)
        {
            process.WaitForExit();
        }
    }

    private static bool WaitForHealth()
    {
        for (var attempt = 0; attempt < 40; attempt++)
        {
            if (IsHealthy())
            {
                return true;
            }

            Thread.Sleep(500);
        }

        return false;
    }

    private static bool WaitForUi()
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            if (IsUiReady())
            {
                return true;
            }

            Thread.Sleep(500);
        }

        return false;
    }

    private static bool IsHealthy()
    {
        try
        {
            var request = (HttpWebRequest)WebRequest.Create(HealthUrl);
            request.Timeout = 1000;
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                return response.StatusCode == HttpStatusCode.OK;
            }
        }
        catch
        {
            return false;
        }
    }

    private static bool IsUiReady()
    {
        try
        {
            var request = (HttpWebRequest)WebRequest.Create(AppUrl);
            request.Timeout = 1000;
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                var contentType = response.ContentType ?? "";
                return response.StatusCode == HttpStatusCode.OK && contentType.IndexOf("text/html", StringComparison.OrdinalIgnoreCase) >= 0;
            }
        }
        catch
        {
            return false;
        }
    }
}
"@

Set-Content -LiteralPath $sourcePath -Value $source -Encoding UTF8

if (Test-Path -LiteralPath $OutputExe) {
  Remove-Item -LiteralPath $OutputExe -Force
}

Add-Type `
  -TypeDefinition $source `
  -ReferencedAssemblies @('System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Net.dll') `
  -OutputAssembly $OutputExe `
  -OutputType WindowsApplication

if (-not (Test-Path -LiteralPath $OutputExe)) {
  throw "Khong tao duoc launcher: $OutputExe"
}

Write-Output $OutputExe
