param(
    [Parameter(Mandatory)] [string] $Jdk,
    [Parameter(Mandatory)] [string] $BuildTools,
    [Parameter(Mandatory)] [string] $AndroidJar,
    [Parameter(Mandatory)] [string] $SigningDirectory,
    [string] $OutputDirectory
)

$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$JavaRoot = (Resolve-Path -LiteralPath $Jdk).Path
$AndroidTools = (Resolve-Path -LiteralPath $BuildTools).Path
$Platform = (Resolve-Path -LiteralPath $AndroidJar).Path
$ApkSource = Join-Path $Repo 'mobile/android'
$SignFolder = [IO.Path]::GetFullPath($SigningDirectory)
if ($SignFolder.StartsWith($Repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $SignFolder -eq $Repo) {
    throw '签名文件必须存放在代码仓库之外。'
}
if (!$OutputDirectory) { $OutputDirectory = Join-Path $Repo 'release-wenzhou-mobile' }
[void](New-Item -ItemType Directory -Path $OutputDirectory -Force)
[void](New-Item -ItemType Directory -Path $SignFolder -Force)

function Invoke-Checked([string] $Tool, [string[]] $Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path -Leaf $Tool) 执行失败，退出码 $LASTEXITCODE。" }
}

$TempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
$Stage = [IO.Directory]::CreateTempSubdirectory('wenzhou-android-').FullName
$signingEnv = 'WENZHOU_MOBILE_SIGN_PASSWORD'
$priorJava = $env:JAVA_HOME
$priorSigning = [Environment]::GetEnvironmentVariable($signingEnv)
$env:JAVA_HOME = $JavaRoot

