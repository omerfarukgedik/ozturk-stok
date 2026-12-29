# Öztürk Stok · Kurulum (Windows)

Uygulama dükkandaki Windows bilgisayarda çalışır. Veriler o bilgisayarda durur, internet gerekmez. Telefon dükkanın Wi-Fi'ına bağlıyken aynı verilere ulaşır.

**Gerekenler:** Windows 10 veya 11 (64 bit), Microsoft Edge (Windows'ta hazır gelir), USB barkod okuyucu, isteğe bağlı 80 mm termal fiş yazıcısı.

---

## 1. Dosyaları yerleştirin

1. GitHub'daki sürüm sayfasından (Releases) `OzturkStok-….zip` dosyasını indirip açın.
2. İçindeki `OzturkStok` klasörünü `C:\OzturkStok` olarak kopyalayın. Masaüstüne ya da İndirilenler'e koymayın.

Klasörde şunlar olmalı: `bun.exe`, `app.js`, `public\`, `seed\`, `ozturk.ico`, bu dosya. `bun.exe` programı çalıştıran, imzalı hazır bir yazılımdır.

**1.0.2 veya daha eskisinden geçiyorsanız:** Görev Yöneticisi'nden `ozturk-stok.exe`'yi kapatın, yeni dosyaları aynı klasöre kopyalayın (`data\` klasörüne dokunmayın), eski `ozturk-stok.exe` ve `baslangica-ekle.bat` dosyalarını ve eski masaüstü kısayolunu silin. Sonra 2. adımdaki kısayolları oluşturun.

## 2. Kısayolları oluşturun

**Masaüstü kısayolu:**

1. Masaüstünde boş yere sağ tıklayın → **Yeni → Kısayol**.
2. Konum kutusuna şunu yapıştırın:

   ```
   C:\OzturkStok\bun.exe C:\OzturkStok\app.js
   ```

3. **İleri** deyin, ad olarak `Ozturk Stok` yazıp **Son** deyin.
4. İsterseniz simge: kısayola sağ tıklayın → **Özellikler → Simge Değiştir** → `C:\OzturkStok\ozturk.ico`.

**Bilgisayar açılınca kendiliğinden başlasın (telefon için önerilir):**

1. **Windows + R** tuşlarına basın, `shell:startup` yazıp Enter'a basın.
2. Açılan klasörde aynı şekilde bir kısayol daha oluşturun, konum olarak şunu yazın. Eski sürümden kalan `Ozturk Stok` kısayolu varsa önce onu silin.

   ```
   C:\OzturkStok\bun.exe C:\OzturkStok\app.js --no-open
   ```

## 3. İlk açılış

1. Masaüstündeki **Ozturk Stok** simgesine çift tıklayın. Edge, uygulama penceresi olarak açılır.
2. Windows Güvenlik Duvarı izin isterse **"Özel ağlar"** kutusunu işaretleyip **İzin ver** deyin. Telefon bağlantısı buna bağlı.
3. 4-8 haneli bir **PIN** belirleyin (iki kez girilir). Her yeni cihazda bu PIN sorulur.
4. **Ayarlar** bölümünde fiş bilgilerini doldurun: dükkan adı, adres, telefon, vergi dairesi/no.

İlk açılışta, kağıt fişlerden çıkarılan yaklaşık 80 ürün listeye yüklenir. Stokları 0'dır, barkodları yoktur:

- Adı sonunda **?** olanlar el yazısından tam okunamadı. Ürünler ekranından düzeltin.
- **Barkod bağlama:** Bir ürünü ilk okuttuğunuzda "Barkod tanınmadı" penceresi çıkar. Listeden ürünü seçip **Bağla** deyin. Bundan sonra o barkod hep o ürünü getirir.
- **Açılış stoğu:** Telefonda **Okut → Sayım** moduyla rafları dolaşıp her ürünü okutun ve adedini yazın.

## 4. Telefon bağlantısı

1. Telefonu dükkanın Wi-Fi'ına bağlayın.
2. Bilgisayarda **Ayarlar → Telefon bağlantısı** bölümündeki QR'ı telefonla okutun.
3. Açılan sayfada PIN'i girin, sonra tarayıcı menüsünden **"Ana ekrana ekle"** deyin.

**Bilgisayarın adresi sabit kalsın:** Modemin arayüzünde (çoğunlukla `192.168.1.1`) "DHCP rezervasyonu / Statik IP" bölümünden bu bilgisayara sabit bir adres verin. Yoksa modem yeniden başlayınca adres değişebilir, telefondaki kısayol açılmaz.

### Telefon kamerasıyla okutma (HTTPS kurulumu)

Telefon tarayıcıları kamerayı sadece güvenli (`https://`) adreslerde açar. Bunun için bir kerelik sertifika kurulumu gerekir. Kurulumdan önce de telefonda liste, stok sorma ve satış çalışır; bunlarda barkodu elle yazarsınız.

1. `mkcert` programını resmi sayfasından indirin: github.com/FiloSottile/mkcert/releases. Dosya adı `mkcert-v…-windows-amd64.exe`. `C:\OzturkStok` içine `mkcert.exe` adıyla koyun.
2. `C:\OzturkStok` klasöründe adres çubuğuna `cmd` yazıp Enter'a basın. Açılan pencerede sırayla çalıştırın (`192.168.1.50` yerine Ayarlar'da görünen kendi IP adresinizi yazın):

   ```
   mkdir certs
   mkcert -install
   mkcert -cert-file certs\cert.pem -key-file certs\key.pem localhost 127.0.0.1 192.168.1.50
   mkcert -CAROOT
   ```

