# BİDADYU

Adıyaman Üniversitesi Bilgi İşlem Daire Başkanlığı için bilgisayar envanteri, uzaktan yazılım dağıtımı ve destek talebi yönetimi.

![Bilgisayarlar sayfası](src/frontend/src/assets/frontendbidady.png)

## Neler yapar

- **Bilgisayarlar:** Agent kurulu makinelerin durumu, sistem bilgisi ve kurulu yazılımları. Yeni makineler yönetici onayından sonra sisteme katılır.
- **Dağıtımlar:** `.msi`, `.exe` ve `.zip` paketlerini seçilen bilgisayarlara sessizce kurar veya yalnızca kopyalar.
- **Destek talepleri:** Kullanıcılar sistem tepsisindeki agent üzerinden arıza kaydı veya program talebi açar; telefonla gelenleri personel kaydeder. Talebe öncelik, sorumlu ve not eklenir.
- **Envanter:** Yazıcı, monitör, ağ cihazı gibi demirbaşlar; zimmet, yer, garanti ve bakım geçmişi. Excel listesi CSV olarak içe alınabilir.
- **Sarf malzemeler:** Toner, kablo gibi malzemelerin giriş ve çıkışı, alt sınır uyarısı.
- **Lisanslar:** Bitiş tarihi ve kaç bilgisayarda kurulu olduğu.
- **Mobil:** Telefonda talepler, bilgisayarlar ve agent onayı kullanılabilir. HTTPS ile sunulduğunda ana ekrana uygulama olarak kurulur.

## Bileşenler

| Bölüm | Teknoloji |
| --- | --- |
| Sunucu | .NET 8 Web API, EF Core, SQLite, JWT |
| Panel | React 19, TypeScript, Vite, Ant Design |
| Agent | .NET 8 Windows Forms (sistem tepsisi) |
| BİDADYU Sunucu | .NET 8 Windows Forms; sunucu, panel ve veritabanı tek uygulamada, Docker gerekmez |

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

## BİDADYU Sunucu uygulaması (Docker'sız)

Sunucu, panel ve veritabanı tek bir Windows uygulamasında çalışır. Önce paneli, sonra EXE'yi derleyin:

```bash
cd src/frontend && npm ci && npm run build && cd ../..
dotnet publish src/server/BIDADYUSunucu -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:DebugType=none -o BIDADYU-Sunucu
```

