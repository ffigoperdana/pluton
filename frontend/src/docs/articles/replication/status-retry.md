# Membaca status replika dan melakukan retry

Periksa replica pada backup yang tepat, karena hasil primary dan hasil salinan tidak sama. **Complete** pada backup utama tetap dapat disertai **Redundancy incomplete**. Menyimpan konfigurasi, membuat antrean, atau menekan Retry belum membuktikan salinan selesai.

Hanya backup yang sukses yang direplikasi. Backup **Failed** atau dibatalkan tidak punya snapshot untuk disalin, sehingga tidak menampilkan badge mirrors, kecuali backup itu punya catatan failover.

## Membuka rincian

1. Buka plan → **Backups**. Periksa tanggal/zona waktu dan backup yang ingin diverifikasi.
2. Klik badge mirrors, termasuk **Redundancy incomplete** bila muncul. Dialog berjudul **Mirrors for …**.
3. Catat tujuan serta status **Completed**, **Failed**, **In progress**, atau **Pending**. Ringkasan dapat menampilkan `1/2 mirrors complete` atau replication pending.
4. Pada Managed Agent, periksa **Source snapshot**, **Last replicated snapshot**, **Attempts**, **Verified**, dan **Decision** bila tersedia. Metadata historis yang tidak dicatat tidak boleh dilengkapi dengan tebakan.

Contoh fiktif: backup `app-01` sukses, mirror A Completed dan mirror B Failed. Nyatakan satu dari dua salinan selesai, bukan dua salinan sukses karena primary berhasil. Verifikasi snapshot dan waktu sebelum mengandalkan salinan yang lebih lama.

## Memahami status Managed Agent

| Kondisi | Makna dan tindakan |
| --- | --- |
| Pending | Menunggu antrean server; salinan diserialkan secara global. Pending dengan **Attempts** di atas 0 berarti giliran 24 jam sebelumnya sudah habis dan job menunggu giliran berikutnya. Periksa pekerjaan lain dan kemajuan, jangan menambah concurrency |
| In progress | Executor sedang menyalin/memeriksa. Tunggu hasil; jangan membuat replay atau mengubah storage/binding. Satu giliran paling lama 24 jam; lama berjalan di panel **Activity** dihitung dari awal giliran itu |
| Completed | Snapshot tujuan dan artefak yang diwajibkan diverifikasi. Ini belum membuktikan SQL import/aplikasi pulih |
| Failed / cancelled yang dapat diulang | Tinjau safe code dan penyebab, lalu retry eksplisit yang diizinkan backend |
| Uncertain | Tidak ada kepastian proses/initialization selesai. UI dapat menampilkannya sebagai Failed dengan **Decision** terkait; replay/perubahan sumber tetap ditolak |

Interupsi server dapat menjadikan running sebagai uncertain. Claim yang uncertain tidak otomatis dianggap kedaluwarsa dan aman; guard sengaja menahan operasi. Tidak ada prosedur operator UI pada panduan ini untuk melepas fence tersebut. Simpan state dan eskalasi pemeriksaan ownership/proses kepada administrator/maintainer dengan bukti privat; jangan edit SQLite, lease, init state, atau melakukan unlock.

## Menjeda replikasi satu plan

Server hanya menjalankan satu salinan replika dalam satu waktu. Setelah giliran 24 jam sebuah salinan habis, plan lain yang sedang menunggu didahulukan. Bila replika plan lain dibutuhkan lebih cepat, jeda replikasi plan yang salinannya besar:

1. Buka plan tersebut, klik menu **⋮**, lalu **Pause Replication**. Judul plan menampilkan label **Replication paused**. Cara lain: buka panel **Activity** di kanan bawah. Bagian **Replication queue** menampilkan semua plan yang antre replikasi beserta urutannya; klik **Pause replication** pada plan itu.
2. Salinan plan itu yang sedang berjalan berhenti dan kembali menunggu tanpa menjadi Failed. Data yang sudah tercatat di replika tetap ada. Plan lain langsung mendapat giliran.
3. Bila sudah selesai, buka menu **⋮** lagi, lalu klik **Resume Replication**, atau klik **Resume replication** pada plan itu di panel **Activity**. Salinan dilanjutkan dari data yang sudah tercatat.

Backup plan yang dijeda tetap berjalan sesuai jadwal; hanya salinan replikanya yang menunggu, sehingga backup tersebut menampilkan **Redundancy incomplete** sampai replikasi dilanjutkan. **Retry** pada plan yang dijeda hanya memasukkan salinan ke antrean. Salinan yang sedang menyiapkan repository tujuan untuk pertama kali tidak dihentikan di tengah persiapan; salinan itu berhenti setelah persiapan selesai, sebelum data mulai disalin.

