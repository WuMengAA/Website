# 给官网 8090 装开机自启任务，并把当前进程树换成"任务托管"的那一份。
# 背景（2026-12-15）：run-prod.bat 注释里写着由计划任务 StelarithServer 拉起，但这台机器上这个任务
# 从来不存在 —— 机器重启后站点不会自己回来。本脚本补上它，并把已经在跑（非任务托管）的进程换掉。
#
# 用法（必须提权）：
#   Start-Process pwsh -Verb RunAs -ArgumentList '-NoProfile','-File',<本文件>
# 结果写到 _site-task-result.txt。
param([int]$WaitSeconds = 90)

$root = 'D:\Stelarith\Stelarith-website\stelarith'
$out  = Join-Path $root '_site-task-result.txt'
$log  = @()
function W($m) { $script:log += ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }

$taskName = 'StelarithServer'
$bat = Join-Path $root 'run-prod.bat'
if (-not (Test-Path $bat)) { W "FATAL 找不到 $bat"; $log -join "`r`n" | Set-Content -LiteralPath $out -Encoding UTF8; exit 1 }

# 1) 注册（幂等：-Force 覆盖同名任务）
try {
  $action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$bat`"" -WorkingDirectory $root
  # 双触发器：开机 + 每 5 分钟（对齐 run-prod.bat 文件头的设计口径，重复触发靠它自己的端口守卫变成空操作）
  $tBoot = New-ScheduledTaskTrigger -AtStartup
  $tRep  = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
           -RepetitionInterval (New-TimeSpan -Minutes 5)
  $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
              -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
              -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable
  # 不要先 Unregister 再 Register：删除是异步的，紧接着的注册会被随后的删除吞掉（实测任务凭空消失）。
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($tBoot, $tRep) `
    -Principal $principal -Settings $settings -Force `
    -Description '星集控官网 8090 常驻（run-prod.bat 自带端口守卫与崩溃重启）' | Out-Null
  $ok = Get-ScheduledTask -TaskName $taskName -ErrorAction Stop
  W ("任务已注册: $($ok.TaskName) state=$($ok.State) triggers=$($ok.Triggers.Count)")
} catch {
  W "注册任务失败: $($_.Exception.Message)"
  $log -join "`r`n" | Set-Content -LiteralPath $out -Encoding UTF8
  exit 1
}

# 2) 清掉非任务托管的旧进程：8090 监听者 + 命令行含 run-prod.bat 的 cmd
function Get-ListenerPid {
  $c = Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue
  if ($c) { @($c.OwningProcess) } else { @() }
}
$targets = New-Object System.Collections.Generic.HashSet[int]
foreach ($p in Get-CimInstance Win32_Process -Filter "Name='cmd.exe'") {
  if ($p.CommandLine -and $p.CommandLine -match 'run-prod\.bat') { [void]$targets.Add([int]$p.ProcessId) }
}
foreach ($lp in Get-ListenerPid) { [void]$targets.Add([int]$lp) }
foreach ($t in $targets) {
  try { Stop-Process -Id $t -Force -ErrorAction Stop; W "已杀 $t" } catch { W "杀 $t 失败: $($_.Exception.Message)" }
}
for ($i = 0; $i -lt 20; $i++) { if (-not (Get-ListenerPid)) { break }; Start-Sleep -Seconds 1 }
W ("端口已释放: " + (-not (Get-ListenerPid)))

# 3) 用任务拉起，让运行中的实例从一开始就归任务管
try { Start-ScheduledTask -TaskName $taskName; W "已 Start-ScheduledTask" } catch { W "启动任务失败: $($_.Exception.Message)" }

# 4) 等 HTTP + 列表就绪
$ready = $false
for ($i = 0; $i -lt $WaitSeconds; $i++) {
  Start-Sleep -Seconds 1
  try {
    $r = Invoke-WebRequest 'http://127.0.0.1:8090/docs' -TimeoutSec 8 -UseBasicParsing
    if ($r.StatusCode -eq 200 -and $r.Content -match '星集控总览' -and $r.Content -match '运维排障') { $ready = $true; break }
  } catch { }
}
$p1 = (Get-ListenerPid) -join ','
W "docs 就绪: $ready ; 监听 pid=$p1"
Start-Sleep -Seconds 20
$p2 = (Get-ListenerPid) -join ','
W "稳定性: 20s 前 pid=$p1 后 pid=$p2 ; 稳定=$($p1 -eq $p2 -and $p1 -ne '')"

$t = Get-ScheduledTask -TaskName $taskName
$info = Get-ScheduledTaskInfo -TaskName $taskName
W "任务终态: state=$($t.State) lastRun=$($info.LastRunTime) lastResult=$($info.LastTaskResult)"

$log -join "`r`n" | Set-Content -LiteralPath $out -Encoding UTF8