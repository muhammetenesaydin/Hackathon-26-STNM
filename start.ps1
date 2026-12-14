# YolGözü — tüm servisleri ayrı pencerelerde başlatır (Windows PowerShell)
# Kullanım:  .\start.ps1        (proje kökünden)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Test-Path "$root\.env")) { Copy-Item "$root\.env.example" "$root\.env"; Write-Host ".env oluşturuldu — GEMINI_API_KEY ekleyin." }

Start-Process powershell -WorkingDirectory $root -ArgumentList '-NoExit', '-Command', 'python -m uvicorn vlm_service.app.main:app --host 0.0.0.0 --port 8001'
Start-Process powershell -WorkingDirectory $root -ArgumentList '-NoExit', '-Command', 'python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000'
Start-Process powershell -WorkingDirectory "$root\mobile" -ArgumentList '-NoExit', '-Command', 'npx expo start'

Write-Host "VLM servisi : http://localhost:8001/health"
Write-Host "API + Panel : http://localhost:8000/dashboard/"
Write-Host "Mobil (Expo): terminaldeki QR kodu / web için 'w' tuşu"
