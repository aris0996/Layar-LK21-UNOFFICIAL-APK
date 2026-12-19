# Layar — LK21 API & Web UI

Layar adalah aplikasi katalog film dan serial berbahasa Indonesia yang memakai API Node.js/Express untuk mengambil informasi dari situs sumber LK21 dan NontonDrama. Repo ini mencakup backend REST, scraper HTML, UI katalog responsif, dan halaman khusus untuk detail serta pemutaran sumber video.

> **Catatan penggunaan:** Proyek ini tidak menyimpan atau meng-host video. Metadata, gambar, tautan player, dan ketersediaannya berasal dari pihak ketiga dan dapat berubah atau tidak tersedia. Gunakan sesuai hukum dan ketentuan yang berlaku di wilayah Anda.

## Tampilan aplikasi

Screenshot berikut menampilkan UI lokal Layar di desktop dan ponsel.

| Beranda desktop | Beranda ponsel |
| --- | --- |
| ![Beranda Layar di desktop](docs/img/layar-home-desktop.png) | ![Beranda Layar di ponsel](docs/img/layar-home-mobile.png) |

| Katalog film | Katalog serial |
| --- | --- |
| ![Katalog film Layar](docs/img/layar-catalog-movies.png) | ![Katalog serial Layar](docs/img/layar-catalog-series.png) |

## Daftar isi

