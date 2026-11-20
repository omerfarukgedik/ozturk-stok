# Öztürk Stok

Öztürk Ambalaj (Kozan) için stok takip, hızlı satış ve cari hesap uygulaması. Dükkandaki Windows bilgisayarda çalışır, telefon dükkan Wi-Fi'ından bağlanır. Bulut veya aylık ücret yok.

**Özellikler**

- Hızlı satış: USB okuyucu, telefon kamerası veya ürün adıyla ekleme. `12*barkod` ile adet. Nakit, kart ve veresiye. 80 mm termal bilgi fişi (KDV dökümü, fiş no barkodu).
- Mal girişi: tedarikçi, adet, alış ve satış fiyatı (kağıttaki "5x30-60" düzeni). Stok ve fiyatlar güncellenir, tedarikçi borcu tutulur.
- Ürünler: azalan, fiyatsız, barkodsuz filtreleri, stok hareket geçmişi, sayım/fire düzeltmesi, Excel'e (CSV) aktarma.
- Okut / sayım (telefon): stok sor, hızlı mal girişi, raf sayımı.
- Fişler: yeniden yazdırma, kısmi iade, iptal. Fişin barkodu okutulunca fiş açılır.
- Cari: müşteri veresiyesi ve tedarikçi borçları, ekstre, tahsilat ve ödeme.
- Günlük otomatik yedek (son 30 gün), PIN ile giriş, cihazlar arası canlı güncelleme.

Kurulum için [KURULUM.md](KURULUM.md). Geliştirme notları için [CLAUDE.md](CLAUDE.md).

```bash
bun install
bun run dev        # http://localhost:5173
bun test
bun run build:win  # dist/OzturkStok-1.0.0.zip (tek exe, arayüz içinde)
```

Gedik Labs · labs.gedik.dev
