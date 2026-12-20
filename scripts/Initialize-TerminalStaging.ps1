# LEEWAY HEADER — DO NOT REMOVE
# REGION: LEEWAY.TERMINAL.STAGING
# TAG: D061.TERMINAL.STAGING.POWERSHELL.V1
# WHAT: Deploy and qualify an isolated Terminal staging service.
# WHY: Keep hosted identity and execution evidence separate from production.
# WHO: Authorized Terminal operators.
# WHERE: scripts/Initialize-TerminalStaging.ps1
# WHEN: 2026-12-20
# HOW: Use pinned source, an empty Railway environment and real Zitadel configuration.
# LICENSE: Pending owner confirmation.
[CmdletBinding()]
param(
    [ValidatePattern('^[0-9a-f]{40}$')]
    [string] $SourceCommit = '3608b6fdb4d84ea53282f02367f7f38d841e0308'
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$project = '836ef3f8-4811-43af-b7c1-da0db376516a'
$repo = '4citeB4U/LEEWAY-TERMINAL'
$originalPath = $env:PATH
$report = [ordered]@{
    SOURCE_TESTS = 'NOT_EXECUTED'
    RAILWAY_CLI = 'NOT_AVAILABLE'
    HOSTED_METADATA = 'NOT_EXECUTED'
    AUTHENTICATED_MCP = 'NOT_EXECUTED'
    LIVE_EXECUTION = 'NOT_EXECUTED'
    INDEPENDENT_VERITAS = 'NOT_EXECUTED'
    PRODUCTION = 'HOLD'
    BLOCKER = 'NONE'
}
function Set-TerminalReport {
    param([string] $Entry)
    if ($Entry -match '^([A-Z_]+)=(.*)$') {
        $report[$Matches[1]] = $Matches[2]
    }
}
$original = @{}
foreach ($key in @('CI', 'GH_PROMPT_DISABLED', 'GIT_TERMINAL_PROMPT')) {
    $original[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}
function Invoke-TerminalTool {
    param([string] $Executable, [string[]] $Arguments, [string] $Step)
    if ($IsWindows -and (Get-Command ($Executable + '.cmd') -ErrorAction SilentlyContinue)) { $Executable = $Executable + '.cmd' }
    $output = & $Executable @Arguments 2>&1
    $code = $LASTEXITCODE
    if ($code -ne 0) { throw ($Step + '_FAILED_EXIT_' + $code) }
    return (($output | ForEach-Object { [string] $_ }) -join [Environment]::NewLine)
}
function Send-TerminalRpc {
    param([hashtable] $Connection, [string] $Method, [hashtable] $Parameters, [int] $Id = 0)
    $message = @{ jsonrpc = '2.0'; method = $Method; params = $Parameters }
    if ($Id -ne 0) { $message.id = $Id }
    $response = Invoke-WebRequest -Uri $Connection.Url -Method Post -Headers $Connection.Headers -ContentType 'application/json' -Body ($message | ConvertTo-Json -Depth 20 -Compress) -TimeoutSec 30 -MaximumRedirection 0 -SkipHttpErrorCheck
    if ([int] $response.StatusCode -ge 400) { throw ('MCP_HTTP_' + $response.StatusCode) }
    $session = $response.Headers['Mcp-Session-Id']
    if ($session) { $Connection.Headers['Mcp-Session-Id'] = [string] $session[0] }
    if ($Id -eq 0) { return $null }
    $body = [string] $response.Content
    $messages = @()
    if ($body -match '(?m)^data:') {
        foreach ($line in ($body -split '\r?\n')) {
            if ($line -match '^data:\s*(.+)$') {
                try { $messages += ($Matches[1] | ConvertFrom-Json -AsHashtable) } catch { }
            }
        }
    } else {
        $messages = @(($body | ConvertFrom-Json -AsHashtable))
    }
    $result = $messages | Where-Object { $_.id -eq $Id } | Select-Object -First 1
    if (-not $result -or $result.error) { throw 'MCP_RPC_FAILED' }
    return $result.result
}

try {
    $env:CI = '1'
    $env:GH_PROMPT_DISABLED = '1'
    $env:GIT_TERMINAL_PROMPT = '0'
    $missingTools = @(@('gh', 'git', 'node', 'npm') | Where-Object {
        -not (Get-Command $_ -ErrorAction SilentlyContinue)
    })
    $missingIdentity = @(@('ZITADEL_ISSUER', 'LEEWAY_TERMINAL_ZITADEL_PROJECT_ID') | Where-Object {
        [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($_, 'Process'))
    })
    if ($missingTools.Count) { Set-TerminalReport ('MISSING_TOOLS=' + ($missingTools -join ',')) }
    if ($missingIdentity.Count) { Set-TerminalReport ('MISSING_IDENTITY=' + ($missingIdentity -join ',')) }
    if ($missingTools.Count) { throw 'BASE_TOOLS_MISSING' }

    # Install only in a LeeWay-owned local cache. No global npm installation.
    if (-not (Get-Command railway -ErrorAction SilentlyContinue)) {
        $cliRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'LeeWay/D061/tools/railway-5.91.2'
        $bin = Join-Path $cliRoot 'node_modules/.bin'
        $localCli = if ($IsWindows) { Join-Path $bin 'railway.cmd' } else { Join-Path $bin 'railway' }
        if (-not (Test-Path -LiteralPath $localCli -PathType Leaf)) {
            $null = New-Item -ItemType Directory -Path $cliRoot -Force
            try {
                $null = Invoke-TerminalTool -Executable npm -Arguments @(
                    'install','--prefix',$cliRoot,'--no-save','--no-package-lock',
                    '--no-audit','--no-fund','@railway/cli@5.91.2'
                ) -Step 'RAILWAY_CLI_INSTALL'
            } catch {
                Set-TerminalReport 'RAILWAY_CLI=INSTALL_FAILED'
                throw
            }
        }
        if (-not (Test-Path -LiteralPath $localCli -PathType Leaf)) { throw 'RAILWAY_CLI_BINARY_MISSING' }
        $env:PATH = $bin + [IO.Path]::PathSeparator + $originalPath
        Set-TerminalReport 'RAILWAY_CLI=LOCAL_CACHE'
    } else {
        Set-TerminalReport 'RAILWAY_CLI=AVAILABLE'
    }
    $null = Invoke-TerminalTool -Executable railway -Arguments @('--version') -Step 'RAILWAY_CLI_VERSION'
    if ($missingIdentity.Count) { throw ('IDENTITY_CONFIGURATION_MISSING=' + ($missingIdentity -join ',')) }
    $required = @('ZITADEL_ISSUER', 'LEEWAY_TERMINAL_ZITADEL_PROJECT_ID')
    $missing = @($required | Where-Object { [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($_, 'Process')) })
    if ($missing.Count) { throw ('IDENTITY_CONFIGURATION_MISSING=' + ($missing -join ',')) }
    $issuer = $env:ZITADEL_ISSUER.TrimEnd('/')
    $issuerUri = [Uri] $issuer
    if (-not $issuerUri.IsAbsoluteUri -or $issuerUri.Scheme -ne 'https' -or $issuerUri.UserInfo -or $issuerUri.Query -or $issuerUri.Fragment) { throw 'INVALID_ZITADEL_ISSUER' }
    $projectId = $env:LEEWAY_TERMINAL_ZITADEL_PROJECT_ID
    if ($projectId -notmatch '^[0-9]+$') { throw 'INVALID_ZITADEL_PROJECT_ID' }
    $discovery = Invoke-RestMethod -Uri ($issuer + '/.well-known/openid-configuration') -TimeoutSec 20 -MaximumRedirection 0
    if (([string] $discovery.issuer).TrimEnd('/') -cne $issuer) { throw 'ZITADEL_ISSUER_MISMATCH' }
    $jwks = [Uri] $discovery.jwks_uri
    if (-not $jwks.IsAbsoluteUri -or $jwks.Scheme -ne 'https' -or $jwks.UserInfo) { throw 'INVALID_ZITADEL_JWKS_URI' }
    $audience = $projectId
    $scopes = 'openid,urn:zitadel:iam:user:resourceowner,urn:zitadel:iam:org:project:id:' + $projectId + ':aud'

    $null = Invoke-TerminalTool -Executable railway -Arguments @('whoami','--json') -Step 'RAILWAY_AUTH'
    $null = Invoke-TerminalTool -Executable gh -Arguments @('auth','status') -Step 'GITHUB_AUTH'

    $work = Join-Path ([IO.Path]::GetTempPath()) ('leeway-terminal-' + [Guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $work
    $source = Join-Path $work 'source'
    $null = Invoke-TerminalTool -Executable gh -Arguments @('repo','clone',$repo,$source,'--','--no-checkout') -Step 'CLONE'
    $null = Invoke-TerminalTool -Executable git -Arguments @('-C',$source,'fetch','origin',$SourceCommit) -Step 'FETCH'
    $null = Invoke-TerminalTool -Executable git -Arguments @('-C',$source,'checkout','--detach',$SourceCommit) -Step 'CHECKOUT'
    $head = (Invoke-TerminalTool -Executable git -Arguments @('-C',$source,'rev-parse','HEAD') -Step 'VERIFY_HEAD').Trim()
    if ($head -ne $SourceCommit) { throw 'SOURCE_COMMIT_MISMATCH' }
    Push-Location $source
    try {
        $null = Invoke-TerminalTool -Executable npm -Arguments @('ci','--no-audit','--no-fund') -Step 'NPM_CI'
        $null = Invoke-TerminalTool -Executable npm -Arguments @('test') -Step 'TESTS'
        $null = Invoke-TerminalTool -Executable npm -Arguments @('audit','--omit=dev','--audit-level=high') -Step 'AUDIT'
        Set-TerminalReport 'SOURCE_TESTS=PASS'

        $stateDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'LeeWay/D061'
        $null = New-Item -ItemType Directory -Path $stateDir -Force
        $journal = Join-Path $stateDir 'terminal-staging.json'
        $suffix = [Guid]::NewGuid().ToString('N').Substring(0,10)
        $environment = 'terminal-d061-staging-' + $suffix
        $service = 'leeway-terminal-' + $suffix
        $record = @{ project = $project; environment = $environment; service = $service; commit = $head; stage = 'PLANNED'; workspace = $work }
        try {
            $file = [IO.File]::Open($journal, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        } catch { throw ('EXISTING_STAGING_JOURNAL=' + $journal) }
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes(($record | ConvertTo-Json))
            $file.Write($bytes, 0, $bytes.Length)
        } finally { $file.Dispose() }
        function Save-StagingStage([string] $Stage) {
            $record.stage = $Stage
            [IO.File]::WriteAllText($journal, ($record | ConvertTo-Json), [Text.Encoding]::UTF8)
        }
        Set-TerminalReport ('STAGING_JOURNAL=' + $journal)
        Set-TerminalReport ('STAGING_ENVIRONMENT=' + $environment)
        $null = Invoke-TerminalTool -Executable railway -Arguments @('link','--project',$project,'--environment','production','--json') -Step 'LINK_PROJECT'
        Save-StagingStage 'ENVIRONMENT_CREATE_REQUESTED'
        $null = Invoke-TerminalTool -Executable railway -Arguments @('environment','new',$environment,'--yes','--json') -Step 'CREATE_STAGING_ENVIRONMENT'
        Save-StagingStage 'ENVIRONMENT_CREATED'
        $null = Invoke-TerminalTool -Executable railway -Arguments @('link','--project',$project,'--environment',$environment,'--json') -Step 'LINK_STAGING'
        Save-StagingStage 'SERVICE_CREATE_REQUESTED'
        $null = Invoke-TerminalTool -Executable railway -Arguments @('add','--service',$service,'--json') -Step 'CREATE_STAGING_SERVICE'
        Save-StagingStage 'SERVICE_CREATED'
        $domainOutput = Invoke-TerminalTool -Executable railway -Arguments @('domain','--project',$project,'--environment',$environment,'--service',$service,'--port','4318','--yes','--json') -Step 'CREATE_DOMAIN'
        $domains = @([regex]::Matches($domainOutput, '(?i)\b[a-z0-9-]+\.up\.railway\.app\b') | ForEach-Object { $_.Value.ToLowerInvariant() } | Select-Object -Unique)
        if ($domains.Count -ne 1) { throw 'STAGING_DOMAIN_UNVERIFIED' }
        $resource = 'https://' + $domains[0] + '/mcp'
        $record.resource = $resource
        Save-StagingStage 'DOMAIN_CREATED'
        $values = @(
            'HOST=0.0.0.0', 'PORT=4318',
            ('ZITADEL_ISSUER=' + $issuer),
            ('ZITADEL_JWKS_URL=' + $jwks.AbsoluteUri),
            ('LEEWAY_TERMINAL_AUDIENCE=' + $audience),
            ('LEEWAY_TERMINAL_OAUTH_SCOPES=' + $scopes),
            ('LEEWAY_TERMINAL_RESOURCE_URL=' + $resource)
        )
        $null = Invoke-TerminalTool -Executable railway -Arguments (@('variable','set','--service',$service,'--environment',$environment,'--skip-deploys') + $values) -Step 'CONFIGURE_IDENTITY'
        Save-StagingStage 'CONFIGURED'
        $null = Invoke-TerminalTool -Executable railway -Arguments @('up','--project',$project,'--environment',$environment,'--service',$service,'--detach') -Step 'DEPLOY_STAGING'
        Save-StagingStage 'DEPLOY_QUEUED'
        Set-TerminalReport ('STAGING_RESOURCE=' + $resource)

        $metadataUrl = $resource.Replace('/mcp', '/.well-known/oauth-protected-resource/mcp')
        $ready = $false
        for ($i = 0; $i -lt 40; $i++) {
            try {
                $response = Invoke-WebRequest -Uri $metadataUrl -TimeoutSec 10 -MaximumRedirection 0 -SkipHttpErrorCheck
                if ([int] $response.StatusCode -eq 200) {
                    $metadata = $response.Content | ConvertFrom-Json
                    if ($metadata.resource -eq $resource -and $metadata.authorization_servers -contains $issuer) { $ready = $true; break }
                }
            } catch { }
            Start-Sleep -Seconds 5
        }
        if (-not $ready) { throw 'HOSTED_METADATA_NOT_READY' }
        Save-StagingStage 'METADATA_VERIFIED'
        Set-TerminalReport 'HOSTED_METADATA=PASS'
        $challenge = Invoke-WebRequest -Uri $resource -Method Post -ContentType 'application/json' -Body '{}' -TimeoutSec 15 -MaximumRedirection 0 -SkipHttpErrorCheck
        if ([int] $challenge.StatusCode -ne 401 -or -not $challenge.Headers['WWW-Authenticate']) { throw 'OAUTH_CHALLENGE_FAILED' }
        Set-TerminalReport 'OAUTH_CHALLENGE=PASS'
        if ([string]::IsNullOrWhiteSpace($env:LEEWAY_TERMINAL_ACCESS_TOKEN)) {
            Set-TerminalReport 'AUTHENTICATED_MCP=NOT_EXECUTED'
            Set-TerminalReport 'LIVE_EXECUTION=NOT_EXECUTED'
            Set-TerminalReport 'BLOCKER=TERMINAL_ACCESS_TOKEN_NOT_AVAILABLE_IN_PROCESS'
        } else {
            $connection = @{ Url = $resource; Headers = @{
                Authorization = 'Bearer ' + $env:LEEWAY_TERMINAL_ACCESS_TOKEN
                Accept = 'application/json, text/event-stream'
            } }
            $init = Send-TerminalRpc $connection 'initialize' @{
                protocolVersion = '2025-03-26'; capabilities = @{}
                clientInfo = @{ name = 'leeway-d061-powershell'; version = '1' }
            } 1
            $connection.Headers['MCP-Protocol-Version'] = $init.protocolVersion
            $null = Send-TerminalRpc $connection 'notifications/initialized' @{}
            $catalog = Send-TerminalRpc $connection 'tools/list' @{} 2
            if ($catalog.tools.name -notcontains 'terminal_capabilities') { throw 'TERMINAL_TOOL_NOT_FOUND' }
            $cap = Send-TerminalRpc $connection 'tools/call' @{ name = 'terminal_capabilities'; arguments = @{} } 3
            if ($cap.isError) { throw 'TERMINAL_CAPABILITIES_DENIED' }
            $state = ($cap.content | Where-Object type -eq 'text' | Select-Object -First 1).text | ConvertFrom-Json
            Set-TerminalReport 'AUTHENTICATED_MCP=PASS'
            Set-TerminalReport ('EXECUTION_STATE=' + $state.executionState)
            if ($state.executionState -eq 'AVAILABLE') {
                try {
                    $result = Send-TerminalRpc $connection 'tools/call' @{
                        name = 'terminal_command_submit'
                        arguments = @{ command = 'node --version'; requestId = [Guid]::NewGuid().ToString() }
                    } 4
                    if ($result.isError) { Set-TerminalReport 'LIVE_EXECUTION=DENIED_OR_FAILED' }
                    else { Set-TerminalReport 'LIVE_REQUEST=RETURNED'; Set-TerminalReport 'LIVE_EXECUTION=UNVERIFIED_REQUIRES_RECEIPT' }
                } catch {
                    Set-TerminalReport 'LIVE_EXECUTION=UNKNOWN_DO_NOT_RETRY'
                }
            } else { Set-TerminalReport 'LIVE_EXECUTION=NOT_EXECUTED'; Set-TerminalReport 'BLOCKER=CANONICAL_RUNTIME_BINDING_UNAVAILABLE' }
        }
        Set-TerminalReport 'INDEPENDENT_VERITAS=NOT_EXECUTED'
        Set-TerminalReport 'PRODUCTION=HOLD'
    } finally { Pop-Location }
} catch {
    Set-TerminalReport ('BLOCKER=' + $_.Exception.Message)
    Set-TerminalReport 'PRODUCTION=HOLD'
} finally {
    $env:PATH = $originalPath
    foreach ($key in $original.Keys) { [Environment]::SetEnvironmentVariable($key, $original[$key], 'Process') }
}

# Print only the copy-back summary, including on a blocked run.
Write-Host '===== LEEWAY COPY-BACK ====='
foreach ($key in $report.Keys) {
    Write-Host ($key + '=' + $report[$key])
}
Write-Host '===== END LEEWAY COPY-BACK ====='
