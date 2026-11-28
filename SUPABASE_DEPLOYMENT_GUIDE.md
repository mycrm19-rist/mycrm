# MY CRM — Supabase Deployment & Verification Guide

Panduan ini menjelaskan pemeriksaan, penerapan, pengujian, dan pemulihan deployment Supabase MY CRM. Semua SQL pemeriksaan di bawah hanya menggunakan `SELECT` dan tidak mengubah data.

> **Peringatan:** Tidak ada migration yang dijalankan saat panduan ini dibuat. Jangan menjalankan migration sebelum project, migration history, schema, bucket, dan backup diverifikasi. Jangan mengubah atau menghapus tabel `crm_records` atau data lama.

## 1. Persiapan deployment

1. Deploy dan verifikasi aplikasi lokal pada environment staging terlebih dahulu.
2. Pastikan project Supabase yang dipilih benar: cocokkan project reference/URL pada Dashboard dengan URL yang dipakai aplikasi. Jangan mengganti project atau menyalin secret ke log.
3. Ambil backup/snapshot database sesuai prosedur organisasi dan pastikan prosedur pemulihannya diketahui.
4. Gunakan koneksi administrator hanya untuk pemeriksaan dan penerapan terkontrol. Jangan menaruh `service_role` key di browser atau menjalankan pengujian RLS sebagai role `service_role`.
5. Catat versi migration yang sudah diterapkan. Jangan mengulang migration yang telah berhasil.

## 2. Urutan migration

Urutan repository saat ini:

1. `supabase/migrations/20261127010000_create_workspace_scoped_crm.sql`
2. `supabase/migrations/20261127020000_index_and_normalize_people_status.sql`
3. `supabase/migrations/20261128010000_add_customer_assets_and_user_avatars.sql`
4. `supabase/migrations/20261128020000_add_crm_notifications_and_ticker.sql`
5. `supabase/migrations/20261128030000_add_crm_reliability_jobs.sql`

Urutan tersebut berlaku untuk database yang memenuhi prasyarat migration. Migration pertama **menolak** membuat CRM apabila `public.crm_records` atau `public.crm_record_activity` sudah ada. Migration aset juga berhenti jika bucket, tabel, constraint, atau policy yang dikenali sudah ada. Jangan menghapus objek untuk melewati pemeriksaan itu.

Migration `20261127020000` melakukan normalisasi data: mengubah status lama yang dikenal pada `crm_records.fields.status` dan memperbarui `updated_at`. Sebelum menerapkannya, tinjau jumlah/status yang akan terdampak:

```sql
SELECT module, lower(btrim(fields->>'status')) AS current_status, count(*) AS records
FROM public.crm_records
WHERE module IN ('leads', 'contacts')
  AND fields->>'status' IS NOT NULL
  AND lower(btrim(fields->>'status')) IN (
    'contacted', 'first contact', 'follow-up', 'followup', 'follow up',
    'interested', 'negotiation', 'qualified', 'won', 'converted',
    'customer', 'won / customer', 'lost', 'lost / no deal', 'new'
  )
GROUP BY module, lower(btrim(fields->>'status'))
ORDER BY module, current_status;
```

### Periksa migration history

Jika Supabase migration history tersedia, periksa versi sebelum deployment:

```sql
SELECT version, name
FROM supabase_migrations.schema_migrations
WHERE version IN (
  '20261127010000',
  '20261127020000',
  '20261128010000',
  '20261128020000',
  '20261128030000'
)
ORDER BY version;
```

Jika tabel tidak tersedia atau query kolom gagal, periksa nama/struktur tabel history secara read-only:

```sql
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'supabase_migrations'
  AND table_name = 'schema_migrations'
ORDER BY ordinal_position;
```

SQL Editor tidak selalu mencatat penerapan manual ke migration history. Jika versi tidak tercatat, bandingkan history deployment, schema, function, trigger, dan policy sebelum melanjutkan. Keberadaan tabel saja bukan bukti bahwa sebuah migration selesai. Jangan menandai migration selesai atau menjalankannya ulang tanpa rekonsiliasi yang disetujui.

Periksa prasyarat schema sebelum migration pertama:

```sql
SELECT to_regclass('public.workspaces') AS workspaces,
       to_regclass('public.workspace_members') AS workspace_members,
       to_regclass('auth.users') AS auth_users,
       to_regclass('public.crm_records') AS crm_records,
       to_regclass('public.crm_record_activity') AS crm_record_activity;
```

