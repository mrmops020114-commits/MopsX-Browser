$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$MainCpp = Join-Path $Root "src\main.cpp"
$BuildDir = Join-Path $Root "build"
$InstDir = Join-Path $Root "installer"

Write-Host "=== MopsX Live Update Publisher ===" -ForegroundColor Cyan

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw "GitHub CLI (gh.exe) not found."
}

$authOk = $true
try { gh auth status 2>&1 | Out-Null; if ($LASTEXITCODE -ne 0) { $authOk = $false } } catch { $authOk = $false }
if (-not $authOk) {
    Write-Host "GitHub ne avtorizovan. Otkryvayu vhod v GitHub (gh auth login --web)..." -ForegroundColor Yellow
    gh auth login --web -h github.com -p https
    if ($LASTEXITCODE -ne 0) { throw "GitHub login cancelled or failed." }
}

$ghUser = (gh api user --jq ".login").Trim()
if (-not $ghUser) { throw "Failed to get GitHub username." }
$RepoName = "mopsx-updates"
$FullRepo = "$ghUser/$RepoName"

$repoExists = $true
try { gh repo view $FullRepo 2>&1 | Out-Null; if ($LASTEXITCODE -ne 0) { $repoExists = $false } } catch { $repoExists = $false }
if (-not $repoExists) {
    Write-Host "Sozdayu publichnyy repozitoriy $FullRepo..." -ForegroundColor Yellow
    gh repo create $FullRepo --public --add-readme --description "MopsX Browser auto-updates"
    if ($LASTEXITCODE -ne 0) { throw "Failed to create repository $FullRepo" }
}

$FeedUrl = "https://raw.githubusercontent.com/$FullRepo/main/update.json"

$cppText = [System.IO.File]::ReadAllText($MainCpp, [System.Text.Encoding]::UTF8)
$curVer = "1.2.0"
if ($cppText -match 'kAppVersion\s*=\s*"([^"]+)"') { $curVer = $Matches[1] }
$parts = $curVer.Split('.')
$nextVer = if ($parts.Count -eq 3 -and ($parts[2] -as [int]) -ge 0) {
    "$($parts[0]).$($parts[1]).$([int]$parts[2] + 1)"
} else { "1.2.1" }

$verIn = Read-Host "Novaya versiya (Enter dlya $nextVer)"
if (-not [string]::IsNullOrWhiteSpace($verIn)) { $nextVer = $verIn.Trim() }
$notesIn = Read-Host "Chto novogo (Enter = standartnoe opisanie)"
if ([string]::IsNullOrWhiteSpace($notesIn)) {
    $notesIn = "Obnovlenie MopsX Browser $nextVer"
}

$cppText = [System.Text.RegularExpressions.Regex]::Replace($cppText, 'kAppVersion\s*=\s*"[^"]+"', "kAppVersion = `"$nextVer`"")
$cppText = [System.Text.RegularExpressions.Regex]::Replace($cppText, 'kDefaultUpdateFeedUrl\s*=\s*"[^"]*"', "kDefaultUpdateFeedUrl = `"$FeedUrl`"")
[System.IO.File]::WriteAllText($MainCpp, $cppText, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Sobirayu MopsX.exe v$nextVer..." -ForegroundColor Cyan
cmake --build $BuildDir --config Release
if ($LASTEXITCODE -ne 0) { throw "Build MopsX.exe failed" }

Write-Host "Upakovyvayu MopsX_Setup.exe..." -ForegroundColor Cyan
python (Join-Path $InstDir "pack_payload.py")
if ($LASTEXITCODE -ne 0) { throw "pack_payload.py failed" }

Push-Location $InstDir
try {
    windres setup.rc -O coff -o setup.res
    if ($LASTEXITCODE -ne 0) { throw "windres failed" }
    g++ -std=c++20 -O2 -Wall -Wextra -Wno-unused-parameter -municode -mwindows -static -static-libgcc -static-libstdc++ setup.cpp setup.res -o (Join-Path $BuildDir "MopsX_Setup.exe") -lcomctl32 -ldwmapi -lole32 -lshell32 -lshlwapi -luuid -lgdi32 -luser32
    if ($LASTEXITCODE -ne 0) { throw "Setup compile failed" }
} finally {
    Pop-Location
}

$SetupPath = Join-Path $BuildDir "MopsX_Setup.exe"
$DesktopDir = [Environment]::GetFolderPath('Desktop')
if ($DesktopDir) { Copy-Item -Path $SetupPath -Destination (Join-Path $DesktopDir "MopsX_Setup.exe") -Force }

$Tag = "v$nextVer"
$RelId = "push-$nextVer-" + (Get-Date -Format "yyyyMMddHHmm")
$ExeUrl = "https://github.com/$FullRepo/releases/download/$Tag/MopsX_Setup.exe"

Write-Host "Zagruzhayu reliz $Tag na GitHub..." -ForegroundColor Cyan
$hasTag = $true
try { gh release view $Tag --repo $FullRepo 2>&1 | Out-Null; if ($LASTEXITCODE -ne 0) { $hasTag = $false } } catch { $hasTag = $false }
if ($hasTag) {
    gh release upload $Tag $SetupPath --repo $FullRepo --clobber
} else {
    gh release create $Tag $SetupPath --repo $FullRepo --title "MopsX $Tag" --notes $notesIn
}
if ($LASTEXITCODE -ne 0) { throw "GitHub release failed" }

$manifest = [ordered]@{
    version = $nextVer
    releaseId = $RelId
    forceShow = $true
    title = "Доступно обновление MopsX $nextVer"
    notes = $notesIn
    url = $ExeUrl
} | ConvertTo-Json -Depth 3

$b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($manifest))
$sha = $null
try {
    $shaRaw = gh api "repos/$FullRepo/contents/update.json" --jq ".sha" 2>$null
    if ($LASTEXITCODE -eq 0 -and $shaRaw) { $sha = $shaRaw.Trim() }
} catch {}

$bodyObj = @{ message = "Release $Tag"; content = $b64; branch = "main" }
if ($sha) { $bodyObj.sha = $sha }
$tmpJson = Join-Path $env:TEMP "mopsx_gh_put.json"
[System.IO.File]::WriteAllText($tmpJson, ($bodyObj | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
gh api --method PUT "repos/$FullRepo/contents/update.json" --input $tmpJson | Out-Null
Remove-Item $tmpJson -Force -ErrorAction SilentlyContinue
if ($LASTEXITCODE -ne 0) { throw "Failed to update update.json on GitHub" }

Write-Host "GOTOVO! URL kanala: $FeedUrl" -ForegroundColor Green
Write-Host "Vsem druzyam v techenie 15 sekund vsplyvyot okno obnovleniya na v$nextVer!" -ForegroundColor Green
Write-Host "Novyy MopsX_Setup.exe takzhe sokhranen na Rabochiy stol." -ForegroundColor Green