3. Son komutun gösterdiği klasördeki `rootCA.pem` dosyasını telefona gönderin (USB, e-posta vb.).
4. Telefonda: **Ayarlar → Güvenlik → Şifreleme ve kimlik bilgileri → Sertifika yükle → CA sertifikası** yolundan `rootCA.pem` dosyasını seçin. Menü adları markaya göre biraz değişebilir.
5. Bilgisayarı yeniden başlatın (ya da Görev Yöneticisi'nden `bun.exe`'yi kapatıp kısayolla tekrar açın).
6. Telefonda artık `https://192.168.1.50:3443` adresini kullanın. Ayarlar'daki QR kendiliğinden bu adresi gösterir.

## 5. Termal fiş yazıcısı

1. Yazıcının Windows sürücüsünü kurun, kağıt genişliğini **80 mm** seçin.
2. **Ayarlar → Yazıcılar** bölümünde termal yazıcıyı **varsayılan yazıcı** yapın.
3. Uygulama masaüstü kısayoluyla açıldığında fişi yazdırma penceresi göstermeden varsayılan yazıcıya basar. Bu yüzden uygulamayı her zaman bu kısayoldan açın.
4. Uygulamada **Ayarlar → "Satış bitince fişi otomatik yazdır"** işaretli olsun.

## 6. Günlük kullanım

| Ne | Nerede | Kısayol |
|---|---|---|
| Satış | Hızlı satış: okut, tutarı al, **F9** | F4 ekranı açar, F2 barkod kutusuna döner |
| Aynı üründen çok adet | Barkod kutusuna `12*` yazıp okutun | |
| Mal geldi | Mal girişi: tedarikçiyi seç, okut, adet/alış/satış, **Stoğa ekle** | |
| Veresiye | Satışta **Veresiye** ve müşteri seçin | |
| Tahsilat / tedarikçiye ödeme | Cari hesaplar → kişi → **Tahsilat / Ödeme gir** | |
| İade / yanlış fiş | Fişler → fiş (ya da fişin barkodunu okutun) → **İade al / İptal et** | |
| Sayım | Telefonda Okut → **Sayım** | |
| Toplu ürün / fiyat | Ürünler → **İçe aktar** → CSV dosyası: yenileri ekler, var olanların fiyatını günceller. Kaydetmeden önce listeyi gösterir, stoğa dokunmaz | |

## 7. Yedekler

- Uygulama **her gün otomatik yedek** alır: `Belgeler\OzturkYedek\`. Son 30 yedek tutulur.
- Bilgisayar bozulursa veri kaybolmasın diye **haftada bir bu klasörü USB belleğe kopyalayın.** Ayarlar → Yedekler → **İndir** ile de tek dosya alabilirsiniz.

**Yedekten geri dönmek için:**

1. Görev Yöneticisi'nden `bun.exe`'yi sonlandırın.
2. `C:\OzturkStok\data\` içindeki `ozturk.db`, `ozturk.db-wal` ve `ozturk.db-shm` dosyalarını başka bir yere taşıyın.
3. Yedek dosyasını (örn. `ozturk-2026-11-20_090000.db`) `C:\OzturkStok\data\ozturk.db` adıyla kopyalayın.
4. Uygulamayı kısayoldan tekrar açın.

## 8. Güncelleme

Görev Yöneticisi'nden `bun.exe`'yi kapatın, yeni zip'in içindekileri `C:\OzturkStok` üzerine kopyalayın. **`data\` klasörüne dokunmayın**, tüm kayıtlar orada.

## Sorun giderme

- **Telefon bağlanamıyor:** Telefon dükkan Wi-Fi'ında mı? Bilgisayarın IP adresi değişmiş olabilir (Ayarlar'da güncel adres yazar). Güvenlik Duvarı'nda `bun.exe` için "Özel ağ" izni açık mı?
- **Kamera açılmıyor:** Adres `https://` ile mi başlıyor? Değilse 4. adımdaki sertifika kurulumunu yapın.
- **Fiş yazdırma penceresi çıkıyor:** Uygulamayı masaüstündeki kısayoldan açın. Açık başka bir Edge penceresinden açılırsa pencere çıkabilir.
- **Kısayola tıklayınca hiçbir şey olmuyor:**
  1. Birkaç saniye bekleyin; ilk açılış 5-10 saniye sürebilir. Uygulama açılamazsa hata mesajı ekrana gelir.
  2. `C:\OzturkStok\data\log.txt` var mı? Yoksa program hiç çalışmamıştır. Kısayoldaki yolu kontrol edin, sonra **Windows Güvenliği → Koruma geçmişi**'ne bakın.
  3. `log.txt` varsa son satırları uygulamayı yapan kişiye gönderin.
- **"Akıllı Uygulama Denetimi engelledi":** Bu özellik imzasız programları engeller. Tek dosyalık `ozturk-stok.exe` imzasızdır, zip'teki paketi kullanın. 4. adımdaki `mkcert.exe` de engellenebilir.
- **Kayıt defteri:** Açılış adımları ve hatalar `C:\OzturkStok\data\log.txt` dosyasına yazılır.

---

Gedik Labs · labs.gedik.dev
