# tools/focus-ezisale-window.ps1
# Focuses the running EziSale app window on Windows

param([string]$Port = '3002')
$ErrorActionPreference = 'SilentlyContinue'

$csharpCode = @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class EziWindowActivator {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern IntPtr OpenWindowStation(string lpszWinSta, bool fInherit, uint dwDesiredAccess);

    [DllImport("user32.dll")]
    public static extern bool SetProcessWindowStation(IntPtr hWinSta);

    [DllImport("user32.dll")]
    public static extern IntPtr OpenDesktop(string lpszDesktop, uint dwFlags, bool fInherit, uint dwDesiredAccess);

    [DllImport("user32.dll")]
    public static extern bool SetThreadDesktop(IntPtr hDesktop);

    [DllImport("user32.dll")]
    public static extern bool EnumDesktopWindows(IntPtr hDesktop, EnumWindowsProc lpfn, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder str, int max);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

    [DllImport("user32.dll")]
    public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, int dwExtraInfo);

    [DllImport("kernel32.dll")]
    public static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("user32.dll")]
    public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    public struct RECT { public int Left, Top, Right, Bottom; }

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

    public class WindowMatch {
        public long Hwnd;
        public uint Pid;
        public string Title;
    }

    public static List<WindowMatch> FindCandidateWindows() {
        var map = new Dictionary<long, WindowMatch>();

        EnumWindowsProc proc = (hWnd, lParam) => {
            if (IsWindowVisible(hWnd) || IsIconic(hWnd)) {
                RECT rect;
                if (GetWindowRect(hWnd, out rect)) {
                    int w = rect.Right - rect.Left;
                    int h = rect.Bottom - rect.Top;
                    if (w < 300 || h < 200) return true;
                }
                StringBuilder sb = new StringBuilder(512);
                int len = GetWindowText(hWnd, sb, 512);
                if (len > 0) {
                    uint pid;
                    GetWindowThreadProcessId(hWnd, out pid);
                    long key = hWnd.ToInt64();
                    if (!map.ContainsKey(key)) {
                        map[key] = new WindowMatch { Hwnd = key, Pid = pid, Title = sb.ToString() };
                    }
                }
            }
            return true;
        };

        EnumWindows(proc, IntPtr.Zero);

        // Also search WinSta0\Default desktop to find interactive user desktop windows
        IntPtr hWinsta = OpenWindowStation("WinSta0", false, 0x00020000 | 0x037F);
        if (hWinsta != IntPtr.Zero) {
            SetProcessWindowStation(hWinsta);
            IntPtr hDesk = OpenDesktop("Default", 0, false, 0x01FF);
            if (hDesk != IntPtr.Zero) {
                EnumDesktopWindows(hDesk, proc, IntPtr.Zero);
            }
        }

        return new List<WindowMatch>(map.Values);
    }

    public static bool ActivateWindow(long handle) {
        IntPtr hWnd = new IntPtr(handle);
        if (hWnd == IntPtr.Zero) return false;

        uint targetPid;
        uint targetThread = GetWindowThreadProcessId(hWnd, out targetPid);
        uint curThread = GetCurrentThreadId();

        // Attach input threads to ensure Windows allows foreground change
        bool attached = false;
        if (curThread != targetThread && targetThread != 0) {
            attached = AttachThreadInput(curThread, targetThread, true);
        }

        // SW_RESTORE (9) if minimized, else SW_SHOW (5)
        if (IsIconic(hWnd)) {
            ShowWindowAsync(hWnd, 9);
        } else {
            ShowWindowAsync(hWnd, 5);
        }

        // Simulate Alt key press to unlock foreground permission
        keybd_event(0x12, 0, 0, 0);
        keybd_event(0x12, 0, 2, 0);

        BringWindowToTop(hWnd);
        SwitchToThisWindow(hWnd, true);
        bool focused = SetForegroundWindow(hWnd);

        if (attached) {
            AttachThreadInput(curThread, targetThread, false);
        }

        return focused || (GetForegroundWindow() == hWnd);
    }
}
'@

try {
    Add-Type -TypeDefinition $csharpCode
} catch {
    # Type might already be loaded
}

$targetWindow = $null
$highestScore = -1
$knownBrowsers = @('brave', 'chrome', 'msedge', 'vivaldi', 'opera')

for ($attempt = 0; $attempt -lt 3; $attempt++) {
    $candidates = [EziWindowActivator]::FindCandidateWindows()

    foreach ($win in $candidates) {
        $title = $win.Title
        if ([string]::IsNullOrWhiteSpace($title)) { continue }

        # Title must start with or contain EziSale identifier
        $titleMatch = ($title -match "POS System" -or $title -match "Bán hàng" -or $title -match "B.n h.ng" -or $title -match "EziSale")
        if (-not $titleMatch) { continue }

        # Verify process is a Chromium browser
        $proc = Get-Process -Id $win.Pid -ErrorAction SilentlyContinue
        if (-not $proc) { continue }
        $procName = $proc.ProcessName.ToLower()
        if (-not ($knownBrowsers -contains $procName)) { continue }

        # Score candidate
        $score = 30

        # Standalone app mode window without browser suffix
        if ($title -match "POS System$" -or $title -match "^EziSale$") {
            $score += 20
        }

        try {
            $cim = Get-CimInstance Win32_Process -Filter "ProcessId = $($win.Pid)" -ErrorAction SilentlyContinue
            if ($cim -and $cim.CommandLine) {
                if ($cim.CommandLine -match $Port) {
                    $score += 50
                }
                if ($cim.CommandLine -match "--app=") {
                    $score += 30
                }
            }
        } catch {}

        if ($score -gt $highestScore) {
            $highestScore = $score
            $targetWindow = $win
        }
    }

    if ($targetWindow) { break }
    Start-Sleep -Milliseconds 250
}

if ($targetWindow) {
    $activated = [EziWindowActivator]::ActivateWindow($targetWindow.Hwnd)
    [PSCustomObject]@{
        success   = ($activated -eq $true)
        hWnd      = $targetWindow.Hwnd
        pid       = $targetWindow.Pid
        title     = $targetWindow.Title
        activated = $activated
    } | ConvertTo-Json -Compress
} else {
    [PSCustomObject]@{
        success = $false
        reason  = "WINDOW_NOT_FOUND"
    } | ConvertTo-Json -Compress
}
