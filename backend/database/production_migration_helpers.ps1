# =============================================================================
# InternShipHub - production migration helpers (PowerShell)
#
# READ-ONLY BY DEFAULT. Every session these functions open is forced read-only
# (default_transaction_read_only=on). Only Invoke-Migration can lift that, for
# exactly one reviewed migration file, and only after every safety check passes.
# Nothing here prints or stores a password: it is read with a hidden prompt and
# held in this window's environment until Clear-Secrets.
#
# Load it once per window (from a PowerShell prompt):
#   Set-ExecutionPolicy -Scope Process Bypass
#   . C:\path\to\internship-hub\backend\database\production_migration_helpers.ps1
# Follow the step-by-step guide that goes with it. Run ONE step at a time.
# =============================================================================
$ErrorActionPreference = "Stop"

$ProdIdSha256 = "87178216dfd0e251f1d8cca7df759ac36ea7cdc2ad0c6d26a18c3494d47aaf4e"   # SHA-256 of the production endpoint id (the id itself is not stored in this public repo)
$HostPattern = '^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$'   # a direct Neon endpoint
$SslMode     = "require"
if (-not $PSScriptRoot) { throw "Load this file with: . <path>\production_migration_helpers.ps1 (do not paste it)." }
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$mig  = Join-Path $repo "backend\database\migrations"
$out  = Join-Path $env:USERPROFILE "neon-migration-checks"
New-Item -ItemType Directory -Force $out | Out-Null

# The three reviewed files, in the only order they may run.
$Migrations = [ordered]@{
  M1 = @{ File = "20261216_m1_guarded_repair.sql";                      Sha = "c314b95cd2fd13ef42ec612f01789b60fdf7ed864c0a455270e25f0592de53c9" }
  M4 = @{ File = "20261212_notification_links_and_report_review.sql";   Sha = "e8d7cb8142d895761ddc4abfc127da6cbc45f661913c3734a744e492e704d1cd" }
  M3 = @{ File = "20261212_login_attempts.sql";                         Sha = "0ca7a0595df47d2465e93c127908eaa0495195ac47b5e7cb5248d6bbee22a7f0" }
}
$global:Target = $null; $global:Applied = @(); $global:MigrationHalted = $false
$global:PreAuditOK = $false; $global:BackupVerified = $false

# --- recognise the production endpoint without storing its id ---
function Get-EndpointId([string]$Text) {
  if ($Text -match "^(ep-[a-z0-9-]+?)(?:-pooler)?(?:[.\s]|$)") { return $Matches[1] }
  return $null
}
function Test-IsProduction([string]$Text) {
  $id = Get-EndpointId $Text
  if (-not $id) { return $false }
  $sha = [Security.Cryptography.SHA256]::Create()
  $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($id.ToLower()))).Replace("-","").ToLower()
  return ($hash -eq $ProdIdSha256)
}

# --- find psql.exe (PATH first, then any installed PostgreSQL version, newest first) ---
$psql = $null
$cmd = Get-Command psql.exe -ErrorAction SilentlyContinue
if ($cmd) { $psql = $cmd.Source }
if (-not $psql) {
  $found = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue |
           Sort-Object { [int]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
  if ($found) { $psql = $found.FullName }
}
if (-not $psql) { throw "psql.exe not found. Install the PostgreSQL 'Command Line Tools' and open a new window." }
& $psql --version

# --- SQL files used for checking (read-only SELECTs) ---
$fpSql = Join-Path $out "fingerprint.sql"
Set-Content -Path $fpSql -Encoding ascii -Value @'
select 'users' t, count(*) n, md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by to_jsonb(x)::text),'')) h from users x
union all select 'student_profiles', count(*), md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by to_jsonb(x)::text),'')) from student_profiles x
union all select 'companies', count(*), md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by to_jsonb(x)::text),'')) from companies x
union all select 'internships', count(*), md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by to_jsonb(x)::text),'')) from internships x
union all select 'applications', count(*), md5(coalesce(string_agg((to_jsonb(x) - 'internship_completed_at' - 'internship_completed_by' - 'certificate_full_name')::text,'|' order by (to_jsonb(x) - 'internship_completed_at' - 'internship_completed_by' - 'certificate_full_name')::text),'')) from applications x
union all select 'certificates', count(*), md5(coalesce(string_agg((to_jsonb(x) - 'certificate_full_name')::text,'|' order by (to_jsonb(x) - 'certificate_full_name')::text),'')) from certificates x
union all select 'notifications', count(*), md5(coalesce(string_agg((to_jsonb(x) - 'link')::text,'|' order by (to_jsonb(x) - 'link')::text),'')) from notifications x
union all select 'reports', count(*), md5(coalesce(string_agg((to_jsonb(x) - 'reviewed_by' - 'updated_at')::text,'|' order by (to_jsonb(x) - 'reviewed_by' - 'updated_at')::text),'')) from reports x
union all select 'password_reset_tokens (M2)', count(*), md5(coalesce(string_agg(to_jsonb(x)::text,'|' order by to_jsonb(x)::text),'')) from password_reset_tokens x
order by 1;
'@
$m2Sql = Join-Path $out "m2-definition.sql"
Set-Content -Path $m2Sql -Encoding ascii -Value @'
select md5(string_agg(x, '|' order by x)) as m2_definition_fingerprint from (
  select 'col '||column_name||' '||data_type||' '||is_nullable||' '||coalesce(column_default,'') as x
    from information_schema.columns where table_schema='public' and table_name='password_reset_tokens'
  union all select 'idx '||indexdef from pg_indexes where schemaname='public' and tablename='password_reset_tokens'
  union all select 'con '||pg_get_constraintdef(oid) from pg_constraint where conrelid='public.password_reset_tokens'::regclass
) s;
'@

