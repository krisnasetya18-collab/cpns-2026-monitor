# CPNS 2026 Monitor

Aplikasi web/PWA untuk memantau formasi resmi CPNS 2026 (SSCASN BKN) dan statistik pelamar/submit per instansi (rilis BKN `@bkngoidofficial`) dalam satu tempat. Mobile-first, tema terang, bisa dipasang dan dibuka offline.

URL produksi (diperbarui otomatis oleh GitHub Actions): https://krisnasetya18-collab.github.io/cpns-2026-monitor/

URL cadangan (Freebuff Sites, deploy manual): https://cpns-2026-monitor-jupcmr.freebuff.site

Repo: https://github.com/krisnasetya18-collab/cpns-2026-monitor

## Isi data

Semua data ada di `public/data/` dan dibaca langsung oleh situs (tidak ada backend):

| Berkas | Isi | Cara diperbarui |
| --- | --- | --- |
| `formasi.json` | 28.683 baris formasi resmi event "Seleksi CASN Nasional 2026" | Otomatis oleh `scripts/sync.mjs` dari endpoint publik portal SSCASN BKN (`api-rekrutmen.bkn.go.id/portal/api/spf/<event_id>`) |
| `formasi-ringkas.json` | Ringkasan jumlah formasi per instansi | Otomatis, bersamaan dengan `formasi.json` |
| `releases/applicants-releases.json` | Snapshot statistik pelamar per instansi hasil salin dari rilis BKN | Manual / lewat `scripts/add-snapshot.mjs` |
| `applicants.json` | Statistik terbaru + persentase + perubahan | Otomatis dari berkas rilis |
| `history.json` | Riwayat snapshot untuk grafik tren | Otomatis dari berkas rilis |
| `instansi.json`, `profil.json` | Daftar 24 instansi, portal resmi, jadwal 27 tahap, catatan sumber | Manual |

Data formasi yang tayang di SSCASN per 20 Desember 2026: **142.954 kebutuhan, 23 instansi** (28.683 baris). Total resmi nasional 24 instansi: **154.052 formasi**. Kemenpora belum merilis formasi di SSCASN (selisih 11.098) dan belum ada di infografik statistik pelamar BKN.

Jadwal: pendaftaran diperpanjang 6 hari menjadi **27 November – 27 Desember 2026 pukul 23.59 WIB** (Surat Kepala BKN Nomor 9002/B-KS.04.01/SD/K/2026 tanggal 21 Desember 2026). Tahap lain tidak berubah.

Penjelajah formasi punya filter instansi, **jurusan / program studi**, jenjang, provinsi, jenis formasi, lokasi, dan nama jabatan. Filter jurusan mencocokkan kata kunci dengan daftar program studi di tiap formasi (contoh: `akuntansi`, `manajemen informatika`).

Menu **Formasi** menampilkan jumlah pelamar: resmi per instansi (rilis BKN) saat instansi dipilih di filter, dan **estimasi** pelamar tiap formasi (pelamar instansi ÷ jumlah kursi instansi × kebutuhan formasi) di kartu dan detail formasi. BKN belum merilis angka pelamar per jabatan, jadi angka per formasi selalu ditandai "estimasi".

Menu **Instansi** menampilkan logo resmi tiap instansi (`public/logos/<key>.png`, diambil dari thumbnail Wikimedia Commons pada halaman Wikipedia Indonesia instansi terkait) di daftar dan halaman detail. Kalau berkas logo belum ada, gambar otomatis disembunyikan dan hanya nama instansi yang tampil.

Pencarian formasi memakai tombol **Cari formasi** (atau Enter di kolom teks). Saat tombol ditekan, area hasil menampilkan status "Mencari formasi…" sebentar sebelum hasil muncul. Tombol reset filter berupa ikon. Teks antarmuka di semua menu dibuat ringkas; tombol yang maknanya sudah jelas memakai ikon (pasang app, statistik instansi, detail instansi, buka portal).

## Perintah

```bash
npm install
npm run dev       # server pengembangan di http://localhost:3000
npm run build     # build ke dist/
npm run sync      # ambil formasi SSCASN + bangun ulang statistik pelamar
npm run sync:offline  # hanya bangun ulang statistik dari berkas rilis
```

## Menambah snapshot pelamar baru

Rilis BKN berupa infografik di Instagram/X dan tidak bisa diambil otomatis tanpa login. Kalau BKN merilis angka baru:

1. Salin angka nasional dan per instansi dari infografik BKN `@bkngoidofficial` (atau pemberitaan yang mengutipnya) ke satu berkas JSON:

   ```json
   {
     "waktuData": "2026-12-21T12:30:00+07:00",
     "waktuLabel": "21 Desember 2026, 12.30 WIB",
     "sumber": { "nama": "BKN @bkngoidofficial via ...", "url": "https://..." },
     "sumberLain": [],
     "catatan": "",
     "nasional": { "pelamar": 3000000, "submit": 2500000 },
     "rows": { "kemenhut": { "pelamar": 470000, "submit": 360000 } }
   }
   ```

   Key instansi mengikuti `key` di `public/data/instansi.json` (contoh `kemenhut`, `bps`, `kemenkum`, `kemenag`, `polri`, `bin`).

2. Jalankan:

   ```bash
   node scripts/add-snapshot.mjs snapshot-baru.json --offline
   ```

Skrip memvalidasi angka (submit tidak boleh melebihi pelamar, total per instansi harus dekat dengan total nasional, waktu harus lebih baru, minimal 20 instansi). Kalau validasi gagal, berkas rilis dikembalikan seperti semula dan data lama tidak ditimpa. Jangan lupa commit berkas `public/data/releases/applicants-releases.json`, `applicants.json`, dan `history.json`.

## Pembaruan otomatis

Workflow `.github/workflows/sync-data.yml` di repo GitHub menjalankan semuanya dalam satu proses:

1. Dipicu tiap 20 menit (cron), tiap push ke `main`, atau manual lewat tab **Actions → Sinkronisasi data & deploy CPNS 2026 → Run workflow**.
2. Mengambil data formasi terbaru dari endpoint publik SSCASN BKN, lalu membangun ulang statistik dari `public/data/releases/applicants-releases.json`.
3. Kalau ada perubahan data, workflow melakukan commit ke repo (hanya berkas kecil: `formasi-ringkas.json`, `applicants.json`, `history.json`, `applicants-releases.json`). `generatedAt` dipertahankan kalau isi data sama, jadi tidak ada commit kosong. Artinya "data terakhir berubah" bisa tetap di tanggal lama meskipun workflow tetap jalan tiap 20 menit; situs menampilkan "dicek otomatis" dari waktu build untuk membedakannya. `formasi.json` (22 MB) tidak di-commit ulang tiap run; berkas itu dibuat ulang saat build (versi di repo hanya cadangan).
4. Build situs lalu deploy ke GitHub Pages. Situs di `https://krisnasetya18-collab.github.io/cpns-2026-monitor/` terbarui otomatis dalam ±1–2 menit setelah tiap run, tanpa langkah manual.

Catatan penting:

- Statistik pelamar dari infografik BKN tetap **manual** (tidak ada API publik): salin angka baru ke berkas rilis lalu jalankan `node scripts/add-snapshot.mjs snapshot-baru.json --offline` dan push ke `main`. Workflow akan membangun ulang dan deploy.
- Situs Freebuff Sites tidak membaca GitHub, jadi URL itu hanya terbaru kalau di-deploy ulang manual.
- Kalau GitHub Actions gagal atau API SSCASN sedang mati, situs tetap memakai data terakhir yang sudah ada; data valid tidak pernah ditimpa data kosong/rusak.
