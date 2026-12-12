# Run from the repository root on Windows x64 with Node 24, npm 11 and Python 3.14.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$lab = Join-Path (Get-Location) 'node_modules/u5b'
New-Item -ItemType Directory -Force $lab | Out-Null

function Get-ToolFile($Url, $Path, $Sha256) {
    if (!(Test-Path -LiteralPath $Path)) {
        curl.exe -fLsS --retry 2 $Url -o $Path
    }
    if ((Get-FileHash -LiteralPath $Path).Hash -ne $Sha256) {
        throw "Unexpected SHA-256 for $Path"
    }
}

python -m pip install --disable-pip-version-check --target "$lab/python" pyxform==5.0.0 openpyxl==3.1.5 rxeval==0.1.2 pandas==3.0.3 numpy==2.5.5 python-dateutil==4.0.0 tzdata==2026.6
npm.cmd install --prefix "$lab/odk" --no-save --package-lock=false --ignore-scripts --no-audit --no-fund @getodk/xforms-engine@1.2.0 jsdom@31.2.0
npm.cmd install --prefix "$lab/browser" --no-save --package-lock=false --ignore-scripts --no-audit --no-fund playwright-core@1.58.2
Get-ToolFile 'https://github.com/getodk/validate/releases/download/v2.0.0/ODK-Validate-v2.0.0.jar' "$lab/ODK-Validate-v2.0.0.jar" '3BBB6AD957D270D8B871E611C921AFA19A6FB0BEF49231A8A991493A8DE5D5B3'
Get-ToolFile 'https://github.com/PMA-2020/xform-test/releases/download/0.3.2/xform-test-0.3.2.jar' "$lab/xform-test-0.3.2.jar" '87CE1CC2342FF2455011BE1032540280A0BFBC17DCC7D6D9B129E3F1C544F214'
Get-ToolFile 'https://raw.githubusercontent.com/SwissTPH/XLSForm-validation-skill/3085e6ba4b598b70ba4870219a7d06ff5e3a8905/scripts/check_xlsform.py' "$lab/check_xlsform.py" '1FA069A646DFA0FED91A643B49992C7A9BE1CEBF02CD83283B8587B454A3F10F'
Get-ToolFile 'https://github.com/adoptium/temurin8-binaries/releases/download/jdk8u514-b01/OpenJDK8U-jre_x64_windows_hotspot_8u514b01.zip' "$lab/java8.zip" '24C1162DA5716DC261A57544A9A97AB302F5B3BD425EBEA68769A39A29AF3EFE'
Expand-Archive -LiteralPath "$lab/java8.zip" -DestinationPath "$lab/java8" -Force

$enketo = Join-Path $lab 'enketo'
New-Item -ItemType Directory -Force $enketo | Out-Null
@{
    private = $true
    dependencies = @{ 'enketo-validate' = '4.0.0'; 'enketo-transformer' = '4.0.0' }
    # Match Enketo's Yarn lock. Newer nwsapi releases reject the validator's namespaced CSS selectors.
    overrides = @{ nan = '2.23.1'; nwsapi = '2.2.7' }
} | ConvertTo-Json | Set-Content -Encoding utf8 "$enketo/package.json"
npm.cmd install --prefix $enketo --package-lock=false --ignore-scripts --no-audit --no-fund

$nodeRelease = 'https://nodejs.org/dist/v20.20.2'
$headers = "$lab/node20/headers/node-v20.20.2"
New-Item -ItemType Directory -Force "$headers/Release" | Out-Null
Get-ToolFile "$nodeRelease/node-v20.20.2-win-x64.zip" "$lab/node20.zip" 'DC3700FDD57A63EEDB8FD7E3C7BAAA32E6A740A1B904167FF4204BC68ED8BF77'
Get-ToolFile "$nodeRelease/node-v20.20.2-headers.tar.gz" "$lab/node20/headers.tar.gz" '6DE0E836EFA9F32512E61DB3DFD08B3D97A015B7E828D1A5EFDF281A56A692D9'
Get-ToolFile "$nodeRelease/win-x64/node.lib" "$headers/Release/node.lib" 'C4A794E993D9304238523230885E9EC00CA052C73B9558471858EEF14916D91F'
Expand-Archive -LiteralPath "$lab/node20.zip" -DestinationPath "$lab/node20" -Force
tar -xf "$lab/node20/headers.tar.gz" -C "$lab/node20/headers"

$gyp = Join-Path (Split-Path (Get-Command npm.cmd).Source) 'node_modules/npm/node_modules/node-gyp/bin/node-gyp.js'
$originalPath = $env:Path
try {
    $env:Path = "$lab/node20/node-v20.20.2-win-x64;$originalPath"
    $bindings = [ordered]@{ 'node1-libxmljsmt-myh' = 'xmljs-myh'; 'libxslt' = 'node-libxslt' }
    foreach ($package in $bindings.Keys) {
        if (Test-Path "$enketo/node_modules/$package/build/Release/$($bindings[$package]).node") { continue }
        Push-Location "$enketo/node_modules/$package"
        try { node $gyp rebuild "--nodedir=$headers" } finally { Pop-Location }
    }
} finally {
    $env:Path = $originalPath
}