function Assert-MigrationFiles {
  foreach ($k in $Migrations.Keys) {
    $p = Join-Path $mig $Migrations[$k].File
    if (-not (Test-Path -LiteralPath $p)) { throw "Missing file: $p" }
    $h = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower()
    if ($h -ne $Migrations[$k].Sha) { throw "$k file does not match the reviewed version. Do NOT run it." }
  }
  "OK: all 3 migration files exist and match the reviewed versions."
}

function Read-NeonPassword {
  $sec = Read-Host "Neon role password (typing is hidden)" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $sec.Dispose() }
  $env:PGPASSWORD = $plain; $env:DB_PASSWORD = $plain; $plain = $null
  "Password stored in this window only (not shown)."
}

# Selects a target and forces READ-ONLY sessions. Only Invoke-Migration can ever lift that.
function Use-Target {
  param(
    [Parameter(Mandatory)][ValidateSet("production","backup")][string]$Name,
    [Parameter(Mandatory)][string]$DbHost,
    [Parameter(Mandatory)][string]$DbUser,
    [string]$Database = "neondb"
  )
  $DbHost = $DbHost.Trim()
  if ($DbHost -match "-pooler")        { throw "Pooled host rejected. Use the DIRECT host (no '-pooler')." }
  if ($DbHost -notmatch $HostPattern)  { throw "That does not look like a direct Neon endpoint (ep-....neon.tech)." }
  $isProd = Test-IsProduction $DbHost
  if ($Name -eq "production" -and -not $isProd) { throw "Host is NOT the production endpoint. Stopping." }
  if ($Name -eq "backup" -and $isProd)          { throw "That is the PRODUCTION host. The backup branch has its own endpoint (ep-...). Stopping." }
  if (-not $env:PGPASSWORD) { throw "Run Read-NeonPassword first." }
  foreach ($v in "DATABASE_URL","DB_SSL","PGSERVICE") { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }   # stale values could redirect the audit
  $global:Target = $Name
  $env:PGHOST = $DbHost; $env:PGUSER = $DbUser; $env:PGDATABASE = $Database; $env:PGPORT = "5432"
  $env:PGSSLMODE = $SslMode; $env:PGCONNECT_TIMEOUT = "15"
  $env:PGOPTIONS = "-c default_transaction_read_only=on"
  $env:DB_HOST = $DbHost; $env:DB_NAME = $Database; $env:DB_USER = $DbUser; $env:DB_PORT = "5432"; $env:DB_PASSWORD = $env:PGPASSWORD
  $id = & $psql -X -t -A -c "select current_database() || ' | PG ' || current_setting('server_version') || ' | read_only=' || current_setting('default_transaction_read_only')"
  if ($LASTEXITCODE -ne 0) { throw "Could not connect (check host, role and password)." }
  "TARGET = $Name | host = $DbHost | $id"
}

function Save-Fingerprint {
  param([Parameter(Mandatory)][string]$Name)
  $f = Join-Path $out "$Name.txt"
  & $psql -X -q -A -F " | " -P footer=off -v ON_ERROR_STOP=1 -f $fpSql | Out-File -FilePath $f -Encoding ascii
  if ($LASTEXITCODE -ne 0) { throw "Fingerprint query failed." }
  Get-Content $f
}
function Save-M2 {
  param([Parameter(Mandatory)][string]$Name)
  $f = Join-Path $out "$Name.txt"
  & $psql -X -q -A -t -v ON_ERROR_STOP=1 -f $m2Sql | Out-File -FilePath $f -Encoding ascii
  if ($LASTEXITCODE -ne 0) { throw "M2 query failed." }
  Get-Content $f
}
function Compare-Saved {
  param([Parameter(Mandatory)][string]$A, [Parameter(Mandatory)][string]$B)
  $d = Compare-Object (Get-Content (Join-Path $out "$A.txt")) (Get-Content (Join-Path $out "$B.txt"))
  if ($d) { $d | Format-Table -AutoSize | Out-String | Write-Host; throw "DIFFERENT: $A vs $B" }
  "IDENTICAL: $A == $B"
}

