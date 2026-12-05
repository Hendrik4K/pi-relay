param([string]$Compiler='', [string]$ReleaseDirectory='release-next', [string]$Version='26.12.05.3')
$ErrorActionPreference='Stop'
if(-not $Compiler){
    $taskLocal=Join-Path (Split-Path $PSScriptRoot -Parent) '.tools\inno\ISCC.exe'
    if(Test-Path -LiteralPath $taskLocal){$Compiler=$taskLocal}
    else { $taskCommand=Get-Command ISCC.exe -ErrorAction SilentlyContinue; if($taskCommand){$Compiler=$taskCommand.Source} }
}
if(-not $Compiler){throw 'Inno Setup 7 oder 6 installieren oder -Compiler mit dem Pfad zu ISCC.exe angeben.'}
$taskRelease=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot $ReleaseDirectory)).Path
if(-not (Test-Path -LiteralPath (Join-Path $taskRelease 'PiRelay.exe'))){throw 'Zuerst build-windows.ps1 ausführen.'}
if($Version -notmatch '^\d+\.\d+\.\d+(\.\d+)?$'){throw 'Versionsnummer muss aus drei oder vier Zahlen bestehen.'}
# Only the published app is packaged. Reject known user-data/key/viewer files.
$taskBlocked=@(Get-ChildItem -LiteralPath $taskRelease -Recurse -File | Where-Object { $_.Extension -in '.pub','.pem','.key' -or $_.Name -in 'settings.json','viewer.json','updates.json','VNC-Viewer.exe','vncviewer.exe' })
if($taskBlocked.Count){throw 'Unerwartete Benutzerdaten oder Viewer-Dateien im Release. Installer wurde nicht gebaut.'}
& $Compiler ('/DReleaseDir='+$taskRelease) ('/DAppVersion='+$Version) (Join-Path $PSScriptRoot 'installer\PiRelay.iss')
if($LASTEXITCODE -ne 0){throw 'Installer-Build fehlgeschlagen.'}
# Keep the three newest installers; older ones go to the recycle bin (each is about 55 MB).
$taskOld=@(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'artifacts') -File -Filter 'PiRelay-Setup-*-x64.exe' | Where-Object { $_.Name -match '^PiRelay-Setup-\d+\.\d+\.\d+(\.\d+)?-x64\.exe$' } | Sort-Object LastWriteTime -Descending | Select-Object -Skip 3)
if($taskOld.Count){
    Add-Type -AssemblyName Microsoft.VisualBasic
    foreach($taskFile in $taskOld){ try { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($taskFile.FullName,'OnlyErrorDialogs','SendToRecycleBin') } catch { Write-Warning "Alter Installer nicht entfernt: $($taskFile.Name)" } }
}
Get-FileHash -LiteralPath (Join-Path $PSScriptRoot "artifacts\PiRelay-Setup-$Version-x64.exe") -Algorithm SHA256
