# QR Scanner Hotspot

Pemindai QR Code voucher hotspot MikroTik (terinspirasi dari `laksa19.github.io/myqr`) dengan **animasi laser scan** dan **deteksi otomatis** saat kamera diarahkan ke QR Code.

## Fitur
- **Otomatis Scan:** Kamera langsung aktif dan memindai QR Code tanpa perlu menekan tombol scan.
- **Animasi Scan:** Bingkai sudut menyala dan garis laser scan bergerak naik-turun, ditambah efek suara *beep* saat QR terbaca.
- **Auto-Login Hotspot:** Jika QR berisi tautan login MikroTik (`http://...` atau `https://...`), halaman otomatis mengalihkan ke tautan tersebut.
- **Kontrol Lengkap:** Ganti kamera depan/belakang, tombol senter (*torch*), scan dari gambar galeri, dan tombol kembali ke halaman login.
- **Hybrid Decoder:** Menggunakan `BarcodeDetector` bawaan browser (cepat & bekerja offline) dengan fallback `jsQR`.

## Integrasi ke MikroTik Hotspot

1. **Tambahkan tombol di `login.html` hotspot MikroTik:**
   ```html
   <button type="button" onclick="window.location='https://DOMAIN-ANDA/'">Scan QR Code</button>
   ```

2. **Tambahkan domain ke Walled Garden MikroTik** (via Terminal WinBox) agar bisa diakses sebelum login:
   ```mikrotik
   /ip hotspot walled-garden ip
   add action=accept comment="Hotspot QR Scanner" disabled=no dst-host=DOMAIN-ANDA
   ```
   > Jika memakai fallback `jsQR` untuk browser lama (seperti iOS Safari), tambahkan juga `cdn.jsdelivr.net` ke walled-garden atau unduh `jsQR.min.js` ke folder proyek.

3. Pastikan **HTTPS** aktif (misalnya melalui GitHub Pages) karena browser mewajibkan HTTPS untuk mengakses kamera.
