# Perubahan fitur pada source fork

Halaman ini merangkum fitur yang ada pada source saat panduan ditulis. Halaman ini bukan feed rilis live atau bukti bahwa source tersebut sudah terpasang di suatu server.

## Antrean replikasi di panel Activity

Panel **Activity** kini punya bagian **Replication queue**. Bagian ini menampilkan setiap plan yang salinan replikanya sedang berjalan, menunggu, uncertain, atau dijeda, lengkap dengan urutan antre (_Next in line_, _#2 in line_), jumlah salinan yang menunggu, lama menunggu, dan storage tujuan. Sebelumnya antrean hanya terlihat dengan membuka plan satu per satu. Replikasi plan kini juga dapat dijeda dan dilanjutkan langsung dari panel dengan **Pause replication** dan **Resume replication**, termasuk dari kartu replikasi yang sedang berjalan. Tombol **Activity** kini juga menghitung plan yang antre, misalnya _Activity · 1 running · 2 queued_. Bila ada salinan uncertain yang menahan semua replikasi, panel menyebut plan mana. Lihat [Backup didahulukan dan panel Activity](/docs/operations/backup-priority).

## Menjeda replikasi per plan

Replikasi satu plan kini dapat dijeda dari menu **⋮** di halaman plan dengan **Pause Replication**, lalu dilanjutkan dengan **Resume Replication**. Salinan yang sedang berjalan berhenti tanpa menjadi Failed dan dilanjutkan dari data yang sudah tercatat di replika. Backup plan itu tetap berjalan. Selain itu, setelah giliran 24 jam sebuah salinan besar habis, plan lain yang menunggu kini didahulukan. Sebelumnya plan baru tetap menunggu sampai salinan pertama plan besar selesai, karena plan besar itu punya antrean job untuk setiap backup-nya. Lihat [menjeda replikasi satu plan](/docs/replication/status-retry).

## Replikasi pertama yang lebih dari 24 jam

Salinan pertama plan besar ke replika S3 tidak lagi gagal setiap 24 jam. Sebelumnya job replikasi yang masih menyalin dihentikan tepat 24 jam dan berstatus **Failed** (`timeout`), lalu antrean pindah ke backup berikutnya dan job yang gagal perlu di-Retry satu per satu. Data yang sudah terkirim memang tidak hilang, tetapi tampilannya seolah-olah salinan dimulai ulang. Kini 24 jam adalah satu giliran: job yang masih bergerak masuk antrean lagi di belakang job lain dan lanjut otomatis, tanpa mengirim ulang data yang sudah tercatat di replika. Replikasi plan lain tetap mendapat giliran di antaranya. Job baru gagal dengan `timeout` setelah 14 giliran. Mulai giliran kedua, panel **Activity** menampilkan nomor gilirannya. Job yang sudah gagal dengan `timeout` sebelum perubahan ini tetap perlu di-Retry. Lihat [status dan retry replika](/docs/replication/status-retry).

## Tampilan panel Activity

Panel **Activity** kini punya ringkasan di bagian atas (berjalan, menunggu backup, export yang disiapkan) dan menampilkan tiap proses sebagai kartu dengan ikon dan label status. Tombol **Activity** tidak lagi menghitung export lama: sebelumnya tombol bertuliskan misalnya _Activity · 3_ padahal ketiganya export yang sudah gagal atau kedaluwarsa. Export yang gagal, dibatalkan, atau kedaluwarsa kini dilipat di **Show earlier exports**, sedangkan export yang berjalan atau siap diunduh tetap tampil di atas. Setiap daftar berhalaman, 5 kartu per halaman, sehingga panel tidak perlu digulir panjang saat prosesnya banyak. Lihat [Backup didahulukan dan panel Activity](/docs/operations/backup-priority).

## Backup didahulukan dan panel Activity

Bacaan panjang dari repository kini memberi jalan untuk backup. Yang termasuk: daftar objek MinIO, katalog lampiran Odoo, index Browse, dan perbandingan snapshot. Selama backup atau replikasi berjalan ke server storage yang sama (SFTP dengan host dan port yang sama), bacaan baru menunggu dan bacaan yang sedang berjalan berhenti sementara. Setelah backup selesai, bacaan lanjut sendiri. Daftar MinIO lanjut dari batch yang terhenti, sedangkan katalog lampiran dan index Browse dibuat ulang. Sebelumnya, daftar bucket MinIO yang besar dapat membuat backup terjadwal plan lain gagal di pemeriksaan repository. **Run now** memulai bacaan yang sedang menunggu bila hasilnya dibutuhkan segera. Restore, download, export, dan Recovery Test tidak pernah menunggu.

Tombol mengambang **Exports** kini bernama **Activity**. Tombol ini menampilkan proses server selain backup beserta progresnya. Proses bisa dihentikan dengan **Stop…** atau dijalankan sekarang dengan **Run now**. Replikasi yang berjalan juga ditampilkan, tanpa tombol. Export arsip tetap ada di panel yang sama. Lihat [Backup didahulukan dan panel Activity](/docs/operations/backup-priority).

## Semua folder MinIO dan pembatalan daftar

Tab **MinIO objects** kini menampilkan semua folder pada level yang dibuka. Sebelumnya hanya 1.000 folder pertama yang tampil, sehingga pada bucket berisi ribuan folder, folder lainnya hanya bisa ditemukan lewat pencarian. Folder dan objek kini berada dalam satu daftar berhalaman (folder lebih dulu), dan keterangan di bawah tabel menyebut jumlah folder dan objeknya.

Daftar bucket yang sedang disiapkan juga dapat dibatalkan dengan **Cancel**, lalu **Stop listing**. Restore Restic yang sedang berjalan langsung dihentikan dan metadata yang sudah dipulihkan dihapus. Daftar yang dibatalkan tidak dimulai lagi sampai **List again** atau **Retry** diklik. Ini berguna bila bucket besar terbuka tanpa sengaja, karena restore metadata membebani server repository dan dapat memperlambat backup lain ke server yang sama.

## Daftar objek MinIO untuk bucket besar

Tab **MinIO objects** kini dapat menampilkan bucket yang metadatanya lebih dari 2 GiB. Sebelumnya bucket seperti ini ditolak dengan pesan _The metadata of this bucket is too large to list here_. MinIO menyimpan isi objek kecil di dalam `xl.meta`, sehingga bucket berisi ratusan ribu objek mudah melewati 2 GiB. Selama ini semua `xl.meta` dipulihkan sekaligus ke server sebelum dibaca.

Kini metadata dipulihkan per batch, paling besar 512 MiB per batch. Setiap batch dibaca lalu dihapus sebelum batch berikutnya dimulai. Pembagian batch ditentukan dari indeks snapshot: per folder, dan untuk folder dengan sangat banyak objek, per huruf awal nama objek. Server cukup punya ruang kosong untuk satu batch ditambah 256 MiB. Batas total metadata satu bucket naik menjadi 64 GiB. Progres menampilkan batch yang sedang dipulihkan. Bucket kecil tetap dipulihkan dengan satu restore seperti sebelumnya.

## Index Browse disiapkan setelah backup

Snapshot besar (minimal 100.000 file dan folder) kini di-index otomatis setelah backup-nya selesai, sehingga Browse langsung siap tanpa menunggu indexing. Index hanya disiapkan saat tidak ada backup yang berjalan dan tidak ada replikasi yang sedang mentransfer, dan dikerjakan satu per satu. Jika backup atau replikasi dimulai, pembangunan index dihentikan dan diantrekan ulang. Jika seseorang membuka Browse snapshot lain, permintaan itu didahulukan. Data yang sudah diunduh ke cache restic tetap tersimpan, jadi percobaan berikutnya cepat.

Index yang disiapkan bertahan 36 jam, bukan 15 menit, sampai digantikan index dari backup berikutnya pada plan yang sama. Server menyimpan paling banyak 3 index seperti ini, terpisah dari slot Browse biasa. Setelah server restart atau redeploy, backup terakhir setiap plan otomatis diantrekan ulang.

## Browse snapshot sangat besar

Cache metadata restic dari perubahan sebelumnya ternyata tidak pernah terpakai pada deployment Docker. Folder sementara container hanya 64 MiB, sehingga syarat ruang kosong 2 GiB selalu gagal dan restic tetap berjalan dengan `--no-cache`. Cache kini disimpan di folder data (`/data/managed-restic-cache`). Jika cache tetap tidak bisa dipakai, server mencatat peringatan `managed_restic_cache` beserta alasannya.

Index Browse kini kira-kira setengah ukuran sebelumnya untuk path yang panjang. Batasnya dinaikkan dari 1 GiB dan 1.000.000 entri menjadi 4 GiB dan 2.000.000 entri, sehingga snapshot ratusan GB dengan ratusan ribu file tidak lagi gagal karena `database-size`. Selama index dibangun, ruang kosong diperiksa berkala, dan pembangunan dihentikan sebelum disk server penuh. Urutan file di Browse tidak berubah.

## Browse snapshot besar

Browse pada snapshot Managed Agent yang besar tidak lagi berhenti di menit ke-15. Indexing kini hanya dihentikan jika restic tidak mengirim data selama 10 menit, atau jika total waktunya mencapai 2 jam. Server juga menyimpan cache metadata restic per repository (index, daftar snapshot, dan pack struktur folder, semuanya tetap terenkripsi). Isi file tidak ikut disimpan. Hasilnya, indexing berikutnya dan **Retry indexing** jauh lebih cepat dan tidak lagi mengunduh ulang semuanya dari storage. Cache hanya dipakai bila ruang kosong minimal 2 GiB dan dihapus otomatis setelah 30 hari tidak dipakai. Selama indexing berjalan lama, Browse memeriksa status makin jarang (1, 3, lalu 5 detik).

## Browse objek MinIO

Browse pada snapshot Managed Agent kini mengenali folder data MinIO mode satu drive (`xl-single`) dan menampilkan tab **MinIO objects**: bucket, folder, key, ukuran, waktu ubah, ETag, versi, dan delete marker. Satu versi objek dapat diunduh sebagai file aslinya. Server membaca `xl.meta` dan part file langsung dari snapshot, membuka kompresi S2, lalu mencocokkan isi dengan ETag (MD5 atau MD5 multipart) sebelum potongan terakhir dikirim. Objek SSE, erasure multi-drive, tier remote, dan format lama ditampilkan beserta alasan tanpa dapat diunduh. Fitur ini hanya membaca dan tidak memerlukan perubahan Agent. Lihat [mengunduh satu objek MinIO](/docs/restore/minio-objects).

Fitur ini diuji dengan data yang ditulis MinIO asli dalam container sekali pakai, tetapi belum divalidasi pada deployment produksi.

## Jadwal saat Agent sibuk

Jadwal plan Managed Agent yang jatuh saat Agent masih menjalankan backup plan lain kini masuk antrean dan berjalan setelah backup itu selesai. Sebelumnya, pada Agent dengan Source Access, laporan Source Access terakhir dianggap kedaluwarsa selama backup lain berjalan sehingga jadwal ditolak: tidak ada baris riwayat, hanya log `remote_backup_not_queued`. Antrean kini memakai laporan sehat terakhir hanya selama Agent memegang lease yang masih berlaku. Saat dijalankan, Agent tetap wajib mengirim laporan baru yang sehat. Perubahan ini hanya pada server dan tidak memerlukan pembaruan Agent.

## Managed Agent replication

Merge PR #34 pada `e2575cc` memasukkan server-side replication dari primer Managed Agent SFTP ke nol, satu, atau dua tujuan S3/S3-compatible. Ada state durable untuk job/tujuan, status replica tersendiri, dan setup HCP existing-bucket.

Direct managed mirror Restore, native database recovery dari mirror, dan physical cleanup/prune managed replica belum tersedia. Interoperabilitas HCP nyata tetap perlu pengujian terpisah; merge source tidak menutup gate tersebut.

## Delete, Remove, dan tabel

PR #32 dan PR #33 mencakup penguatan penghapusan, pemeriksaan retained database dependency, penanganan respons error, serta perbaikan history/progress dan pengalaman tabel. Penghapusan plan tidak menjadi izin menghapus database retained atau resource yang tidak terkait.

## Database dan recovery

Source mencakup managed MariaDB/MySQL/PostgreSQL backup, Recovery Testing, Database Restore Management, serta jalur MySQL Internal/Custom dengan prasyarat masing-masing. Migration additive `0016` menambahkan explicit Resume sequence; ini bukan persetujuan menjalankan recovery pada host yang belum memenuhi kapasitas/policy.

## Notifikasi dan operasional

Source juga mencakup Legacy Repository read-only, outbound Agent, multi-database/hooks, staged Restore, Webhooks & Email dengan riwayat delivery, configuration backup, dan deployment berbasis digest/kontrak mount.

Dokumentasi `/docs` menggunakan artikel lokal dan pencarian statis, terpisah dari runtime aplikasi. Penulisan ulang panduan ini tidak menambahkan fitur bisnis atau menjalankan deployment.

## Memastikan yang terpasang

### Digest Agent deterministik dan panduan operasional

Source installer/upgrader menetapkan locale C hanya dalam perhitungan tree/source
fingerprint, mempertahankan format=1 dan penolakan mismatch nyata. Tidak ada
update global locale, rewrite provenance atau re-enrollment. Hosted Linux CI dan
rollout existing Agent tetap perlu verifikasi pada exact commit.

[Complete Backup Setup](/docs/getting-started/complete-backup-setup) menyatukan
15 langkah dari deployment sampai verified recovery/cutover, dengan referensi
Source Access/history, exclusions 0.7.0, SFTP/S3/HCP dan batas mirror recovery.

Package version checked-in tidak membuktikan publikasi rilis atau kesiapan produksi. Bandingkan informasi footer, source commit, digest image, Agent, worker, dan host operator melalui [identifikasi build](/docs/reference/version). Gunakan [batasan fitur](/docs/reference/limitations) serta [pembaruan aman](/docs/deployment/updates) sebelum merencanakan perubahan.