Migration pertama membutuhkan `workspaces`, `workspace_members`, dan `auth.users`, workspace/user foreign keys yang sesuai, `workspace_members.is_active` bertipe boolean, serta RLS/policy baca yang sudah ada pada tabel workspace. Jika prasyarat tidak cocok atau CRM target sudah ada, **berhenti** dan rekonsiliasi schema terlebih dahulu.

## 3. Bucket dan Storage policies

### Sebelum migration aset

Migration aset mengharapkan bucket `crm-private` belum ada. Jika sudah ada—baik private maupun public—migration sengaja berhenti agar bucket, objek, dan policy yang ada tidak tertimpa. Periksa bucket dengan:

```sql
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'crm-private';
```

Periksa apakah policy dengan nama yang akan dibuat sudah ada:

```sql
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname IN (
    'crm_private_user_avatar_select', 'crm_private_user_avatar_insert',
    'crm_private_user_avatar_update', 'crm_private_user_avatar_delete',
    'crm_private_customer_assets_select', 'crm_private_customer_assets_insert',
    'crm_private_customer_assets_update', 'crm_private_customer_assets_delete',
    'crm_private_bucket_authenticated_access', 'crm_private_guard_select',
    'crm_private_guard_insert', 'crm_private_guard_update',
    'crm_private_guard_delete', 'crm_private_deny_anon'
  )
ORDER BY policyname;
```

### Setelah migration aset

Bucket harus tetap private (`public = false`). Migration membatasi ukuran file sampai 25 MiB dan daftar MIME type ditetapkan di migration. Periksa konfigurasi dan policy aktual, bukan hanya tampilan aplikasi:

```sql
SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'crm-private';

SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname LIKE 'crm_private_%'
ORDER BY policyname;
```

Policy membatasi avatar ke folder user pemiliknya dan aset pelanggan ke workspace aktif yang sama. Policy permissive dan restrictive guard perlu dibaca bersama; jangan menghapus atau melonggarkan policy lain untuk “memperbaiki” akses tanpa review.

Pemeriksaan read-only untuk metadata dokumen yang tidak mempunyai objek Storage:

```sql
SELECT count(*) AS documents_without_storage_object
FROM public.customer_documents d
LEFT JOIN storage.objects o
  ON o.bucket_id = 'crm-private'
 AND o.name = d.file_path
WHERE o.id IS NULL;
```

Pemeriksaan objek dokumen workspace tanpa metadata dokumen:

```sql
SELECT count(*) AS document_objects_without_metadata
FROM storage.objects o
LEFT JOIN public.customer_documents d ON d.file_path = o.name
WHERE o.bucket_id = 'crm-private'
  AND o.name LIKE 'workspaces/%/documents/%'
  AND d.document_id IS NULL;
```

Hasil hitung perlu ditinjau sebelum tindakan. Jangan menghapus objek atau metadata hanya berdasarkan query ini; operasi lintas Storage dan Postgres tidak atomik.

## 4. Persyaratan dan aktivasi `pg_cron`

Migration reliabilitas menggunakan extension `pg_cron`, schema `cron`, `cron.job`, dan `cron.job_run_details`. Sebelum menerapkannya:

1. Pastikan `pg_cron` tersedia untuk versi/region project Supabase tersebut melalui Dashboard (Database → Extensions).
2. Pastikan role penerapan berwenang mengaktifkannya dan menjadwalkan job. Jangan mengubah konfigurasi project atau `shared_preload_libraries` secara manual tanpa prosedur Supabase.
3. Pastikan migration notifikasi dan tabel `workspace_members` telah tersedia.
4. Jika extension tidak tersedia, schema `cron` tidak ada, atau migration role tidak mempunyai izin, berhenti. Jangan mengklaim pengingat berkala aktif.

Migration `20261128030000` membuat job `mycrm-daily-reminders` dengan jadwal `*/15 * * * *`. Job berjalan sebagai role yang menjadwalkannya. Fungsi scheduler memproses membership workspace aktif dan memanggil generator reminder berdasarkan timezone user. Default timezone adalah `Asia/Makassar`; timezone yang valid pada metadata preferensi user digunakan jika tersedia.

Periksa extension dan schema-nya:

```sql
SELECT e.extname, e.extversion, n.nspname AS extension_schema
FROM pg_extension e
JOIN pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname = 'pg_cron';

SELECT to_regclass('cron.job') AS cron_job,
       to_regclass('cron.job_run_details') AS cron_job_run_details;
```

Periksa konfigurasi job tanpa menjalankannya:

```sql
SELECT jobid, jobname, schedule, command, active, username, database
FROM cron.job
WHERE jobname = 'mycrm-daily-reminders';
```

Setelah menunggu setidaknya satu interval 15 menit, periksa riwayat run terbaru:

