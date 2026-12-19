param(
  [ValidateSet('get', 'set', 'center', 'fill', 'maximize', 'restore', 'watch')]
  [string]$Action = 'get',
  [string]$Json = '{}',
  [int]$RootPid = 0,
  [int]$PollMs = 500
)

$ErrorActionPreference = 'Stop'

Add-Type -Namespace Win32 -Name WbAgent -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)]
public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
[StructLayout(LayoutKind.Sequential)]
public struct MONITORINFO { public int Size; public RECT Monitor; public RECT Work; public uint Flags; }
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
[DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);
[DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
[DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attribute, out RECT value, int size);
[DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, System.Text.StringBuilder text, int count);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
'@

$SWP_NOZORDER = 0x0004
$SWP_NOACTIVATE = 0x0010
$SM_XVIRTUALSCREEN = 76
$SM_YVIRTUALSCREEN = 77
$SM_CXVIRTUALSCREEN = 78
$SM_CYVIRTUALSCREEN = 79
$MONITOR_DEFAULTTONEAREST = 2
$DWMWA_EXTENDED_FRAME_BOUNDS = 9
$MIN_WIDTH = 520
$MIN_HEIGHT = 600
if ($RootPid -le 0) { $RootPid = $PID }

function Write-Line($payload) {
  [Console]::Out.WriteLine(($payload | ConvertTo-Json -Compress -Depth 8))
  [Console]::Out.Flush()
}

function Get-ParentPid([int]$ProcessId) {
  try {
    $instance = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop
    if ($null -eq $instance) { return 0 }
    return [int]$instance.ParentProcessId
  } catch { return 0 }
}

function Get-AncestorIds([int]$StartId) {
  $ids = New-Object System.Collections.Generic.List[int]
  $current = $StartId
  for ($i = 0; $i -lt 10; $i++) {
    $parent = Get-ParentPid $current
    if ($parent -le 0) { break }
    $ids.Add($parent) | Out-Null
    $current = $parent
  }
  return $ids
}

function Get-WindowRects {
  # Hidden windows are enumerated too: the Desktop shell creates its main
  # BrowserWindow with show=false and only reveals it after the page loads, and
  # geometry can already be applied to that hidden window. Visibility is kept in
  # the result so the caller can still prefer a window the user can see.
  $windows = New-Object System.Collections.Generic.List[object]
  $callback = [Win32.WbAgent+EnumProc]{
    param([IntPtr]$hWnd, [IntPtr]$lParam)
    $rect = New-Object Win32.WbAgent+RECT
    if (-not [Win32.WbAgent]::GetWindowRect($hWnd, [ref]$rect)) { return $true }
    $width = $rect.Right - $rect.Left
    $height = $rect.Bottom - $rect.Top
    if ($width -lt 200 -or $height -lt 200) { return $true }
    [uint32]$owner = 0
    [void][Win32.WbAgent]::GetWindowThreadProcessId($hWnd, [ref]$owner)
    $classBuffer = New-Object System.Text.StringBuilder 256
    [void][Win32.WbAgent]::GetClassName($hWnd, $classBuffer, 256)
    $titleBuffer = New-Object System.Text.StringBuilder 512
    [void][Win32.WbAgent]::GetWindowText($hWnd, $titleBuffer, 512)
    $windows.Add([pscustomobject]@{
      Hwnd = $hWnd.ToInt64(); Pid = [int]$owner; X = $rect.Left; Y = $rect.Top; Width = $width; Height = $height
      Area = $width * $height; Visible = [bool][Win32.WbAgent]::IsWindowVisible($hWnd)
      Class = $classBuffer.ToString(); Title = $titleBuffer.ToString()
    }) | Out-Null
    return $true
  }
  [void][Win32.WbAgent]::EnumWindows($callback, [IntPtr]::Zero)
  return $windows
}

# The shell owns several top-level windows from the same process: the real
# BrowserWindow is a Chromium "Chrome_WidgetWin_1" with a document title, while
# helper surfaces (platform account view, offscreen hosts) are
# "Chrome_WidgetWin_0" and often untitled. Ranking by those traits keeps the
# plugin from resizing a helper window that happens to be larger or visible.
function Sort-Candidates($pool) {
  return @($pool | Sort-Object `
    @{ Expression = { $_.Class -eq 'Chrome_WidgetWin_1' }; Descending = $true },
    @{ Expression = { -not [string]::IsNullOrWhiteSpace($_.Title) }; Descending = $true },
    @{ Expression = { $_.Visible }; Descending = $true },
    @{ Expression = { $_.Area }; Descending = $true })
}

function Select-BestWindow($pool) {
  if ($null -eq $pool -or $pool.Count -eq 0) { return $null }
  return (Sort-Candidates $pool)[0]
}

function Select-VisibleWindow($pool) {
  if ($null -eq $pool -or $pool.Count -eq 0) { return $null }
  $visible = @($pool | Where-Object { $_.Visible })
  if ($visible.Count -eq 0) { return $null }
  return (Sort-Candidates $visible)[0]
}

function Get-ProcessStart([int]$ProcessId) {
  try {
    $process = Get-Process -Id $ProcessId -ErrorAction Stop
    return $process.StartTime.ToString('o')
  } catch { return $null }
}

function Resolve-TargetWindow {
  $ancestors = @($RootPid) + @(Get-AncestorIds $RootPid)
  $candidates = Get-WindowRects
  if ($candidates.Count -eq 0) { return $null }
  # Walk nearest process first: the Host passes its own pid, its parent is the
  # desktop shell's main process which owns the BrowserWindow. Ranking inside a
  # single process's windows prefers the real BrowserWindow (Chrome_WidgetWin_1,
  # titled) over helper surfaces and over hidden placeholders, which is also
  # what makes a hidden-but-real window findable before the shell shows it.
  foreach ($ancestor in $ancestors) {
    $match = Select-BestWindow @($candidates | Where-Object { $_.Pid -eq $ancestor })
    if ($null -ne $match) { return $match }
  }
  $names = @()
  foreach ($ancestor in $ancestors) {
    try { $names += (Get-Process -Id $ancestor -ErrorAction Stop).ProcessName } catch { }
  }
  if ($names.Count -eq 0) { $names = @('DeepSeek Harness') }
  foreach ($name in ($names | Select-Object -Unique)) {
    # Oldest process first: short-lived helpers ("DeepSeek Harness.exe" also
    # backs the local subprocess runner) must not win over the app itself, and
    # their windows are hidden anyway.
    $processes = @(Get-Process -Name $name -ErrorAction SilentlyContinue | Sort-Object StartTime)
    foreach ($process in $processes) {
      $match = Select-VisibleWindow @($candidates | Where-Object { $_.Pid -eq $process.Id })
      if ($null -ne $match) { return $match }
    }
  }
  return $null
}

function Get-VisibleRect([IntPtr]$hWnd) {
  $rect = New-Object Win32.WbAgent+RECT
  $size = [System.Runtime.InteropServices.Marshal]::SizeOf($rect)
  $hr = [Win32.WbAgent]::DwmGetWindowAttribute($hWnd, $DWMWA_EXTENDED_FRAME_BOUNDS, [ref]$rect, $size)
  if ($hr -ne 0) { return $null }
  if (($rect.Right - $rect.Left) -lt 1) { return $null }
  return $rect
}

function Get-Bounds([IntPtr]$hWnd) {
  $outer = New-Object Win32.WbAgent+RECT
  [void][Win32.WbAgent]::GetWindowRect($hWnd, [ref]$outer)
  $visible = Get-VisibleRect $hWnd
  if ($null -eq $visible) { $visible = $outer }
  return [pscustomobject]@{
    X = $visible.Left
    Y = $visible.Top
    Width = $visible.Right - $visible.Left
    Height = $visible.Bottom - $visible.Top
    FrameLeft = $visible.Left - $outer.Left
    FrameTop = $visible.Top - $outer.Top
    FrameWidth = ($outer.Right - $outer.Left) - ($visible.Right - $visible.Left)
    FrameHeight = ($outer.Bottom - $outer.Top) - ($visible.Bottom - $visible.Top)
    Maximized = [Win32.WbAgent]::IsZoomed($hWnd)
    Minimized = [Win32.WbAgent]::IsIconic($hWnd)
  }
}

function Get-WorkArea([IntPtr]$hWnd) {
  $monitor = [Win32.WbAgent]::MonitorFromWindow($hWnd, $MONITOR_DEFAULTTONEAREST)
  $info = New-Object Win32.WbAgent+MONITORINFO
  $info.Size = [System.Runtime.InteropServices.Marshal]::SizeOf($info)
  if ([Win32.WbAgent]::GetMonitorInfo($monitor, [ref]$info)) {
    return [pscustomobject]@{
      X = $info.Work.Left; Y = $info.Work.Top
      Width = $info.Work.Right - $info.Work.Left; Height = $info.Work.Bottom - $info.Work.Top
    }
  }
  $x = [Win32.WbAgent]::GetSystemMetrics($SM_XVIRTUALSCREEN)
  $y = [Win32.WbAgent]::GetSystemMetrics($SM_YVIRTUALSCREEN)
  $w = [Win32.WbAgent]::GetSystemMetrics($SM_CXVIRTUALSCREEN)
  $h = [Win32.WbAgent]::GetSystemMetrics($SM_CYVIRTUALSCREEN)
  return [pscustomobject]@{ X = $x; Y = $y; Width = $w; Height = $h }
}

function Limit-Bounds([int]$x, [int]$y, [int]$width, [int]$height, [IntPtr]$hWnd) {
  $area = Get-WorkArea $hWnd
  if ($width -lt $MIN_WIDTH) { $width = $MIN_WIDTH }
  if ($height -lt $MIN_HEIGHT) { $height = $MIN_HEIGHT }
  if ($width -gt $area.Width) { $width = $area.Width }
  if ($height -gt $area.Height) { $height = $area.Height }
  $minX = $area.X - [int]($width / 2)
  $maxX = $area.X + $area.Width - [int]($width / 2)
  $minY = $area.Y
  $maxY = $area.Y + $area.Height - 40
  if ($x -lt $minX) { $x = $minX }
  if ($x -gt $maxX) { $x = $maxX }
  if ($y -lt $minY) { $y = $minY }
  if ($y -gt $maxY) { $y = $maxY }
  return [pscustomobject]@{ X = $x; Y = $y; Width = $width; Height = $height }
}

function Set-Bounds([IntPtr]$hWnd, [int]$x, [int]$y, [int]$width, [int]$height) {
  $current = Get-Bounds $hWnd
  $next = Limit-Bounds $x $y $width $height $hWnd
  $outerX = $next.X - $current.FrameLeft
  $outerY = $next.Y - $current.FrameTop
  $outerWidth = $next.Width + $current.FrameWidth
  $outerHeight = $next.Height + $current.FrameHeight
  if ([Win32.WbAgent]::IsIconic($hWnd)) {
    [void][Win32.WbAgent]::ShowWindow($hWnd, 9)
    Start-Sleep -Milliseconds 80
  }
  if ([Win32.WbAgent]::IsZoomed($hWnd)) {
    [void][Win32.WbAgent]::ShowWindow($hWnd, 9)
    Start-Sleep -Milliseconds 120
  }
  $flags = $SWP_NOZORDER -bor $SWP_NOACTIVATE
  if (-not [Win32.WbAgent]::SetWindowPos($hWnd, [IntPtr]::Zero, $outerX, $outerY, $outerWidth, $outerHeight, $flags)) {
    throw 'SetWindowPos failed'
  }
  Start-Sleep -Milliseconds 60
}

function Get-Snapshot([IntPtr]$hWnd) {
  $bounds = Get-Bounds $hWnd
  return [ordered]@{
    bounds = [ordered]@{ x = $bounds.X; y = $bounds.Y; width = $bounds.Width; height = $bounds.Height }
    workArea = (Get-WorkArea $hWnd)
    maximized = [bool]$bounds.Maximized
    minimized = [bool]$bounds.Minimized
  }
}

function Invoke-Action([string]$name) {
  $target = Resolve-TargetWindow
  if ($null -eq $target) { return [ordered]@{ ok = $false; error = 'window-not-found' } }
  $hWnd = [IntPtr]$target.Hwnd
  $payload = $Json | ConvertFrom-Json
  $result = [ordered]@{
    ok = $true
    hwnd = $target.Hwnd
    pid = $target.Pid
    visible = [bool]$target.Visible
    hiddenMatched = (-not [bool]$target.Visible)
    startedAt = (Get-ProcessStart $target.Pid)
  }
  switch ($name) {
    'get' { }
    'set' {
      Set-Bounds $hWnd ([int]$payload.x) ([int]$payload.y) ([int]$payload.width) ([int]$payload.height)
      if ($payload.maximized -eq $true) {
        [void][Win32.WbAgent]::ShowWindow($hWnd, 3)
        Start-Sleep -Milliseconds 120
      }
    }
    'center' {
      $area = Get-WorkArea $hWnd
      $w = [int]$payload.width; $h = [int]$payload.height
      if ($w -le 0) { $w = 1280 }
      if ($h -le 0) { $h = 820 }
      $x = $area.X + [int](($area.Width - $w) / 2)
      $y = $area.Y + [int](($area.Height - $h) / 2)
      Set-Bounds $hWnd $x $y $w $h
    }
    'fill' {
      $area = Get-WorkArea $hWnd
      Set-Bounds $hWnd $area.X $area.Y $area.Width $area.Height
    }
    'maximize' {
      [void][Win32.WbAgent]::ShowWindow($hWnd, 3)
      Start-Sleep -Milliseconds 120
    }
    'restore' {
      if ([Win32.WbAgent]::IsZoomed($hWnd)) {
        [void][Win32.WbAgent]::ShowWindow($hWnd, 9)
        Start-Sleep -Milliseconds 150
      }
    }
  }
  $result.snapshot = Get-Snapshot $hWnd
  return $result
}

function Start-Watch {
  $hWnd = [IntPtr]::Zero
  $currentClass = ''
  $currentVisible = $false
  $lastKey = ''
  $announced = $false
  while ($true) {
    $target = Resolve-TargetWindow
    if ($null -eq $target) {
      if (-not $announced) {
        Write-Line @{ event = 'waiting'; message = 'desktop window not found yet' }
        $announced = $true
      }
      Start-Sleep -Milliseconds $PollMs
      continue
    }
    $targetHwnd = [IntPtr]$target.Hwnd
    $announced = $false
    # Follow a better candidate: a hidden placeholder is replaced once the shell
    # reveals the real window, and a helper surface is abandoned as soon as the
    # actual BrowserWindow appears.
    $better = $targetHwnd -ne $hWnd -and (
      ($target.Class -eq 'Chrome_WidgetWin_1' -and $currentClass -ne 'Chrome_WidgetWin_1') -or
      ([bool]$target.Visible -and ($hWnd -eq [IntPtr]::Zero -or -not [Win32.WbAgent]::IsWindowVisible($hWnd)))
    )
    # The shell reveals the window late; a visibility flip is what the restore
    # path waits for, so it is reported even when the window itself is unchanged.
    $visibilityFlipped = $targetHwnd -eq $hWnd -and [bool]$target.Visible -ne $currentVisible
    if ($better -or $visibilityFlipped) {
      $hWnd = $targetHwnd
      $currentClass = $target.Class
      $currentVisible = [bool]$target.Visible
      $snapshot = Get-Snapshot $hWnd
      $lastKey = ($snapshot | ConvertTo-Json -Compress -Depth 6)
      Write-Line @{ event = 'ready'; hwnd = $target.Hwnd; pid = $target.Pid; visible = [bool]$target.Visible; startedAt = (Get-ProcessStart $target.Pid); snapshot = $snapshot }
      Start-Sleep -Milliseconds $PollMs
      continue
    }
    if ([Win32.WbAgent]::IsWindow($hWnd) -and -not [Win32.WbAgent]::IsIconic($hWnd)) {
      $snapshot = Get-Snapshot $hWnd
      $key = ($snapshot | ConvertTo-Json -Compress -Depth 6)
      if ($key -ne $lastKey) {
        $lastKey = $key
        Write-Line @{ event = 'change'; snapshot = $snapshot }
      }
    }
    Start-Sleep -Milliseconds $PollMs
  }
}

try {
  if ($Action -eq 'watch') {
    Start-Watch
  } else {
    (Invoke-Action $Action) | ConvertTo-Json -Compress -Depth 8
  }
} catch {
  if ($Action -eq 'watch') { Write-Line @{ event = 'fatal'; error = $_.Exception.Message } }
  else { [ordered]@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress }
  exit 1
}
