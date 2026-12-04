param([ValidateSet('start','stop','setup')][string]$Action = 'start')
$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $PSScriptRoot
$local = Join-Path $backend '.local'
$data = Join-Path $local 'postgres'
$port = 55439
$bin = if ($env:PG_BIN) { $env:PG_BIN } elseif (Get-Command pg_ctl.exe -ErrorAction SilentlyContinue) {
    Split-Path -Parent (Get-Command pg_ctl.exe).Source
} else {
    $install = Get-ChildItem -Directory (Join-Path $env:ProgramFiles 'PostgreSQL') |
        Where-Object { Test-Path (Join-Path $_.FullName 'bin/pg_ctl.exe') } |
        Sort-Object { [version]($_.Name + '.0') } -Descending | Select-Object -First 1
    Join-Path $install.FullName 'bin'
}
function Invoke-Pg([string]$Program, [string[]]$Arguments) {
    & (Join-Path $bin ($Program + '.exe')) @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE." }
}
if ($Action -eq 'setup') {
    New-Item -ItemType Directory -Force $local | Out-Null
    $passwordFile = Join-Path $local 'admin-password'
    if (!(Test-Path (Join-Path $data 'PG_VERSION'))) {
        [guid]::NewGuid().ToString('N') | Set-Content -Encoding ascii $passwordFile
        Invoke-Pg 'initdb' @('-D',$data,'-U','postgres','--auth=scram-sha-256','--encoding=UTF8','--no-locale',"--pwfile=$passwordFile")
    }
}
if (!(Test-Path (Join-Path $data 'PG_VERSION'))) { throw 'Run npm run db:setup first.' }
& (Join-Path $bin 'pg_ctl.exe') -D $data status *> $null
$running = $LASTEXITCODE -eq 0
if ($Action -eq 'stop') {
    if ($running) { Invoke-Pg 'pg_ctl' @('-D',$data,'-m','fast','-w','stop') }
    return
}
if (!$running) {
    Invoke-Pg 'pg_ctl' @('-D',$data,'-l',(Join-Path $local 'postgres.log'),'-o',"-h 127.0.0.1 -p $port",'-w','start')
}
if ($Action -ne 'setup') { return }
$envFile = Join-Path $backend '.env'
$existing = if (Test-Path $envFile) { [IO.File]::ReadAllText($envFile) } else { '' }
if ($existing -match '(?m)^DATABASE_URL[ \t]*=[ \t]*\S+') {
    Write-Host 'Keeping the configured DATABASE_URL.'
    return
}
$roleFile = Join-Path $local 'app-password'
if (!(Test-Path $roleFile)) { [guid]::NewGuid().ToString('N') | Set-Content -Encoding ascii $roleFile }
$rolePassword = (Get-Content -Raw $roleFile).Trim()
if ($rolePassword -notmatch '^[a-f0-9]{32}$') { throw 'Invalid local app password file.' }
$previousPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = (Get-Content -Raw $passwordFile).Trim()
    $connection = @('-h','127.0.0.1','-p',"$port",'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1')
    $roleExists = & (Join-Path $bin 'psql.exe') @connection -Atc "SELECT 1 FROM pg_roles WHERE rolname='tredit_app'"
    if ($LASTEXITCODE -ne 0) { throw 'Could not check the application role.' }
    if ($roleExists -ne '1') {
        "CREATE ROLE tredit_app LOGIN PASSWORD '$rolePassword';" | & (Join-Path $bin 'psql.exe') @connection
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the application role.' }
    }
    $dbExists = & (Join-Path $bin 'psql.exe') @connection -Atc "SELECT 1 FROM pg_database WHERE datname='tredit'"
    if ($LASTEXITCODE -ne 0) { throw 'Could not check the development database.' }
    if ($dbExists -ne '1') { Invoke-Pg 'createdb' @('-h','127.0.0.1','-p',"$port",'-U','postgres','-O','tredit_app','tredit') }
    $line = "DATABASE_URL=postgresql://tredit_app:${rolePassword}@127.0.0.1:${port}/tredit"
    [IO.File]::AppendAllText($envFile, [Environment]::NewLine + $line + [Environment]::NewLine)
    Write-Host "Tredit development database is ready on localhost port $port."
} finally { $env:PGPASSWORD = $previousPassword }

