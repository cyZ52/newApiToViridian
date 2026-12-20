# Load local mock credentials for the current Windows account only.
# Dot-source this file before starting the mock and local gateway.
$settingsDir = Join-Path $env:LOCALAPPDATA 'Viridian\Mock'
New-Item -ItemType Directory -Force -Path $settingsDir | Out-Null
foreach ($name in 'MOCK_SERVICE_TOKEN','MOCK_ENCRYPTION_KEY') {
    $file = Join-Path $settingsDir "$name.dpapi"
    if (-not (Test-Path -LiteralPath $file)) {
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $protected = ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
        ConvertFrom-SecureString $protected | Set-Content -LiteralPath $file
        [Array]::Clear($bytes, 0, $bytes.Length)
    }
    $protected = Get-Content -LiteralPath $file | ConvertTo-SecureString
    [Environment]::SetEnvironmentVariable($name, [Net.NetworkCredential]::new('', $protected).Password, 'Process')
}
$env:API_KEY_MOCK_PORT = '19091'
