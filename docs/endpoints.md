# Referensi endpoint API

Base URL pengembangan: `http://localhost:8080`. Dengan HTTPS lokal gunakan `https://layar.nontondrama.vip`, jika sertifikat dan pemetaan hosts sudah dipasang. Semua route API mengembalikan JSON; route UI `/` dan `/watch...` mengirim HTML.

Daftar ini mengikuti route yang didaftarkan dalam `src/routes/index.ts`. Bentuk data dapat berbeda atau sebagian kosong karena diambil dari markup situs upstream.

## Katalog film

| Metode | Route | Query | Deskripsi |
|---|---|---|---|
| GET | `/movies` | `page` | Film terbaru. |
| GET | `/popular/movies` | `page` | Film populer. |
| GET | `/recent-release/movies` | `page` | Film yang baru dirilis. |
| GET | `/top-rated/movies` | `page` | Film dengan rating tertinggi. |
| GET | `/movies/{id}` | — | Metadata detail film. |
| GET | `/movies/{id}/streams` | — | Sumber player film. |
| GET | `/movies/{id}/download` | — | Tautan unduhan film. |

## Katalog serial

| Metode | Route | Query | Deskripsi |
|---|---|---|---|
| GET | `/series` | `page` | Serial terbaru. |
| GET | `/popular/series` | `page` | Serial populer. |
| GET | `/recent-release/series` | `page` | Serial rilis terbaru. |
| GET | `/top-rated/series` | `page` | Serial dengan rating tertinggi. |
| GET | `/series/{id}` | — | Detail serial, musim, dan episode bila tersedia. |
| GET | `/series/{id}/streams` | `season`, `episode` | Sumber player untuk episode. Default keduanya `1`. |
| GET | `/series/{id}/downloads` | `season`, `episode` | Tautan unduhan episode. Default keduanya `1`. |

## Genre, negara, dan tahun

| Metode | Route | Query | Deskripsi |
|---|---|---|---|
| GET | `/genres` | — | Pilihan genre. |
| GET | `/genres/{genre}` | `page` | Film menurut genre. |
| GET | `/series/genre/{genre}` | `page` | Serial menurut genre. |
| GET | `/countries` | — | Pilihan negara. |
| GET | `/countries/{country}` | `page` | Film menurut negara. |
| GET | `/series/country/{country}` | `page` | Serial menurut negara. |
| GET | `/years` | — | Pilihan tahun. |
| GET | `/years/{year}` | `page` | Film menurut tahun. |
| GET | `/series/year/{year}` | `page` | Serial menurut tahun. |

Nilai `genre`, `country`, dan `year` berupa slug atau parameter yang tersedia di hasil endpoint pilihan. Untuk daftar, `page` tidak perlu disertakan pada halaman pertama; halaman berikutnya memakai `?page=2`, `?page=3`, dan seterusnya.

## Pencarian

```http
GET /search?q={judul}&kind={movies|series|all}&page={nomor}
```

- `q`: kata kunci wajib; `s` juga diterima sebagai alias.
- `kind`: `movies`, `series`, atau `all`; default `all`.
- `page`: halaman hasil; default `1`.
- Route kompatibilitas lama: `GET /search/{judul}`.

Contoh:

```http
GET /search?q=Blind&kind=all&page=1
GET /search?q=Blind&kind=movies&page=1
GET /search?q=Blind&kind=series&page=2
```

Contoh PowerShell:

```powershell
Invoke-RestMethod "http://localhost:8080/search?q=Blind&kind=all&page=1"
```

Hasil pencarian bersifat lintas tipe pada UI supaya tipe yang keliru dari upstream tidak menyembunyikan judul. Endpoint sumber tertentu mungkin menyediakan hasil campuran film dan serial.

## Bentuk respons

### Daftar katalog

Respons daftar berupa array objek. Contoh ringkas:

```json
[
  {
    "_id": "contoh-judul-2024",
    "title": "Contoh Judul (2024)",
    "type": "movie",
    "posterImg": "https://images.example/poster.jpg",
    "rating": "7.8",
    "url": "https://localhost:8080/movies/contoh-judul-2024",
    "qualityResolution": "HD",
    "genres": ["Drama", "Thriller"]
  }
]
```

Contoh hanya menjelaskan bentuk umum, bukan data upstream yang dijamin selalu tersedia. Item serial juga dapat memiliki `episode`.

### Detail

Detail film/serial mempertahankan field dasar dan dapat menambahkan `synopsis`, `releaseDate`, `duration`, `trailerUrl`, `downloadUrl`, `directors`, `casts`, dan `countries`. Serial dapat menambahkan `status`, `seasons` (`season`, `totalEpisodes`) dan daftar `episodes`.

### Stream dan download

```json
[
  { "provider": "Nama sumber", "url": "https://player.example/embed/...", "resolutions": ["720p"] }
]
```

Objek stream menyediakan `provider`, `url`, dan `resolutions`. Objek unduhan menyediakan `server`, `link`, dan `quality`. Daftar dapat kosong bila halaman sumber tidak memiliki tautan yang dapat diparsing.

## Status error dan keterbatasan

- Pencarian tanpa kata kunci mengembalikan HTTP `400` dan objek `{ "error": "..." }`.
- Jika sumber detail/daftar gagal diproses, sebagian controller mengembalikan HTTP `400` dengan `null`.
- Kegagalan fatal pada pencarian dapat mengembalikan HTTP `502` dengan objek error.
- Tidak ada jaminan stabilitas upstream, akurasi klasifikasi, poster, rating, atau tautan player/download.
- Konten video tidak disimpan maupun diproxy oleh API ini; player di-host oleh pihak ketiga.

## Contoh pengujian manual

```powershell
Invoke-RestMethod "http://localhost:8080/"
Invoke-RestMethod "http://localhost:8080/movies?page=1"
Invoke-RestMethod "http://localhost:8080/series?page=1"
Invoke-RestMethod "http://localhost:8080/search?q=Blind&kind=all"
Invoke-RestMethod "http://localhost:8080/series/blind-2022"
Invoke-RestMethod "http://localhost:8080/series/blind-2022/streams?season=1&episode=1"
```

Lihat [README.md](../README.md) untuk instalasi, Web UI, domain lokal, dan konfigurasi.