```sql
SELECT d.jobid, j.jobname, d.status, d.start_time, d.end_time, d.return_message
FROM cron.job_run_details d
JOIN cron.job j ON j.jobid = d.jobid
WHERE j.jobname = 'mycrm-daily-reminders'
ORDER BY d.start_time DESC
LIMIT 20;
```

Pastikan job `active`, jadwal persis `*/15 * * * *`, command mengarah ke `public.run_crm_daily_reminder_scheduler()`, dan terdapat run terbaru berstatus sukses. Jangan menjalankan fungsi scheduler secara manual sebagai pemeriksaan: fungsi tersebut membuat notifikasi dan mengubah data.

## 5. RLS dan workspace isolation

Periksa RLS dan mode `FORCE RLS` pada tabel CRM baru:

```sql
SELECT n.nspname AS schema_name, c.relname AS table_name,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'crm_records', 'crm_record_activity', 'customer_documents',
    'user_avatar_activity', 'crm_notifications',
    'crm_notification_preferences', 'crm_asset_cleanup_jobs'
  )
ORDER BY c.relname;
```

Periksa definisi policy:

```sql
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN (
         'crm_records', 'crm_record_activity', 'customer_documents',
         'user_avatar_activity', 'crm_notifications',
         'crm_notification_preferences', 'crm_asset_cleanup_jobs'
       ))
   OR (schemaname = 'storage' AND tablename = 'objects'
       AND policyname LIKE 'crm_private_%')
ORDER BY schemaname, tablename, policyname;
```

**Uji perilaku juga dengan dua akun autentikasi non-admin** yang hanya menjadi anggota workspace berbeda:

- Akun A hanya dapat melihat/mengubah record, dokumen, notifikasi, dan file workspace A.
- Akun B tidak dapat membaca record, signed URL/file, atau notifikasi workspace A; operasi langsung harus ditolak oleh API/RLS, bukan hanya disembunyikan UI.
- Akun tidak dapat membaca atau mengubah avatar user lain.
- Uji sebagai akun authenticated biasa. SQL Editor, database owner, dan `service_role` dapat melewati RLS sehingga bukan bukti isolasi.

## 6. Pengujian Customer 360, dokumen, dan User Profile

Lakukan uji ini pada staging atau workspace uji yang disetujui, menggunakan data sintetis milik tim. Jangan memakai data pelanggan produksi hanya untuk uji deployment.

1. Buat Lead uji melalui aplikasi, kemudian ubah status menjadi **Won / Customer**. Pastikan Customer 360 menampilkan record yang sama, bukan salinan di tabel lain.
2. Upload foto customer dan beberapa dokumen yang memang dibutuhkan untuk uji: PDF/JPG/PNG/WEBP serta format Office yang diizinkan. Pastikan preview, download, rename, kategori, replace, dan delete sesuai hak akses.
3. Uji file dengan MIME/ekstensi yang tidak cocok atau ukuran di atas batas. Aplikasi harus menolak upload; jangan mengandalkan validasi UI saja.
4. Salin path file yang terlihat pada metadata/uji developer tools. Pastikan file bukan public URL; signed URL hanya dapat digunakan sesuai expiry, dan akun workspace lain tidak bisa membuat/akses URL.
5. Uji soft delete → restore. Pastikan record dan aset tetap tersedia setelah restore.
6. Untuk uji permanent delete, gunakan record uji yang boleh dihapus. Pastikan cleanup Storage sukses. Jika Storage gagal, pastikan record/dokumen masih ada di Trash dan panel **Pending private-file cleanup** menawarkan retry. Setelah retry berhasil, pastikan job tidak lagi pending.
7. Pada User Profile, upload foto dari galeri. Pada perangkat yang mendukung, uji kamera; lakukan crop/preview, simpan, refresh, logout/login, dan pastikan avatar tetap tampil. Ganti lalu hapus foto, termasuk uji retry cleanup jika Storage menolak penghapusan.
8. Ulangi cek akses foto menggunakan akun lain. Upload/path milik user lain harus ditolak oleh Storage policy.

## 7. Pengujian notifikasi, birthday, follow-up, dan timezone

Gunakan record uji di workspace staging:

