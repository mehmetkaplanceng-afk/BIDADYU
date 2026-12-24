@echo off
cd /d "%~dp0"
echo ========================================================
echo BIDADYU BT Yonetim Platformu - Docker Baslatici
echo ========================================================
echo.

echo Docker Containerlari Baslatiliyor...
echo - Backend API (Port: 5000)
echo - Frontend UI (Port: 5173)
echo.

if not exist .env (
    powershell -NoProfile -Command "$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Set-Content -Encoding ascii .env ('JWT_SECRET=' + [Convert]::ToBase64String($b)), 'ADMIN_INITIAL_PASSWORD='"
    echo .env dosyasi olusturuldu.
)
docker compose up -d
echo.
echo Canli Docker Sunucu Loglari Izleniyor (Cikis icin Ctrl+C yapabilirsiniz)...
docker compose logs -f --tail=100

echo.
echo ========================================================
echo Sistem Tum Servisleriyle Basariyla Baslatildi!
echo Web Arayuzu: http://localhost:5173
echo ========================================================
echo.
pause
