# BİDADYU

**Üniversitedeki bilgisayarları, destek taleplerini ve demirbaşları tek ekrandan yönetin.**

BİDADYU, Adıyaman Üniversitesi Bilgi İşlem Daire Başkanlığı için geliştirilen bir uç nokta ve bilgi işlem yönetim sistemidir. Bilgisayarlara kurulan küçük bir agent, sunucu ve web panelinden oluşur. Kayıtlar kurumun kendi bilgisayarında kalır.

![Genel bakış: çevrimiçi bilgisayarlar, bekleyen talepler ve müdahale gerekenler](docs/ekran/genel.png)

<sub>Ekran görüntülerindeki kayıtlar örnek veridir.</sub>

## Neler yapar

| | |
| --- | --- |
| **Bilgisayarlar** | Durum, donanım ve kurulu yazılımlar. Yeni makineler yönetici onayından sonra katılır. |
| **Destek talepleri** | Kullanıcı agent'tan arıza türünü seçip bildirir veya program ister. Talep, o türe bakan kişiye kendiliğinden atanır. |
| **Uzaktan destek** | Kullanıcının izniyle ekran izleme, fare ve klavye kontrolü, bilgisayar sesi. |
| **Yazılım dağıtımı** | `.msi`, `.exe` ve `.zip` paketlerini seçilen bilgisayarlara sessizce kurar. |
| **Demirbaş envanteri** | Yazıcı, monitör, ağ cihazı; zimmet, yer, garanti ve bakım geçmişi. CSV ile içe alma. |
| **Sarf malzeme ve lisans** | Stok giriş çıkışı, alt sınır uyarısı, lisans bitişi ve kurulu sayısı. |
| **Mobil** | Telefonda talepler, bilgisayarlar ve agent onayı. HTTPS ile ana ekrana uygulama olarak kurulur. |

<table>
  <tr>
    <td width="50%"><img src="docs/ekran/bilgisayarlar.png" alt="Bilgisayar listesi ve durumları"></td>
    <td width="50%"><img src="docs/ekran/talepler.png" alt="Destek talepleri listesi"></td>
  </tr>
</table>

<table>
  <tr>
    <td width="56%"><img src="docs/ekran/demirbaslar.png" alt="Demirbaş envanteri"></td>
    <td width="26%"><img src="docs/ekran/agent.png" alt="Kullanıcının arıza bildirdiği agent penceresi"></td>
    <td width="18%"><img src="docs/ekran/mobil.png" alt="Telefonda destek talepleri"></td>
  </tr>
</table>

## Nasıl çalışır

```mermaid
flowchart LR
  A["Agent<br/>kullanıcı bilgisayarları"] -->|"HTTPS: durum, envanter, talepler"| S["BİDADYU Sunucu"]
  P["Web paneli<br/>bilgisayar ve telefon"] -->|HTTPS| S
  S --> D[("SQLite<br/>veritabanı")]
  S --> Y["Günlük yedek"]
```

| Bölüm | Teknoloji |
| --- | --- |
| Sunucu | .NET 8 Web API, EF Core, SQLite, JWT |
| Panel | React 19, TypeScript, Vite, Ant Design |
| Agent | .NET 8 Windows Forms (sistem tepsisi) |
| BİDADYU Sunucu | .NET 8 Windows Forms; sunucu, panel ve veritabanı tek uygulamada |

## Güvenlik ve süreklilik

- **Kullanıcının izni:** Ekran, kontrol ve ses için ayrı ayrı sorulur. Görüntü, ses ve basılan tuşlar kaydedilmez, mikrofon açılmaz.
- **Yetki ve kayıt:** Rollere göre yetki, hatalı denemede hesap kilidi, giriş ve uzaktan destek kaydı.
- **Agent güncelleme:** Yeni sürüm önce tek bilgisayarda denenir. Sunucuya bağlanamazsa eski sürüm çalışmaya devam eder.
- **Yedek ve taşıma:** Günlük yedek alınır. Sunucu yedekten kurulabilir veya başka bilgisayara taşınabilir; agent'lar aynı ağdaki yeni sunucuyu bulur.

## Hızlı başlangıç

1. [BİDADYU Sunucu uygulamasını derleyin](#bidadyu-sunucu-uygulaması-dockersız), açın ve **Boş sunucu kur** düğmesine basın.
2. Gösterilen şifreyle panele `admin` olarak girin; ilk girişte şifreyi değiştirmeniz istenir.
3. **Agent zip'i hazırla** düğmesiyle oluşan dosyayı bilgisayarlara dağıtın.
4. Panelde **Bilgisayarlar** sayfasından yeni bilgisayarları onaylayın.

Docker kullanmak isterseniz [Docker ile çalıştırma](#docker-ile-çalıştırma) bölümüne bakın.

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

### Personel ve arıza türleri

1. Panelde **Kullanıcılar > Kullanıcı ekle** ile personeli ekleyin; unvanını (mühendis, programcı, tekniker, teknisyen) ve yetkisini seçin. Unvan yetki vermez.
2. **Baktığı arıza türleri** bölümünden ağ, donanım, yazıcı gibi türleri işaretleyin. Bir türe birden çok kişi bakıyorsa talep, açık talebi en az olana gider.
3. Türe bakan kimse yoksa talep atanmadan bekler; sayfa eksik türleri gösterir. Hesabı kapatılan kişinin açık talepleri aynı türe bakan başka birine geçer.

Arıza türü agent 1.7.0 ve üstünde seçilir. Eski agent'lardan gelen talebin türü panelden seçilebilir.

Agent 1.9.0 ve üstü talebi gönderenin adını ve oda veya telefonunu ister, bir sonraki talep için hatırlar. Bu bilgiler talepte saklanır ve panel kullanıcılarına görünür; kurumun aydınlatma metninde belirtilmelidir.

### Program kurma hizmeti

Agent oturumdaki kullanıcının yetkisiyle çalışır; yönetici izni isteyen programları kuramaz. Bunun için bilgisayara bir kez program kurma hizmeti kurulur (agent 1.8.0 ve üstü):

- **Elle:** Saatin yanındaki agent simgesine sağ tıklayıp **Program kurma hizmetini kur** seçeneğine basın ve yönetici iznini verin.
- **Toplu:** Yönetici olarak `BIDADYUAgent.exe --hizmet-kur --sessiz` çalıştırın. Kaldırmak için `--hizmet-kaldir --sessiz`.

Hizmet `C:\Program Files\BIDADYU` klasöründen SYSTEM hesabıyla çalışır ve yalnızca kurumun kök sertifikasını taşıyan sunucudan (HTTPS) program kurar. Agent'ın ayrı bir kopyasıdır: agent güncellenince kendisi güncellenmez, yenilemek için kurma komutunu yeniden çalıştırın. Hizmeti olmayan bilgisayarlar panelde ve dağıtım onayında belirtilir.

İnen paketin özeti denetlenir. 60 dakikada bitmeyen kurulum durdurulur. Kurulum sürerken bilgisayar çevrimiçi kalır.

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

Uygulamanın hazırladığı zip'te gereken her şey vardır: `BIDADYUAgent.exe`, `server_ip.txt` (sunucunun adresi) ve `bidadyu-ca.crt` (kök sertifika). Üçü aynı klasörde durmalıdır.

Agent ilk açılışta aynı klasöre `agentSettings.json` yazar. Bu dosya bilgisayarın kimliğidir: silinirse bilgisayar yeniden onay bekler, başka bilgisayara kopyalanmamalıdır.

## Lisans ve Telif Hakkı

© 2026 **Mehmet Kaplan**. Tüm hakları saklıdır.
