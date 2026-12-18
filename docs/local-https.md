# HTTPS dan domain lokal di Windows

Panduan ini ditujukan untuk penggunaan pengembangan pada komputer sendiri. Domain lokal hanya berlaku pada komputer yang mengubah file `hosts`; ini bukan domain publik dan tidak membuat situs dapat diakses dari internet.

## Cara kerja

- `scripts/setup-local-hosts.ps1` menambahkan `127.0.0.1 layar.nontondrama.vip` ke file hosts.
- Skrip juga membuang mapping lokal `tv1.nontondrama.vip`, karena itu adalah upstream yang harus tetap mengarah ke server DNS sebenarnya.
- Express melayani UI dan API lewat HTTP pada `PORT` (default `8080`).
- Jika file key dan sertifikat ditemukan, `src/index.ts` juga membuat listener HTTPS pada `HTTPS_PORT` (default `443`).
- Lokasi default sertifikat adalah `.cert/layar-local.key` dan `.cert/layar-local.crt`. Alternatifnya, tentukan `HTTPS_KEY` dan `HTTPS_CERT` di `.env`.

## Persiapan sertifikat

Sertifikat harus memiliki Subject Alternative Name (SAN) untuk `layar.nontondrama.vip`. File key adalah private key: jangan kirim, commit, atau unggah ke repositori. Jika sertifikat dibuat dengan alat lokal seperti `mkcert`, pasang CA pengembang ke trust store Windows/browser sesuai instruksi alat tersebut. Sertifikat self-signed yang tidak dipercaya akan memunculkan peringatan browser.

Jika folder `.cert` belum berisi dua file default, sediakan sertifikat yang valid atau atur path melalui `.env`:

```dotenv
HTTPS_PORT=443
HTTPS_KEY=C:/path/aman/layar-local.key
HTTPS_CERT=C:/path/aman/layar-local.crt
```

Jangan letakkan path yang berisi rahasia di repo publik.

## Tambahkan domain lokal

1. Buka PowerShell dengan **Run as Administrator**.
2. Pindah ke direktori proyek.
3. Jalankan skrip:

```powershell
Set-Location "path\to\lk21-api"
.\scripts\setup-local-hosts.ps1
```

Jika execution policy menolak skrip, jalankan hanya untuk proses PowerShell tersebut:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\setup-local-hosts.ps1"
```

Skrip melakukan perubahan hosts yang sama; flag `Bypass` di atas tidak mengubah kebijakan execution policy global.

Periksa mapping dan bersihkan cache DNS:

```powershell
ipconfig /flushdns
ping layar.nontondrama.vip
```

Alamat ping seharusnya `127.0.0.1`. Periksa bahwa hosts tidak memetakan domain upstream:

```powershell
Get-Content "$env:SystemRoot\System32\drivers\etc\hosts" | Select-String "layar.nontondrama.vip|tv1.nontondrama.vip"
```

Baris domain UI lokal harus menunjuk ke `127.0.0.1`; baris yang memetakan `tv1.nontondrama.vip` ke loopback harus dihapus agar API bisa mengakses sumber.

## Jalankan server

Di direktori proyek:

```powershell
npm install
npm run build
npm start
```

Buka:

- UI dan API HTTP: `http://localhost:8080`
- UI dan API HTTPS: `https://layar.nontondrama.vip`

Jika port `443` sudah dipakai, tentukan port HTTPS lain seperti `HTTPS_PORT=8443`, lalu buka `https://layar.nontondrama.vip:8443`. Jika berkas sertifikat tidak ditemukan, aplikasi hanya menyalakan HTTP.

## Pemeriksaan

- Pastikan listener muncul pada port yang dipilih: `netstat -ano | findstr ":443 :8080"`.
- Buka root UI dan endpoint JSON, misalnya `https://layar.nontondrama.vip/search?q=Blind&kind=all`.
- Jika browser memberi error TLS, pastikan sertifikat terpercaya dan SAN cocok dengan nama domain.
- Jika player tidak bisa berada di iframe, buka tautan **Buka player sumber**; sebagian penyedia memang melarang embed.

## Hapus mapping hosts

Dari PowerShell Administrator, edit file hosts sebagai Administrator dan hapus baris:

```text
127.0.0.1 layar.nontondrama.vip
```

Lalu jalankan `ipconfig /flushdns`. Jangan menghapus record DNS publik; perubahan ini hanya menghapus override lokal.
