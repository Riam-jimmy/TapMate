$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Source = Join-Path $Root "native\InputHook.cs"
$Target = Join-Path $Root "native\input-hook.exe"

$CscCandidates = @(
    "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
    "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)

$Csc = $CscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Csc) {
    throw "未找到 .NET Framework csc.exe 编译器。"
}

Write-Host "使用编译器: $Csc"
& $Csc /nologo /optimize+ /target:exe /out:$Target $Source
if ($LASTEXITCODE -ne 0) {
    throw "编译 InputHook.cs 失败，退出码: $LASTEXITCODE"
}

Write-Host "编译完成: $Target"

# 冒烟测试：启动后立即关闭 stdin，验证能够干净卸载钩子并退出（退出码 0）
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $Target
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true

$proc = [System.Diagnostics.Process]::Start($psi)
Start-Sleep -Milliseconds 150
$proc.StandardInput.Close()
if (-not $proc.WaitForExit(3000)) {
    $proc.Kill()
    throw "input-hook.exe 在 stdin 关闭后未按预期自动退出！"
}

if ($proc.ExitCode -ne 0) {
    $err = $proc.StandardError.ReadToEnd()
    throw "input-hook.exe 冒烟退出码异常: $($proc.ExitCode) $err"
}

Write-Host "冒烟测试通过 (ExitCode=0)"