- [Fitur](#fitur)
- [Teknologi](#teknologi)
- [Struktur proyek](#struktur-proyek)
- [Prasyarat](#prasyarat)
- [Instalasi dan menjalankan](#instalasi-dan-menjalankan)
- [Konfigurasi](#konfigurasi)
- [Domain lokal HTTPS di Windows](#domain-lokal-https-di-windows)
- [Aplikasi Android](#aplikasi-android)
- [Aplikasi desktop Windows](#aplikasi-desktop-windows)
- [Panduan Web UI](#panduan-web-ui)
- [API](#api)
- [Alur pencarian](#alur-pencarian)
- [Format data](#format-data)
- [Troubleshooting](#troubleshooting)
- [Pengembangan dan pemeriksaan](#pengembangan-dan-pemeriksaan)
- [Lisensi dan atribusi](#lisensi-dan-atribusi)

## Fitur

- Katalog ringkas dengan tab film dan serial, urutan terbaru/populer/rilis/rating, serta filter genre, negara, dan tahun.
- Pencarian katalog lintas film dan serial dengan paginasi.
- Kartu hasil dengan poster, rating, tipe, dan metadata ringkas; dialog detail menyediakan sinopsis dan tautan ke halaman nonton.
- Halaman **Nonton** terpisah dengan pencarian judul, pilihan musim/episode, pilihan sumber stream, frame player, dan pencarian tautan unduhan.
- REST API untuk daftar, detail, kategori, stream, unduhan, dan pencarian.
- HTTPS opsional untuk pengembangan lokal; sertifikat dibaca dari folder `.cert` atau lokasi yang ditentukan melalui environment.
- Aplikasi Android dan desktop Windows berbasis Rust tersedia melalui aset GitHub Release.

## Teknologi

- Node.js dan TypeScript
- Express, Axios, Cheerio
- HTML, CSS, dan JavaScript tanpa framework untuk Web UI

## Struktur proyek

```text
src/
  controllers/     Logika route API dan pengambilan data sumber
  routes/          Pemetaan URL API ke controller
  scrapers/        Parsing HTML sumber menjadi objek API
  json/            Daftar statis genre
  index.ts         Bootstrap HTTP dan HTTPS
  server.ts        Konfigurasi Express, static UI, middleware
  types.ts         Tipe respons API
public/
  index.html       Halaman katalog
  app.js           Interaksi katalog, filter, pencarian, detail
  watch.html       Halaman ruang tontonan
  watch.js         Pemutar, sumber, musim/episode, unduhan
  styles.css       Gaya katalog dan ruang tontonan
docs/
  endpoints.md     Referensi route API
  local-https.md   Panduan domain lokal HTTPS
scripts/           Skrip setup lokal
.cert/             Sertifikat pengembangan lokal (jangan dibagikan)
```

## Prasyarat

- Node.js versi LTS yang didukung dan npm.
- Akses jaringan ke domain sumber yang ditentukan di `.env`.
- Untuk HTTPS lokal: sertifikat pengembangan dan hak administrator Windows saat mengubah file `hosts`.

## Instalasi dan menjalankan

Di PowerShell, buka folder proyek:

```powershell
cd path\to\lk21-api
npm install
Copy-Item .env.example .env
```

Isi nilai `.env`, lalu compile dan jalankan:

```powershell
npm run build
npm start
```

Secara default, server API dan UI berjalan di `http://localhost:8080`. Buka alamat itu di browser. Untuk pengembangan dengan compile otomatis dan restart proses, gunakan `npm run serve`.

`npm start` menjalankan hasil compile pada `dist/`. Jalankan ulang `npm run build` setelah mengubah TypeScript. Berkas di `public/` disajikan langsung sehingga perubahan UI statis biasanya cukup dengan refresh browser.

## Konfigurasi

| Variabel | Wajib | Default/perilaku | Keterangan |
|---|---:|---|---|
| `NODE_ENV` | Tidak | `development` di contoh | Mode aplikasi. |
| `PORT` | Tidak | `8080` | Port HTTP. |
| `HTTPS_PORT` | Tidak | `443` | Port HTTPS opsional. |
| `HTTPS_KEY` | Tidak | `.cert/layar-local.key` | Path private key TLS. |
| `HTTPS_CERT` | Tidak | `.cert/layar-local.crt` | Path sertifikat TLS. |
| `LK21_URL` | Ya | contoh `.env.example` | Base URL untuk katalog film dan beberapa kategori. |
| `ND_URL` | Ya | contoh `.env.example` | Base URL untuk katalog serial, detail episode, dan stream serial. |
| `DL_URL` | Tidak/legacy | contoh `.env.example` | Variabel kompatibilitas; route download memakai URL dari `LK21_URL`/`ND_URL`. |
| `SEARCH_INDEX_PAGES` | Tidak | `24` | Jumlah halaman indeks katalog yang dapat dipindai sebagai fallback pencarian. Indeks disimpan sementara di memori selama 10 menit. |

Domain sumber dapat berubah, membatasi request, atau memblokir scraper. Pastikan base URL bisa diakses dari mesin yang menjalankan server. Jangan menyimpan private key atau `.env` di repositori publik.

## Domain lokal HTTPS di Windows

Sertifikat lokal diperlukan karena sebagian sumber player menolak pemuatan iframe dari HTTP. Panduan rinci ada di [docs/local-https.md](docs/local-https.md).

Konfigurasi proyek yang sudah memiliki sertifikat `.cert/layar-local.key` dan `.cert/layar-local.crt` dapat dijalankan di port HTTPS:

```powershell
npm run build
npm start
```

Jika `HTTPS_PORT` tidak ditetapkan, listener memakai port `443`. Skrip `scripts/setup-local-hosts.ps1` perlu dijalankan dari PowerShell **Run as Administrator**. Jika kebijakan eksekusi PowerShell memblokir skrip, jalankan perintah sementara tanpa mengubah kebijakan global:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\setup-local-hosts.ps1"
```

Setelah DNS cache diperbarui, buka `https://layar.nontondrama.vip`. Jangan arahkan domain sumber `tv1.nontondrama.vip` ke `127.0.0.1`; backend perlu mengakses host tersebut sebagai upstream.

## Aplikasi Android

Proyek Android berada di `layar-android/`. Aplikasi memakai WebView untuk menampilkan UI dari aset `public/` yang dibundel ke APK dan memberi UI origin virtual `https://layar.nontondrama.vip`. API katalog dijalankan langsung di perangkat melalui scraper Kotlin/Jsoup, sehingga aplikasi tidak memerlukan server Node.js yang berjalan di komputer atau sertifikat domain lokal. Akses internet tetap dibutuhkan untuk mengambil katalog dan membuka sumber player pihak ketiga.

Bangun APK debug dari PowerShell:

```powershell
cd ".\layar-android"
.\gradlew.bat assembleDebug
```

APK berada di `layar-android/app/build/outputs/apk/debug/app-debug.apk`. WebView menangani player layar penuh dan menyesuaikan inset status bar/notch serta navigasi Android. UI ponsel memakai header, filter, dan kartu katalog yang lebih ringkas.

Scraper Android mengikuti klasifikasi eksplisit hasil pencarian dan mencoba sumber alternatif saat halaman detail salah mengarahkan: detail film dapat dilanjutkan dari sumber serial, begitu pula sebaliknya. Tipe detail aktual dipakai untuk menentukan rute nonton dan unduhan. Ketersediaan metadata maupun player tetap bergantung pada situs sumber.

APK release tersedia pada bagian **Assets** di [GitHub Releases](https://github.com/aris0996/Layar-LK21-UNOFFICIAL-APK/releases). APK ditandatangani untuk instalasi langsung di Android. Simpan signing key lokal agar kompatibel saat memperbarui aplikasi.

## Aplikasi desktop Windows

Bagian **Assets** release menyediakan paket ZIP dan satu file portable EXE. EXE tidak menampilkan wizard instalasi: saat dibuka, ia mengekstrak komponen ke folder sementara, langsung membuka aplikasi, lalu membersihkan folder tersebut setelah aplikasi ditutup. Alternatif ZIP dapat diekstrak manual, lalu jalankan `Layar.exe`. Keduanya menyertakan Node.js, backend, dan Web UI. Microsoft Edge WebView2 Runtime serta koneksi internet diperlukan. Aplikasi memakai API lokal di `127.0.0.1:8080` dan tidak memerlukan perubahan file `hosts` atau sertifikat lokal.

## Panduan Web UI

### Katalog

1. Buka root aplikasi (`/`).
2. Pilih tab **Film** atau **Serial**.
3. Pilih feed Terbaru, Populer, Rilis baru, atau Rating tertinggi.
4. Terapkan filter genre, negara, atau tahun bila diperlukan.
5. Cari lewat kotak pencarian. Pencarian bersifat lintas tipe supaya film yang salah diklasifikasikan sumber tetap bisa ditemukan.
6. Pilih kartu untuk membuka detail, lalu **Buka halaman nonton**.

Filter katalog biasa mengikuti endpoint dan klasifikasi sumber. Pencarian menampilkan tipe dari API pencarian; klasifikasi sumber dapat keliru sehingga pengecualian spesifik dapat dipetakan di controller.

### Ruang nonton

- `/watch` membuka pencarian/pemilih judul.
- `/watch/movies/{id}` membuka detail dan player film.
- `/watch/series/{id}` membuka detail serial dan kontrol musim/episode.
- Tombol **Buka player sumber** membuka URL player langsung di tab baru jika iframe gagal.
- Sumber video adalah embed pihak ketiga. Iframe dapat ditolak oleh kebijakan sumber, pemblokir iklan, DNS, sertifikat, atau browser; UI menyediakan pesan dan tautan langsung sebagai fallback.

## API

Semua route API menggunakan JSON. Untuk endpoint daftar, `page` adalah query parameter dan halaman pertama digunakan bila tidak disertakan. Detail route, contoh respons, serta parameter lengkap ada di [docs/endpoints.md](docs/endpoints.md).

| Metode dan route | Kegunaan |
|---|---|
| `GET /` | Informasi API dan base URL sumber. |
| `GET /movies`, `/popular/movies`, `/recent-release/movies`, `/top-rated/movies` | Katalog film. |
| `GET /movies/{id}` | Detail film. |
| `GET /movies/{id}/streams`, `GET /movies/{id}/download` | Sumber player atau unduhan film. |
| `GET /series`, `/popular/series`, `/recent-release/series`, `/top-rated/series` | Katalog serial. |
| `GET /series/{id}` | Detail serial dan informasi episode. |
| `GET /series/{id}/streams?season=1&episode=1` | Sumber player serial. Musim dan episode default ke `1`. |
| `GET /series/{id}/downloads?season=1&episode=1` | Tautan unduhan episode. |
| `GET /search?q=blind&kind=all&page=1` | Pencarian film dan serial. `kind` dapat berupa `movies`, `series`, atau `all`. |
| `GET /genres`, `/genres/{genre}` | Daftar genre atau film menurut genre. |
| `GET /countries`, `/countries/{country}` | Daftar negara atau film menurut negara. |
| `GET /years`, `/years/{year}` | Daftar tahun atau film menurut tahun. |
| `GET /series/genre/{genre}`, `/series/country/{country}`, `/series/year/{year}` | Serial menurut genre, negara, atau tahun. |

### Contoh request

```powershell
Invoke-RestMethod "http://localhost:8080/search?q=Blind&kind=all&page=1"
Invoke-RestMethod "http://localhost:8080/movies?page=2"
Invoke-RestMethod "http://localhost:8080/series/blind-2022/streams?season=1&episode=1"
```

Ganti origin dengan host lokal HTTPS atau host deployment. `GET /search/{title}` tetap tersedia untuk kompatibilitas; format baru yang direkomendasikan adalah `/search?q=...`.

## Alur pencarian

Pencarian menerima `q` (atau alias `s`), `kind`, dan `page`. Backend membaca URL endpoint pencarian dari atribut `data-search_url` halaman sumber lalu meminta JSON pencarian. Jika tidak ada hasil langsung, backend memindai indeks katalog hingga `SEARCH_INDEX_PAGES` per tipe, mencocokkan kata secara tidak peka huruf besar/kecil dan aksen, lalu memakai cache memori 10 menit.

Situs sumber dapat mengubah markup/API atau menerapkan Cloudflare. Dalam kondisi tersebut, pencarian langsung dapat kosong dan fallback indeks hanya bisa menemukan judul di halaman katalog yang berhasil diambil. Paginasi sumber mengikuti halaman JSON sumber; fallback indeks dipaginasi oleh API lokal.

## Format data

Field yang umum pada objek katalog:

| Field | Bentuk | Keterangan |
|---|---|---|
| `_id` | string | Slug sumber yang dipakai untuk URL detail lokal. |
| `title` | string | Judul sebagaimana diparsing dari sumber. |
| `type` | `movie` atau `series` | Klasifikasi tipe; bisa mengikuti label sumber yang tidak selalu akurat. |
| `posterImg` | string URL | Poster; mungkin kosong atau tidak tersedia. |
| `rating` | string/angka | Rating dari sumber jika tersedia. |
| `url` | string URL | URL detail yang dirakit scraper. |
| `genres` | string[] | Genre yang berhasil diparsing. |

Objek detail menambahkan sinopsis, tanggal/tahun rilis, durasi, pemeran, sutradara, negara, trailer, dan status sesuai tipe. Item serial juga dapat memiliki `episode`, `seasons`, serta daftar episode. Objek stream memiliki `provider`, `url`, dan `resolutions`; objek unduhan memiliki `server`, `link`, dan `quality`. Markup upstream bervariasi, jadi tidak semua field selalu ada atau terisi.

## Troubleshooting

### Halaman tidak terbuka

- Pastikan proses `npm start` masih berjalan dan port `8080`/`443` tidak dipakai program lain.
- Untuk domain lokal, periksa baris `127.0.0.1 layar.nontondrama.vip` di file Windows `hosts`, lalu jalankan `ipconfig /flushdns`.
- Pastikan sertifikat cocok dengan domain dan sertifikat root lokal dipercaya browser.

### Pencarian kosong atau judul tidak muncul

- Periksa `LK21_URL` dan `ND_URL`, lalu buka base URL tersebut dari mesin server.
- Sumber dapat menampilkan hasil melalui JavaScript atau menolak request server; coba ulang, atau naikkan `SEARCH_INDEX_PAGES` untuk memperluas fallback dengan biaya request/waktu lebih besar.
- Pastikan `tv1.nontondrama.vip` tidak dipetakan ke localhost di `hosts`. Hanya domain UI lokal yang dipetakan ke loopback.
- Hasil pencarian menggabungkan tipe; tab Film/Serial tidak mengecilkan hasil pencarian lintas tipe.

### Player tidak tampil

- Gunakan halaman melalui HTTPS, bukan HTTP.
- Coba **Buka player sumber** jika pemilik iframe menolak embed.
- Pemutaran bergantung pada situs pihak ketiga, browser, jaringan, dan ketersediaan stream; API ini tidak menyediakan file video.

### Build gagal

```powershell
npm install
npm run build
```

Pastikan versi Node.js sesuai dengan dependency dan baca pesan TypeScript pertama yang dilaporkan.

## Pengembangan dan pemeriksaan

```powershell
npm run build   # compile TypeScript ke dist/
npm start       # jalankan hasil compile
npm run serve   # mode pengembangan: watch TypeScript + nodemon
```

`npm run format` menjalankan Prettier pada repo. Periksa diff sebelum memakai perintah ini karena dapat mengubah banyak file. Periksa endpoint contoh dengan browser atau `Invoke-RestMethod`; hasil upstream dapat berubah sewaktu-waktu.

## Lisensi dan atribusi

Kode dasar menggunakan lisensi MIT; lihat [LICENSE](LICENSE). Proyek ini tidak resmi dan tidak berafiliasi dengan situs sumber. Hormati ketentuan, hak cipta, dan aturan yang berlaku.
