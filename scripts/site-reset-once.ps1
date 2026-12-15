# 一次性重置 8090 站点：清掉所有 launcher 超级进程与 node，只拉起一个实例。
# 存在原因：run-prod.bat 是自循环监督者，跑出两个副本会互相 taskkill 对方的 node，
# 表现为端口 pid 反复变化（RC=1 循环）。故必须先全清再起一个。
param([int]$WaitSeconds = 90)

$root = 'D:\Stelarith\Stelarith-website\stelarith'
$out  = Join-Path $root '_reset-result.txt'
$log  = @()
function W($m) { $script:log += ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }

function Get-ListenerPid {
  $c = Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue
  if ($c) { return @($c.OwningProcess) } else { return @() }
}

function Get-Ancestors([int]$p) {
  $res = @()
  $cur = $p
  for ($i = 0; $i -lt 6 -and $cur -gt 0; $i++) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$cur" -ErrorAction SilentlyContinue
    if (-not $proc) { break }
    $cur = [int]$proc.ParentProcessId
    if ($cur -le 0) { break }
    $res += $cur
  }
  return $res
}

# 1) 找出所有监督者：命令行含 run-prod.bat 的 cmd/pwsh，以及 8090 监听者的祖先链
$targets = New-Object System.Collections.Generic.HashSet[int]
foreach ($p in Get-CimInstance Win32_Process -Filter "Name='cmd.exe' OR Name='pwsh.exe' OR Name='powershell.exe'") {
  if ($p.CommandLine -and $p.CommandLine -match 'run-prod\.bat|site-reset-once') {
    if ($p.ProcessId -ne $PID) { [void]$targets.Add([int]$p.ProcessId) }
  }
}
foreach ($lp in Get-ListenerPid) {
  [void]$targets.Add([int]$lp)
  foreach ($a in Get-Ancestors $lp) { [void]$targets.Add([int]$a) }
}
# 绝不杀自己与自己的祖先
$self = Get-Ancestors $PID
foreach ($s in @($self + $PID)) { [void]$targets.Remove([int]$s) }

W ("待清理 PID: " + ($targets -join ','))
foreach ($t in $targets) {
  try { Stop-Process -Id $t -Force -ErrorAction Stop; W "已杀 $t" } catch { W "杀 $t 失败: $($_.Exception.Message)" }
}

# 2) 等端口释放（最多 20s）
$freed = $false
for ($i = 0; $i -lt 20; $i++) {
  if (-not (Get-ListenerPid)) { $freed = $true; break }
  Start-Sleep -Seconds 1
}
W "端口已释放: $freed"
if (-not $freed) { W "端口仍被占, 放弃"; $log -join "`r`n" | Set-Content -LiteralPath $out -Encoding UTF8; exit 1 }

# 3) 只拉起一个 launcher（隐藏窗口、独立进程）
$bat = Join-Path $root 'run-prod.bat'
Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "`"$bat`"" -WorkingDirectory $root -WindowStyle Hidden
W "已启动 launcher: $bat"

# 4) 等待端口 + HTTP 200 + docs 列表含新文档
$ok = $false
for ($i = 0; $i -lt $WaitSeconds; $i++) {
  Start-Sleep -Seconds 1
  try {
    $r = Invoke-WebRequest 'http://127.0.0.1:8090/docs' -TimeoutSec 8 -UseBasicParsing
    if ($r.StatusCode -eq 200 -and $r.Content -match '星集控总览' -and $r.Content -match '运维排障') { $ok = $true; break }
  } catch { }
}
$pidNow = (Get-ListenerPid) -join ','
W "docs 就绪: $ok ; 当前监听 pid=$pidNow"

# 5) 稳定性观察 20s（pid 不得变化）
$p1 = (Get-ListenerPid) -join ','
Start-Sleep -Seconds 20
$p2 = (Get-ListenerPid) -join ','
W "稳定性: 20s 前 pid=$p1 后 pid=$p2 ; 稳定=$($p1 -eq $p2 -and $p1 -ne '')"

$log -join "`r`n" | Set-Content -LiteralPath $out -Encoding UTF8