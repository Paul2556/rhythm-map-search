# Installs (or updates) Rhythm Map Search on Windows. Run this in PowerShell:
#
#   irm https://raw.githubusercontent.com/Paul2556/rhythm-map-search/main/install.ps1 | iex
#
# No admin rights needed: it installs for the current user only. Downloading the
# installer from here (rather than through a browser) also skips the SmartScreen
# "unrecognized app" prompt, since that prompt only fires on browser downloads.

$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 downloads many times slower with the progress bar drawn.
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$url = 'https://github.com/Paul2556/rhythm-map-search/releases/latest/download/RhythmMapSearch-Setup.exe'
$installer = Join-Path $env:TEMP 'RhythmMapSearch-Setup.exe'

# The installer can't replace files the running app holds open.
Get-Process -Name 'Rhythm Map Search' -ErrorAction SilentlyContinue | Stop-Process -Force

Write-Host 'Downloading Rhythm Map Search...'
Invoke-WebRequest -Uri $url -OutFile $installer -UseBasicParsing

Write-Host 'Installing...'
Start-Process -FilePath $installer -ArgumentList '/S' -Wait
Remove-Item $installer -ErrorAction SilentlyContinue

$exe = Join-Path $env:LOCALAPPDATA 'Programs\Rhythm Map Search\Rhythm Map Search.exe'
if (Test-Path $exe) {
  Start-Process -FilePath $exe
  Write-Host ''
  Write-Host 'Done! Rhythm Map Search is open in the bottom-left corner of your screen.'
  Write-Host 'It starts with Windows and updates itself from now on.'
} else {
  Write-Host 'Installed. Open "Rhythm Map Search" from the Start menu.'
}
