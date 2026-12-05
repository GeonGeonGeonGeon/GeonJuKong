param([string]$RunId)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$project = (Get-Location).Path
$repository = 'GeonGeonGeonGeon/GeonJuKong'
$ipaName = 'GeonJuKong-unsigned.ipa'
$archiveName = 'GeonJuKong-unsigned.xcarchive.zip'

function Get-GitHubCli {
    $ghCommand = Get-Command gh -ErrorAction SilentlyContinue
    $gh = if ($ghCommand) { $ghCommand.Source } else { Join-Path $project '.tools/gh/bin/gh.exe' }
    if (-not (Test-Path -LiteralPath $gh -PathType Leaf)) { throw 'GitHub CLI is missing. Run iosBuild.bat once to install it.' }
    $ErrorActionPreference = 'Continue'
    & $gh auth status 2>$null | Out-Host
    $authExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($authExit -ne 0) {
        & $gh auth login --hostname github.com --web | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in failed.' }
    }
    return $gh
}

function Test-ArtifactZip($path, $requiredEntries) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return $false }
    $signature = Get-Content -LiteralPath $path -Encoding Byte -TotalCount 4
    if (($signature -join ' ') -ne '80 75 3 4') { return $false }
    $ErrorActionPreference = 'Continue'
    $contents = & tar -tf $path 2>$null
    if ($LASTEXITCODE -ne 0) { return $false }
    foreach ($entry in $requiredEntries) {
        if ($contents -notcontains $entry) { return $false }
    }
    & tar -xOf $path 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
}

function Test-IosArtifacts($directory) {
    $ipa = Join-Path $directory $ipaName
    $archive = Join-Path $directory $archiveName
    return (Test-ArtifactZip $ipa @(
        'Payload/App.app/App'
        'Payload/App.app/Assets.car'
        'Payload/App.app/public/src/native-entry.js'
    )) -and (Test-ArtifactZip $archive @(
        'GeonJuKong.xcarchive/Info.plist'
        'GeonJuKong.xcarchive/Products/Applications/App.app/App'
    ))
}

try {
    if ($RunId -and $RunId -notmatch '^[0-9]+\z') { throw 'Run ID must be a number.' }
    $gh = $null
    if (-not $RunId) {
        $gh = Get-GitHubCli
        $json = & $gh run list --repo $repository --workflow ios-build.yml --limit 30 --json databaseId,conclusion,createdAt
        if ($LASTEXITCODE -ne 0) { throw 'Could not list iOS builds.' }
        $runs = ConvertFrom-Json -InputObject ($json -join "`n")
        foreach ($candidate in $runs) {
            if ($candidate.conclusion -eq 'success') {
                $run = $candidate
                break
            }
        }
        if (-not $run) { throw 'No successful iOS build was found. Check the Actions page.' }
        $RunId = [string]$run.databaseId
        Write-Host "Most recent successful iOS build: $RunId ($($run.createdAt))"
    }
    $artifactRoot = (New-Item -Path (Join-Path $project 'artifacts') -ItemType Directory -Force).FullName
    $destination = Join-Path $artifactRoot "ios-build-$RunId"
    $latest = Join-Path $artifactRoot 'GeonJuKong-latest.ipa'
    $stagingName = "ios-download-$(New-Guid)"
    $staging = (New-Item -Path $artifactRoot -Name $stagingName -ItemType Directory).FullName
    try {
        $source = $destination
        if (Test-IosArtifacts $destination) {
            Write-Host "Using existing iOS artifacts for run $RunId."
        } else {
            if (-not $gh) { $gh = Get-GitHubCli }
            $ErrorActionPreference = 'Continue'
            $downloadOutput = & $gh run download $RunId --repo $repository --name GeonJuKong-ios-unsigned --dir $staging 2>&1
            $downloadExit = $LASTEXITCODE
            $ErrorActionPreference = 'Stop'
            if ($downloadExit -ne 0) { throw "Could not download the artifact from run ${RunId}: $($downloadOutput -join ' ')" }
            if (-not (Test-IosArtifacts $staging)) { throw "The artifact from run $RunId did not contain a valid IPA and xcarchive ZIP." }
            $source = $staging
        }

        $stagedLatest = Join-Path $staging 'GeonJuKong-latest.ipa'
        Copy-Item -LiteralPath (Join-Path $source $ipaName) -Destination $stagedLatest
        if ($source -eq $staging) {
            New-Item -Path $destination -ItemType Directory -Force | Out-Null
            foreach ($name in @($archiveName, $ipaName)) {
                Move-Item -LiteralPath (Join-Path $staging $name) -Destination (Join-Path $destination $name) -Force
            }
        }
        Move-Item -LiteralPath $stagedLatest -Destination $latest -Force
    } finally {
        $stagingFolder = Get-Item -LiteralPath $staging -ErrorAction SilentlyContinue
        if ($stagingFolder.FullName -eq (Join-Path $artifactRoot $stagingName) -and
            -not ($stagingFolder.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Remove-Item -LiteralPath $stagingFolder.FullName -Recurse -Force
        }
    }
    Write-Host "Sideloadly IPA: $latest"
    Write-Host 'Open Sideloadly, select this IPA, choose your iPhone, and sign/install with your Apple account.'
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
    exit 1
}
exit 0