- **İlk açılış:** Docker'daki sunucuyu aktarır veya boş sunucu kurar. Kurumda yalnızca bir sunucu çalışmalıdır.
- **Aktarma:** Kayıtlar, paketler, oturum anahtarı ve `certs/` kopyalanır. Docker'daki veriler silinmez, sunucu yalnızca durdurulur. Aktarma tamamlanmazsa yeniden başlatılır.
- **Veriler:** `C:\ProgramData\BIDADYU Sunucu` klasöründedir; sunucuyu kuran kullanıcı ve yöneticiler dışında kimse okuyamaz.
- **Kapılar:** 5443 (HTTPS), 5173 (HTTP) 5000 (HTTPS kullanmayan agent'lar) ve UDP 5444 (ağda bulma). İlk açılışta Windows Güvenlik Duvarı sorarsa kullandığınız ağ türüne izin verin.
- **Çalışma süresi:** Pencereyi kapatmak sunucuyu durdurmaz; simge menüsündeki "Sunucuyu durdur ve çık" durdurur. Windows oturumu kapanınca da durur.
- **Yedek:** Uygulama açıkken her gün otomatik yedek alınır ve son 14'ü tutulur. Yedekte kayıtlar, ayarlar ve kök anahtar vardır; yüklenen kurulum paketleri yoktur. Bilgisayar bozulursa yedeğin kaybolmaması için saatin yanındaki simgenin menüsünden **İkinci yedek klasörü** seçin (başka disk veya ağ klasörü). Klasörü yalnızca yöneticiler okuyabilmelidir.
- **Yedekten kurma:** Yeni bilgisayarda uygulamayı açıp **Yedekten kur** düğmesine basın. Agent'lar aynı ağdaki yeni sunucuyu kendileri bulur. Eski sunucu ağda çalışıyorsa düğme kapalıdır.
- **Agent zip'i:** `BIDADYUAgent.exe`, uygulamayla aynı klasörde olmalıdır.
- Bilgisayar adı veya IP değişince sunucu sertifikası, kök değişmeden kendiliğinden yenilenir.

### Agent'ları güncellemek

1. Yeni `BIDADYUAgent.exe` dosyasını BİDADYU Sunucu uygulamasının klasörüne koyup uygulamada **Yeniden başlat** düğmesine basın.
2. Panelde **Ayarlar > Agent güncelleme** bölümünden önce bir bilgisayarda deneyin, sonra tüm bilgisayarlara yayınlayın.

Agent 1.6.0 ve üstü kendini günceller; daha eski sürümlere yeni zip bir kez elle kurulur. Güncelleme HTTPS ve kurumun kök sertifikasıyla iner, dosyanın özeti denetlenir. Uzaktan destek sürerken veya kullanıcı destek penceresini kullanırken beklenir. Yeni sürüm sunucuya bağlanamazsa eski sürüm çalışmaya devam eder ve 6 saat sonra yeniden denenir. Agent'ın bulunduğu klasöre yazma izni olmalıdır.

### Sunucuyu başka bilgisayara taşıma

Uygulama açılınca yerel ağda çalışan sunucuyu arar. Varsa yeni sunucu kurmaz, paneli açmayı veya sunucuyu oraya taşımayı önerir.

1. Önce bütün bilgisayarlara agent 1.5.0 veya üstünü kurun. Eski sürümler yeni adresi kendileri bulamaz.
2. Panelde **Ayarlar > Sunucuyu taşı** bölümünden kod alın (yalnızca SuperAdmin; 10 dakika geçerli, tek kullanımlık).
3. Yeni bilgisayarda **Sunucuyu buraya taşı** düğmesine basıp kodu yazın.
4. Yer imlerindeki ve e-posta ayarlarındaki panel adresini güncelleyin.

- Kopya alınırken eski sunucu yazmayı durdurur. Yenisi çalıştıktan sonra kendini kapatır ve gelenleri yeni adrese yönlendirir; kayıtları orada da saklanır. Hata olursa eski sunucu çalışmaya devam eder.
- Kod ağda gönderilmez; bağlantının sertifikasına bağlı bir kanıt hesaplanır. Agent'lar yeni adrese yalnızca kurumun kök sertifikasını doğrularsa geçer.
- Arama aynı ağda, UDP 5444 kapısından yapılır. Başka alt ağdaki sunucunun adresi elle yazılabilir. Eski sunucu açık kaldıkça diğer ağlardaki agent'lara yeni adresi o bildirir.
- Yeni sunucu kalıcı olarak bozulursa eski bilgisayardaki simge menüsünden "Taşımadan önceki kayıtlarla devam et" seçilebilir.

### Docker'a dönüş

Docker'a geri dönmek için uygulamadan çıkın ve aşağıdakileri çalıştırın. Aktarmadan sonra eklenen kayıtlar Docker'da bulunmaz:

```bash
docker update --restart always bidadyu-backend bidadyu-frontend
docker start bidadyu-backend bidadyu-frontend
```

`--deneme <klasör>` ile açılan kopya ayrı veri ve kapılar (+10000) kullanır, ağdan erişilemez. `--deneme2 <klasör>` ikinci bir kopya açar (+20000); taşıma tek bilgisayarda böyle denenebilir.

## Şifre sıfırlama ve reCAPTCHA

İkisi de panelin **Ayarlar** sayfasından açılır; sayfayı yalnızca SuperAdmin görür. Şifre ve gizli anahtar veritabanında `JWT_SECRET` ile şifrelenir; `JWT_SECRET` değişirse yeniden girilir.

- **Şifre sıfırlama:** SMTP bilgilerini ve panelin adresini girin. Kullanıcı, "E-posta adresi" bağlantısından kendi adresini eklemiş olmalıdır. Bağlantı 30 dakika geçerlidir ve bir kez kullanılır.
- **reCAPTCHA:** [Google reCAPTCHA](https://www.google.com/recaptcha/admin/create) sayfasında **v2, "Ben robot değilim"** türünde anahtar oluşturun ve panelin alan adını ekleyin. Sunucunun ve kullanıcıların internete erişmesi gerekir. Panele girilemez hale gelirse `.env` dosyasında `RECAPTCHA_DISABLED=true` yapıp `docker compose up -d` çalıştırın.

**Uzaktan destek:** Bilgisayar ayrıntısındaki "Ekranı izle" düğmesi agent 1.3.0 ve üstünde çalışır. Fare, klavye ve bilgisayarın çaldığı ses için agent 1.4.0 ve HTTPS gerekir (aşağıya bakın). Kullanıcıya ekran, kontrol ve ses için ayrı ayrı sorulur; izin verdiklerini ekranın üstündeki kırmızı çubuktan geri alabilir. Mikrofon açılmaz. Görüntü, ses ve basılan tuşlar kaydedilmez; istekler ve kullanıcının yanıtları `AuditLogs` tablosuna yazılır. Yönetici olarak çalışan pencerelere ve Windows izin ekranına tıklanamaz.

Bir hesap 5 hatalı denemeden sonra 15 dakika kilitlenir. Giriş, şifre ve e-posta işlemleri veritabanındaki `AuditLogs` tablosuna yazılır.

## HTTPS

Panel sertifika üretilene kadar yalnızca HTTP ile çalışır. Sunucunun bilgisayar adıyla kurum içi sertifika üretin (adı `hostname` komutu gösterir, sonuna `.local` eklenir). Ad kullanıldığında sunucunun IP adresi değişse de agent'lar bağlanmaya devam eder:

```bash
docker compose run --rm --no-deps -v ./certs:/out frontend sertifika sunucu-adi.local 10.0.0.5
docker compose restart frontend
```

Panel `https://sunucu-adi.local:5443` adresinde açılır, `http://...:5173` da çalışmaya devam eder.

`.local` adları yalnızca sunucuyla aynı ağdaki bilgisayarlarda bulunur. Başka bina veya alt ağlar için BİDB'den sabit IP ve `bidadyu.adiyaman.edu.tr` gibi bir DNS kaydı alın, sertifikayı o adla üretin.

- **Yönetici bilgisayarları:** `certs/bidadyu-ca.crt` dosyasını Windows'ta "Güvenilen Kök Sertifika Yetkilileri" deposuna ekleyin. Etki alanında grup ilkesiyle dağıtılabilir.
- **Agent:** `bidadyu-ca.crt` dosyasını `BIDADYUAgent.exe` yanına koyun, `server_ip.txt` içine `https://sunucu-adi.local:5443` yazın. Eski agent'lar HTTP ile çalışmayı sürdürür.
- **Adres değişirse** aynı komutu yeni adresle çalıştırın; kök sertifika aynı kaldığı için dağıttığınız dosyayı değiştirmeniz gerekmez.
- `certs/ca.key` dosyasını kimseyle paylaşmayın ve yedeğini alın. Bu dosyayı ele geçiren, sunucunun yerine geçebilir.
- Üniversitenin kendi sertifikası varsa `certs/server/server.crt` (zinciriyle birlikte) ve `certs/server/server.key` olarak koyun; o zaman `bidadyu-ca.crt` gerekmez.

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