function Save-Audit {
  param([Parameter(Mandatory)][string]$Name)
  $f = Join-Path $out "$Name.txt"
  $old = [Console]::OutputEncoding; [Console]::OutputEncoding = [Text.Encoding]::UTF8
  Push-Location (Join-Path $repo "backend")
  try { & node database\run_readonly_audit.mjs | Out-File -FilePath $f -Encoding utf8; $code = $LASTEXITCODE }
  finally { Pop-Location; [Console]::OutputEncoding = $old }
  if ($code -ne 0) { throw "Audit script failed (exit $code)." }
  Get-Content $f
}
function Assert-Audit {
  param([Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][hashtable]$Expect,
        [Parameter(Mandatory)][ValidateSet("production","backup")][string]$Endpoint)
  $t = Get-Content (Join-Path $out "$Name.txt") -Raw
  if ($t -notmatch "read_only_enforced:\s*true") { throw "Audit did not confirm read_only_enforced: true." }
  if ($t -match "pooled:\s*true")                { throw "Audit connected through a POOLED endpoint." }
  if ($t -notmatch "endpoint:\s*'([^']*)'")      { throw "Audit did not report an endpoint." }
  $ep = $Matches[1]
  if ($Endpoint -eq "production" -and -not (Test-IsProduction $ep)) { throw "Audit endpoint '$ep' is not production." }
  if ($Endpoint -eq "backup"     -and (Test-IsProduction $ep)) { throw "Audit ran on PRODUCTION, not the backup." }
  foreach ($k in $Expect.Keys) {
    if ($t -notmatch "'$k'[^A-Za-z']+'$($Expect[$k])'") { throw "Audit: expected $k = $($Expect[$k]). Not the case. Stop and send me the output." }
  }
  if ($Endpoint -eq "production" -and $Expect["M1"] -eq "MISSING") { $global:PreAuditOK = $true }
  "AUDIT OK ($Endpoint, $ep): " + (($Expect.Keys | Sort-Object | ForEach-Object { "$_=$($Expect[$_])" }) -join ", ")
}
function Confirm-BackupMatches {
  Compare-Saved "rows-before" "rows-backup"
  $global:BackupVerified = $true
  "Backup branch holds the same data as production."
}

# The ONLY function that can write. It refuses unless every safety condition holds.
function Invoke-Migration {
  param([Parameter(Mandatory)][ValidateSet("M1","M4","M3")][string]$Name)
  if ($global:MigrationHalted)           { throw "A previous migration FAILED. Stop. Do not continue; send me the output." }
  if ($global:Target -ne "production")   { throw "Target is '$($global:Target)'. Run Use-Target production first." }
  if ($env:PGHOST -match "-pooler" -or -not (Test-IsProduction $env:PGHOST) -or $env:DB_HOST -ne $env:PGHOST) { throw "Connection settings are not the production direct endpoint." }
  if (-not $global:PreAuditOK)           { throw "Pre-migration audit (M1 MISSING / M2 COMPLETE / M3 MISSING / M4 MISSING) has not passed." }
  if (-not $global:BackupVerified)       { throw "Backup branch has not been verified against production." }
  foreach ($f in "rows-before","m2-before") { if (-not (Test-Path (Join-Path $out "$f.txt"))) { throw "Missing $f.txt - run the pre-migration checks first." } }
  $expected = @("M1","M4","M3")[$global:Applied.Count]
  if ($Name -ne $expected) { throw "Wrong order. Next must be $expected." }
  Assert-MigrationFiles | Out-Null
  $file = Join-Path $mig $Migrations[$Name].File
  Write-Host "Applying $Name : $($Migrations[$Name].File)  ->  $env:PGHOST" -ForegroundColor Yellow
  $global:MigrationHalted = $true                                # fail-safe: stays halted unless psql exits 0
  $prevEap = $ErrorActionPreference; $ErrorActionPreference = "Continue"
  Remove-Item Env:PGOPTIONS -ErrorAction SilentlyContinue          # lift read-only for this one command only
  try { & $psql -X -v ON_ERROR_STOP=1 -f $file; $code = $LASTEXITCODE }
  finally { $env:PGOPTIONS = "-c default_transaction_read_only=on"; $ErrorActionPreference = $prevEap }
  if ($code -ne 0) {
    throw "$Name FAILED (psql exit $code). The file runs in ONE transaction, so it changed nothing. STOP and send me the output above."
  }
  $global:MigrationHalted = $false
  $global:Applied += $Name
  "$Name applied (psql exit 0). Applied so far: $($global:Applied -join ', ')"
}

function Clear-Secrets {
  foreach ($v in "PGPASSWORD","DB_PASSWORD","PGHOST","PGUSER","PGDATABASE","PGOPTIONS","DB_HOST","DB_USER","DB_NAME") { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }
  $global:Target = $null; "Secrets and connection settings cleared from this window."
}
# ===== end of helpers =====
