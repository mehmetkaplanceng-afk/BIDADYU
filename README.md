# BİDADYU

Adıyaman Üniversitesi Bilgi İşlem Daire Başkanlığı için bilgisayar envanteri, uzaktan yazılım dağıtımı ve destek talebi yönetimi.

![Bilgisayarlar sayfası](src/frontend/src/assets/frontendbidady.png)

## Neler yapar

- **Bilgisayarlar:** Agent kurulu makinelerin durumu, sistem bilgisi ve kurulu yazılımları. Yeni makineler yönetici onayından sonra sisteme katılır.
- **Dağıtımlar:** `.msi`, `.exe` ve `.zip` paketlerini seçilen bilgisayarlara sessizce kurar veya yalnızca kopyalar.
- **Destek talepleri:** Kullanıcılar sistem tepsisindeki agent üzerinden arıza kaydı veya program talebi açar.
- **Mobil:** Telefonda talepler, bilgisayarlar ve agent onayı kullanılabilir. HTTPS ile sunulduğunda ana ekrana uygulama olarak kurulur.

## Bileşenler

| Bölüm | Teknoloji |
| --- | --- |
| Sunucu | .NET 8 Web API, EF Core, SQLite, JWT |
| Panel | React 19, TypeScript, Vite, Ant Design |
| Agent | .NET 8 Windows Forms (sistem tepsisi) |

## Docker ile çalıştırma

1. `.env.example` dosyasını `.env` adıyla kopyalayın ve `JWT_SECRET` için en az 32 karakterlik rastgele bir değer yazın. (`BASLAT_DOCKER_SERVISLER.bat` bu dosyayı yoksa kendisi oluşturur.)
2. Servisleri başlatın:

   ```bash
   docker compose up --build -d
   ```

3. Paneli açın: `http://localhost:5173`

İlk kurulumda kullanıcı adı `admin`'dir. `ADMIN_INITIAL_PASSWORD` boş bırakıldıysa şifre üretilir ve loga bir kez yazılır:

```bash
docker compose logs backend
```

Veritabanı ve yüklenen paketler Docker volume'lerinde tutulur, konteyner yenilenince silinmez.

## Geliştirme

`BASLAT_TUM_SERVISLER.bat` tüm servisleri başlatır. Elle başlatmak için:

```bash
cd src/backend/BIDADYUManagement.Api
dotnet run --launch-profile http
```

```bash
cd src/frontend
npm install
npm run dev
```

API belgesi yalnızca geliştirmede açıktır: `http://localhost:5000/swagger`

## Agent ayarı

`BIDADYUAgent.exe` ile aynı klasördeki `server_ip.txt` dosyasına sunucunun IP adresini yazın. Adres değişirse yalnızca bu dosyayı güncelleyin.

![Agent penceresi](src/frontend/src/assets/agentbidady.png)

## Lisans ve Telif Hakkı

© 2026 **X**. Tüm hakları saklıdır.
