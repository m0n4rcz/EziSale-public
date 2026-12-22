param(
    [Parameter(Mandatory = $true)]
    [string]$FilePath,
    [string]$Phone = $null,
    [switch]$LaunchZalo
)

$ErrorActionPreference = 'Stop'
$resolvedPath = (Resolve-Path -LiteralPath $FilePath).Path
Set-Clipboard -Path $resolvedPath

if ($LaunchZalo) {
    try {
        $cleanPhone = if ($Phone) { ($Phone -replace '[^\d+]', '') } else { '' }
        if ($cleanPhone -match '^\+84') {
            $cleanPhone = '0' + $cleanPhone.Substring(3)
        } elseif ($cleanPhone -match '^84' -and $cleanPhone.Length -ge 11) {
            $cleanPhone = '0' + $cleanPhone.Substring(2)
        }

        $zaloUri = if ($cleanPhone) { "zalo://conversation?phone=$cleanPhone" } else { "zalo://" }
        Start-Process $zaloUri -ErrorAction SilentlyContinue
    } catch {
        # Safe fallback: never let Zalo launch failure interrupt the clipboard copy
    }
}