Selama plan dijeda dan masih ada salinan yang menunggu, aturan yang sama seperti saat replikasi masih berjalan tetap berlaku:

- plan tidak dapat diedit atau dihapus;
- storage utama dan storage replika plan itu tidak dapat diubah, termasuk bila dipakai plan lain;
- backup yang salinannya menunggu tidak dapat dihapus;
- repository tidak dapat dipindahkan;
- **Promote Replica** ditolak.

Klik **Resume Replication** dan tunggu salinan selesai sebelum melakukan perubahan tersebut. Sebaliknya, replikasi tidak dapat dijeda selama promosi replika berjalan.

## Retry yang aman

1. Pastikan pekerjaan backup serta tujuan yang dimaksud benar dan tindakan pengiriman ulang memang disetujui. Periksa juga apakah primary masih tersedia.
2. Baca **Decision**/safe error. Perbaiki jaringan, CA, credential, kapasitas, atau konfigurasi sesuai penyebab melalui jalur yang didukung.
3. Jika UI menampilkan **Retry**, klik sekali untuk mirror gagal yang sudah ditinjau. Pada Managed Agent, backend hanya menerima terminal failed/cancelled yang eligible; active/uncertain tetap ditolak. Admission yang belum membentuk job juga dapat ditolak bila binding belum sah.
4. **Replication retry queued!** berarti baru mengantre. Kembali periksa dialog hingga terminal dan cocokkan snapshot, attempts, serta verifikasi.
5. Jika 409 mengatakan **Only failed or cancelled replication can be retried.** atau **Uncertain or active replication cannot be replayed.**, pertahankan guard dan selesaikan kondisi tersebut melalui review; jangan mengulang klik atau mengubah request.

Rekonsiliasi pending/admission setelah restart berbeda dari retry failed/cancelled. Standard Restic mempunyai kebijakan retry plan sendiri; jangan menerapkannya sebagai janji retry otomatis untuk Managed Agent.

## Membaca kode keputusan

| Kode/kategori | Langkah berikutnya |
| --- | --- |
| `source-binding-changed`, `source-binding-mismatch`, `snapshot-id-incomplete` | Cocokkan plan/Agent/repository/snapshot; jangan mengganti identitas agar cocok |
| `artifact-binding-mismatch`, `artifact-checksum-mismatch` | Tinjau metadata/hasil artefak dan backup sumber, jangan abaikan verifikasi |
| `destination-not-empty`, `destination-unowned`, `destination-binding-changed` | Tinjau exact prefix dan ownership; pilih tujuan baru melalui rencana yang disetujui, jangan purge/adopt |
| `storage-tls-failed`, `storage-authentication-failed`, `storage-access-denied` | Betulkan CA/hostname atau policy/credential privat |
| `repository-locked`, `retention-denied` | Tinjau proses/kebijakan storage; tidak ada automatic unlock/prune/purge Managed Agent |
| `platform-not-supported` | Init/copy Managed Agent tidak didukung di Windows; gunakan deployment yang mendukung melalui proses terpisah |
| `stalled` | Restic/Rclone tidak membaca, menulis, atau memakai CPU berarti selama 10 menit. Periksa jaringan atau DNS ke tujuan, lalu retry. Data yang sudah terunggah dan tercatat di indeks sementara Restic tidak dikirim ulang |
| `timeout` | Job sudah menghabiskan 14 giliran 24 jam dan salinannya belum selesai. Job yang masih bergerak di akhir giliran tidak gagal: job itu masuk antrean lagi di belakang job lain dan lanjut otomatis tanpa mengirim ulang data yang sudah tercatat. Bila `timeout` tetap muncul, periksa kecepatan upload ke tujuan sebelum Retry. Kode yang sama juga dipakai bila satu perintah berhenti di batas tetap 30 menit karena progresnya tidak dapat dibaca |
| `execution-interrupted`, `execution-uncertain`, `initialization-uncertain`, `claim-lost` | Jangan replay atau melepas state manual; kepastian proses/ownership perlu ditinjau |

Tindakan detach/removal juga ditahan saat pending/running/uncertain. Setelah hasil sah, ikuti [detach dan retention](/docs/replication/retention-restore). Laporan publik hanya memuat contoh sintetis serta safe code; jangan menyertakan credential, raw process output, atau inventaris repository.
