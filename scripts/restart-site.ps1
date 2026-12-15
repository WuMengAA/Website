# 星集控官网（8090）重启脚本 —— 需要管理员 PowerShell / 管理员会话执行
#
# 为什么单独写这个：8090 那个 node 进程属主是 SYSTEM（不是当前登录用户），
# 普通会话 Stop-Process / taskkill 都会报 Access denied（2026-12-15 实测）。
# 本脚本做三件事：杀占用 8090 的进程 → 用 run-prod.bat 重新拉起（它自带循环自愈）
# → 等到 HTTP 200 再退出，把结果打出来。
#
# 用法：
#   pwsh -NoProfile -File scripts\restart-site.ps1
#   pwsh -NoProfile -File scripts\restart-site.ps1 -Rebuild   # 改过 src 时先重建
#
param(
    [switch]$Rebuild,
    [int]$WaitSeconds = 60
)
$ErrorActionPreference = 'Stop'
$site = Split-Path -Parent $PSScriptRoot
Set-Location $site

function Stop-PortOwner([int]$port) {
    $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $conn) { Write-Output "[restart] $port 没有监听进程"; return }
    $pid8090 = $conn.OwningProcess
    Write-Output "[restart] 结束 pid=$pid8090（端口 $port）"
    try {
        Stop-Process -Id $pid8090 -Force -ErrorAction Stop
    } catch {
        # 属主是 SYSTEM 时只能走 taskkill；仍失败说明整个会话都没管理员权限
        & "$env:SystemRoot\System32\taskkill.exe" /F /PID $pid8090 | Out-Null
    }
    Start-Sleep -Seconds 2
}

Stop-PortOwner 8090

if ($Rebuild) {
    Write-Output "[restart] 重建站点（vite build，约 1-3 分钟）"
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "构建失败，未重启（旧进程已停，请修好再跑本脚本）" }
}

if (-not (Test-Path (Join-Path $site "run-prod.bat"))) { throw "找不到 run-prod.bat" }

# 用 Start-Process 脱离当前会话：否则关掉这个窗口站点就跟着死
Write-Output "[restart] 启动 run-prod.bat"
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "`"$site\run-prod.bat`"" -WorkingDirectory $site -WindowStyle Hidden

$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    try {
        $r = Invoke-WebRequest "http://127.0.0.1:8090/" -TimeoutSec 4 -MaximumRedirection 3
        if ($r.StatusCode -ge 200) {
            Write-Output "[restart] OK：HTTP $($r.StatusCode)（$(Get-Date -Format HH:mm:ss)）"
            $docs = Invoke-WebRequest "http://127.0.0.1:8090/docs" -TimeoutSec 8
            $n = ([regex]::Matches($docs.Content, "星集控总览")).Count
            Write-Output "[restart] /docs 列表命中「星集控总览」$n 次（>0 表示文档已列出）"
            exit 0
        }
    } catch { }
}
Write-Output "[restart] 超时未就绪，看 stelarith-launcher.log / stelarith.out.log"
exit 1