Push-Location -LiteralPath $Repo
try {
    Invoke-Checked 'node' @('node_modules/typescript/bin/tsc', '--noEmit', '-p', 'tsconfig.wenzhou-mobile.json')
    Invoke-Checked 'node' @('node_modules/vite/bin/vite.js', 'build', '--config', 'vite.wenzhou-mobile.config.ts')

    $store = Join-Path $SignFolder 'wenzhou-mobile.p12'
    $passwordFile = Join-Path $SignFolder 'wenzhou-mobile.dpapi'
    if ((Test-Path -LiteralPath $store) -ne (Test-Path -LiteralPath $passwordFile)) { throw '签名证书或其密码文件缺失。' }
    if (!(Test-Path -LiteralPath $store)) {
        $generated = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
        [Environment]::SetEnvironmentVariable($signingEnv, $generated)
        Invoke-Checked (Join-Path $JavaRoot 'bin/keytool.exe') @('-genkeypair','-keystore',$store,'-storetype','PKCS12',
            '-storepass:env',$signingEnv,'-alias','wenzhou-mobile','-keyalg','RSA','-keysize','3072','-validity','10000',
            '-dname','CN=Haijing Wenzhou Mobile')
        ConvertTo-SecureString $generated -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $passwordFile -Encoding ascii
    } else {
        $password = (Get-Content -Raw -LiteralPath $passwordFile).Trim() | ConvertTo-SecureString
        [Environment]::SetEnvironmentVariable($signingEnv, [System.Net.NetworkCredential]::new('', $password).Password)
    }

    # Android's Windows resource compiler also runs on machines with non-ASCII project paths.
    Copy-Item -LiteralPath $ApkSource -Destination (Join-Path $Stage 'android') -Recurse
    $web = Join-Path $Stage 'web'
    [void](New-Item -ItemType Directory -Path $web)
    Copy-Item -LiteralPath (Join-Path $Repo 'dist-wenzhou-mobile') -Destination (Join-Path $web 'assets') -Recurse
    Copy-Item -LiteralPath $Platform -Destination (Join-Path $Stage 'android.jar')
    $ApkSource = Join-Path $Stage 'android'
    $Platform = Join-Path $Stage 'android.jar'
    $resources = Join-Path $Stage 'resources.zip'
    $unsigned = Join-Path $Stage 'unsigned.apk'
    $aligned = Join-Path $Stage 'aligned.apk'
    $classes = Join-Path $Stage 'classes'
    $dex = Join-Path $Stage 'dex'
    [void](New-Item -ItemType Directory -Path $classes, $dex)
    $aapt = Join-Path $AndroidTools 'aapt2.exe'
    Invoke-Checked $aapt @('compile','--dir',(Join-Path $ApkSource 'res'),'-o',$resources)
    Invoke-Checked $aapt @('link','-o',$unsigned,'-I',$Platform,'--manifest',(Join-Path $ApkSource 'AndroidManifest.xml'),$resources)
    $sources = @(Get-ChildItem -LiteralPath (Join-Path $ApkSource 'java') -Filter '*.java' -File -Recurse | Select-Object -ExpandProperty FullName)
    Invoke-Checked (Join-Path $JavaRoot 'bin/javac.exe') (@('-encoding','UTF-8','--release','8','-classpath',$Platform,'-d',$classes) + $sources)
    $classJar = Join-Path $Stage 'classes.jar'
    Invoke-Checked (Join-Path $JavaRoot 'bin/jar.exe') @('--create','--file',$classJar,'-C',$classes,'.')
    Invoke-Checked (Join-Path $AndroidTools 'd8.bat') @('--min-api','26','--lib',$Platform,'--output',$dex,$classJar)
    Invoke-Checked (Join-Path $JavaRoot 'bin/jar.exe') @('--update','--file',$unsigned,'-C',$dex,'classes.dex','-C',$web,'assets')
    $zipalign = Join-Path $AndroidTools 'zipalign.exe'
    Invoke-Checked $zipalign @('-f','-P','16','4',$unsigned,$aligned)

    [xml]$manifest = Get-Content -Encoding utf8 -Raw -LiteralPath (Join-Path $ApkSource 'AndroidManifest.xml')
    $version = $manifest.DocumentElement.GetAttribute('versionName', 'http://schemas.android.com/apk/res/android')
    $apk = Join-Path (Resolve-Path -LiteralPath $OutputDirectory).Path ("海京文舟-Android-$version.apk")
    $apksigner = Join-Path $AndroidTools 'apksigner.bat'
    $signed = Join-Path $Stage 'wenzhou.apk'
    $stagedKey = Join-Path $Stage 'signing.p12'
    Copy-Item -LiteralPath $store -Destination $stagedKey
    Invoke-Checked $apksigner @('sign','--ks',$stagedKey,'--ks-key-alias','wenzhou-mobile','--ks-pass',("env:$signingEnv"),'--out',$signed,$aligned)
    Invoke-Checked $zipalign @('-c','-P','16','4',$signed)
    Invoke-Checked $apksigner @('verify','--verbose','--print-certs',$signed)
    Copy-Item -LiteralPath $signed -Destination $apk -Force
    if ((Get-FileHash -LiteralPath $signed).Hash -ne (Get-FileHash -LiteralPath $apk).Hash) { throw '安装包复制校验失败。' }
    $entries = [IO.Compression.ZipFile]::OpenRead($apk)
    try {
        foreach ($expected in 'classes.dex','AndroidManifest.xml','assets/wenzhou-mobile.html') {
            if ($null -eq $entries.GetEntry($expected)) { throw "安装包缺少 $expected" }
        }
        if ($entries.Entries.FullName -match '\\') { throw '安装包包含无效的资源路径。' }
    } finally { $entries.Dispose() }
    [pscustomobject]@{
        Path = $apk
        Bytes = (Get-Item -LiteralPath $apk).Length
        SHA256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $apk).Hash
    } | ConvertTo-Json -Compress
} finally {
    Pop-Location
    [Environment]::SetEnvironmentVariable($signingEnv, $priorSigning)
    $env:JAVA_HOME = $priorJava
    $Resolved = (Resolve-Path -LiteralPath $Stage -ErrorAction SilentlyContinue).Path
    if ($Resolved -and $Resolved.StartsWith((Join-Path $TempRoot 'wenzhou-android-'), [StringComparison]::OrdinalIgnoreCase)) {
        Remove-Item -LiteralPath $Resolved -Recurse -Force
    }
}
