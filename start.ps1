#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$envFile = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path $envFile)) {
  throw 'Скопируй .env.example в .env и укажи BOT_TOKEN.'
}

# Load simple KEY=VALUE entries without printing secret values.
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([^#=\s]+)\s*=\s*(.*?)\s*$') {
    [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
  }
}
if (-not $env:BOT_TOKEN -or $env:BOT_TOKEN -eq 'PASTE_NEW_TOKEN_FROM_BOTFATHER') {
  throw 'Укажи действующий BOT_TOKEN в .env.'
}

$node = 'C:\Program Files\nodejs\node.exe'
$npm = 'C:\Program Files\nodejs\npm.cmd'
$cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'

if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules'))) {
  & $npm install
}

$server = Start-Process -FilePath $node -ArgumentList 'server.js' -WorkingDirectory $PSScriptRoot -PassThru -WindowStyle Normal
Write-Host "Сервер запущен (PID $($server.Id)). Ожидаю HTTPS-туннель..."

try {
  & $cloudflared tunnel --url http://localhost:3100 --no-autoupdate
} finally {
  if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
}
