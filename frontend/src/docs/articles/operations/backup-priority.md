# Backup didahulukan dan panel Activity

Beberapa fitur membaca repository backup dari server GoRecover dalam waktu lama: daftar objek MinIO, katalog lampiran Odoo, index Browse, dan perbandingan snapshot. Bacaan seperti ini membebani server storage (misalnya server SFTP) sama seperti backup. Jika keduanya berjalan bersamaan, backup terjadwal bisa gagal di pemeriksaan repository (`repository-check-failed`).

Karena itu backup selalu didahulukan. Selama backup atau replikasi berjalan ke server storage yang sama, bacaan panjang menunggu atau berhenti sementara, lalu lanjut sendiri setelah backup selesai.

## Yang menunggu backup

| Fitur | Saat backup sedang berjalan | Saat backup dimulai di tengah proses |
| --- | --- | --- |
| Daftar objek MinIO | Belum dimulai. Tampil _Waiting for a backup or replication on the same storage server to finish_ | Restore metadata dihentikan. Batch yang sudah selesai disimpan, lalu daftar lanjut dari batch yang terhenti |
| Katalog lampiran Odoo | Belum dimulai | Dihentikan, lalu dibuat ulang dari awal setelah backup selesai |
| Index Browse | Belum dimulai. Browse menampilkan pesan menunggu | Dihentikan, lalu dimulai lagi saat Browse masih terbuka. Data yang sudah diunduh ke cache restic tetap tersimpan |
| Compare with previous | Ditolak dengan pesan menunggu | Tetap berjalan |

Yang dihitung sebagai server yang sama: storage SFTP dengan host dan port yang sama (walaupun storage-nya berbeda), atau storage yang sama untuk jenis lain.

Yang **tidak pernah** menunggu: restore, download file atau objek, export arsip, Recovery Test, restore database, dan index yang sedang ditunggu download atau restore. Pemulihan tetap bisa dilakukan kapan saja.

## Run now

Jika hasilnya dibutuhkan segera, klik **Run now** pada pesan menunggu. Proses itu dimulai walaupun backup sedang berjalan, dan tidak dihentikan lagi oleh backup. Gunakan seperlunya, karena backup bisa melambat atau gagal di pemeriksaan repository.

## Panel Activity

Tombol mengambang di kanan bawah (sebelumnya **Exports**) sekarang bernama **Activity**. Tombol ini menampilkan jumlah proses yang berjalan, dan _waiting for backup_ bila ada yang sedang menunggu. Export yang sudah selesai, gagal, atau kedaluwarsa tidak ikut dihitung. Bila tidak ada yang berjalan, tombol hanya bertuliskan **Activity**.

Bagian atas panel merangkum jumlah proses yang berjalan, yang menunggu backup, dan export yang sedang disiapkan. Setiap daftar menampilkan 5 kartu per halaman; bila lebih, gunakan **Previous** dan **Next** di bawah daftar, sehingga panel tidak memanjang walaupun prosesnya banyak. Isi panel:

- **Server work**: daftar MinIO, katalog lampiran, index Browse, perbandingan snapshot, dan replikasi yang sedang berjalan. Setiap kartu menampilkan status (_Running_ atau _Waiting for backup_), plan, backup, lama berjalan, dan progres.
  - **Stop…** menghentikan proses setelah konfirmasi. Progres yang sudah ada dibuang. Daftar atau index yang dihentikan tidak dimulai lagi sampai **Retry** diklik.
  - **Run now** muncul pada proses yang sedang menunggu backup.
  - Replikasi hanya ditampilkan, tanpa tombol, karena replikasi diperlakukan seperti backup.
  - Index yang sedang ditunggu download atau restore tidak bisa dihentikan.
- **Exports**: export arsip di latar belakang. Yang tampil langsung hanya export yang sedang disiapkan, menunggu pembersihan, atau siap diunduh, dari yang terbaru. Export yang gagal, dibatalkan, atau kedaluwarsa dilipat di **Show earlier exports**. Riwayat ini tidak perlu dihapus manual: server menyimpan paling banyak 64 export dan membuang yang terlama yang sudah selesai saat export baru dimulai.

Backup sendiri tidak tampil di panel ini. Lihat riwayat backup di halaman plan.