1. Buat Lead baru dan pastikan notifikasi Lead masuk. Ubah statusnya dan pastikan status-change notice mengarah ke record yang tepat.
2. Buat record aktivitas transaksi sukses dan pastikan notifikasi deal/customer tercipta saat kondisi event terpenuhi.
3. Buat follow-up/task dengan tanggal kemarin, hari ini, dan beberapa hari ke depan. Pastikan kategori due, overdue, dan upcoming benar. Tandai item selesai; item selesai tidak boleh terus menghasilkan reminder aktif.
4. Atur tanggal lahir Customer uji ke hari ini, lalu besok. Pastikan birthday reminder muncul pada hari lokal user yang benar.
5. Buka/refresh Notification Center beberapa kali dan pastikan event yang sama tidak menggandakan notifikasi. Uji Unread, Mark as Read, Mark All as Read, filter kategori, navigasi, dan unread count.
6. Uji preferensi follow-up, birthday, sales, ticker, reduced motion, dan kecepatan ticker; pastikan perubahan tersimpan setelah refresh.
7. Pada Profile, set timezone IANA valid (mis. `Asia/Makassar` atau timezone uji lain), lalu uji tanggal yang berada dekat pergantian hari. Generator memakai timezone user; jika tidak tersimpan atau tidak valid, fallback adalah `Asia/Makassar`. Saat ini pengaturan timezone ada pada user, bukan tingkat workspace.
8. Ingat bahwa trigger database menghasilkan event baru setelah migration diterapkan. Migration tidak membuat riwayat event palsu untuk semua record lama. Background reminders baru berjalan setelah `pg_cron` terpasang, job sukses, dan ada membership aktif.

Periksa timezone yang tersimpan tanpa mengubahnya:

```sql
SELECT id,
       raw_user_meta_data #>> '{mycrm_preferences,timezone}' AS saved_timezone
FROM auth.users
WHERE id = '<USER_UUID_UJI>';
```

## 8. Pemulihan jika migration gagal

Semua file migration repository dibungkus `BEGIN`/`COMMIT` dan memiliki pemeriksaan collision. Namun, jangan menganggap semua operasi terdistribusi atau pemrosesan oleh SQL Editor selalu atomik.

1. Catat project reference, nama/version migration, pesan error lengkap, waktu, dan role yang dipakai. Jangan mengirim secret.
2. Jangan langsung menjalankan ulang migration dan jangan menghapus tabel, function, trigger, policy, bucket, atau data untuk melewati error.
3. Periksa migration history, objek yang sudah ada, RLS/policy, bucket, extension, dan `cron.job` memakai query read-only pada panduan ini. Bandingkan dengan file migration yang gagal.
4. Jika client masih berada pada transaksi gagal/terbuka, akhiri koneksi atau rollback sesi sesuai petunjuk platform. Jangan jalankan statement lanjutan pada transaksi aborted.
5. Migration pertama yang sudah berhasil tidak perlu diulang hanya karena migration berikutnya gagal. Lanjutkan hanya setelah memastikan status setiap migration dan state fisik database.
6. Jika migration kedua gagal, tinjau lagi query jumlah/status di atas. Karena ia mengubah `fields.status` dan `updated_at`, gunakan backup/snapshot untuk pemulihan bila perubahan parsial terbukti terjadi; jangan mengembalikan seluruh database tanpa persetujuan.
7. Jika migration asset gagal karena bucket/policy/objek sudah ada, pertahankan isi bucket. Rekonsiliasi policy dan metadata dengan administrator Supabase sebelum menentukan langkah forward-only.
8. Jika migration reliabilitas gagal di bagian `pg_cron`, periksa extension/schema/izin/job bernama sama. Script menolak job dengan nama sama tetapi schedule/command berbeda. Jangan menghapus atau mengganti job tersebut secara otomatis.
9. Jika perlu perbaikan schema setelah deployment parsial, buat migration pemulihan baru yang telah direview. Jangan mengedit migration lama yang mungkin sudah diterapkan.
10. Setelah perbaikan yang disetujui, ulangi pemeriksaan read-only, jalankan penerapan lewat prosedur deployment resmi, lalu uji dengan akun autentikasi non-admin.

## 9. Kriteria selesai

Deployment dapat dinyatakan terverifikasi hanya setelah:

- Semua migration yang diperlukan tercatat dan schema sesuai.
- Bucket `crm-private` private, ukuran/MIME sesuai, serta policies membatasi user/workspace dengan benar.
- RLS diuji dengan akun berbeda dan tidak menggunakan `service_role`.
- Customer 360, Storage, User Profile, notification actions, serta preference persistence diuji pada akun autentikasi.
- `mycrm-daily-reminders` aktif dengan jadwal 15 menit dan mempunyai riwayat eksekusi sukses terbaru.
- Tidak ada file cleanup pending atau objek/metadata tak konsisten yang belum ditangani.

Pemeriksaan SQL statis atau tampilan UI saja tidak membuktikan bahwa project Supabase live telah diterapkan atau diuji.
