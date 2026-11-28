"use client";

import { useMemo, useState } from "react";
import { ArrowUp, BookOpen, Search } from "lucide-react";
import "./help-center.css";

type Article = {
  id: string;
  title: string;
  summary: string;
  sections: {
    heading?: string;
    paragraphs?: string[];
    bullets?: string[];
    steps?: string[];
    example?: string;
    note?: string;
    diagram?: string;
  }[];
};
type HelpSection = { id: string; title: string; description: string; articles: Article[] };

const sections: HelpSection[] = [
  {
    id: "mulai",
    title: "Mulai menggunakan MY CRM",
    description: "Kenali dasar penggunaan dan batas fitur yang tersedia saat ini.",
    articles: [
      {
        id: "memulai",
        title: "Panduan memulai",
        summary: "Urutan sederhana untuk menyiapkan akun dan mulai mencatat hubungan bisnis.",
        sections: [
          { heading: "Langkah pertama", steps: ["Masuk menggunakan akun Anda. Akun dan sesi masuk dikelola melalui halaman masuk MY CRM.", "Buka Workspaces di bagian System, lalu buat ruang kerja untuk bisnis yang akan dikelola.", "Pastikan ruang kerja yang benar sedang aktif sebelum membuat atau mengimpor catatan.", "Gunakan Leads — All Prospects sebagai daftar orang. Record Contacts lama tetap disimpan dan ditampilkan bersama Leads; tidak ada menu Contacts terpisah.", "Kelola Companies / Businesses, Customers — Dealing, Follow-ups, Tasks, Calendar, Activities, dan Pipeline melalui sidebar.", "Gunakan Trash untuk memulihkan data yang dihapus sementara dan Activity Log untuk meninjau perubahan."] },
          { heading: "Fitur tersedia dan batas implementasi", paragraphs: ["Daftar Leads memakai pagination server-side Supabase (100 baris per halaman secara default); pencarian dan filter status diterapkan ke dataset workspace, bukan hanya baris yang sedang terlihat. Lead baru hanya mewajibkan Customer Name. Database Source adalah teks bebas, dan tanggal lahir opsional.", "Dashboard menampilkan hitungan aktual dari record aktif workspace, termasuk total orang, customer records, bisnis, follow-up, aktivitas, tugas mendatang, rapat mendatang, dan status orang. Reports, relasi bisnis many-to-many, transaksi berulang, pengingat ulang tahun tahunan, serta konversi Lead menjadi Customer otomatis belum tersedia. Settings, Profile, dan User Management juga masih berupa formulir catatan umum."] },
          { heading: "Tips pengisian", bullets: ["Customer Name adalah satu-satunya informasi wajib saat membuat Lead; telepon, email, Database Source, dan tanggal lahir boleh kosong.", "Simpan orang pada Leads dan organisasi pada Companies / Businesses.", "Gunakan pencarian dan filter status; daftar Leads menampilkan 100 record per halaman secara default.", "Periksa workspace aktif sebelum memasukkan atau mengimpor data."] },
        ],
      },
      {
        id: "dashboard",
        title: "Dashboard",
        summary: "Ringkasan hitungan aktual dari workspace aktif.",
        sections: [
          { heading: "Metrik yang ditampilkan", paragraphs: ["Dashboard mengambil count dari crm_records pada workspace aktif dan tidak membuat angka contoh. Metrik mencakup Total People, Customers — Dealing, Companies / Businesses, High Priority Businesses, Pending Follow-ups, Overdue Follow-ups, Activities, Upcoming Tasks, Upcoming Meetings, serta distribusi tujuh status orang.", "Klik kartu untuk membuka modul sumber atau Pipeline. High Priority Businesses bergantung pada nilai priority High yang tersimpan; jika data belum memiliki nilai itu, metriknya nol. Nilai transaksi dan pengingat ulang tahun belum ditampilkan karena belum tersedia sebagai fitur terhubung."] },
          { heading: "Data kosong dan kesalahan", paragraphs: ["Workspace tanpa record menampilkan empty state, bukan angka contoh. Dashboard hanya menghitung record aktif yang diizinkan untuk workspace tersebut. Jika pemuatan gagal, pesan error ditampilkan; coba muat ulang atau pastikan workspace aktif tersedia."] },
          { heading: "Dashboard bukan daftar kedua", bullets: ["Dashboard adalah ringkasan hitungan, bukan tempat membuat record.", "Buat atau edit orang melalui Leads dan lihat status yang sama pada Pipeline.", "Buka kartu metrik untuk menuju modul sumber."] },
        ],
      },
      {
        id: "workspaces",
        title: "Workspaces (Ruang Kerja)",
        summary: "Pisahkan catatan setiap bisnis dan pilih ruang kerja yang sesuai sebelum bekerja.",
        sections: [
          { heading: "Apa itu Workspace?", paragraphs: ["Workspace atau ruang kerja adalah wadah untuk record satu bisnis. Modul, Dashboard, Trash, dan Activity Log memakai workspace aktif; RLS Supabase membatasi akses pada keanggotaan workspace yang aktif.", "Akun dapat memiliki lebih dari satu workspace. Mengganti workspace tidak memindahkan data dan bukan pengganti akun masuk yang berbeda."] },
          { heading: "Membuat dan mengganti ruang kerja", steps: ["Buka Workspaces di bagian System.", "Pilih Add Workspace, lalu masukkan nama. Kategori bisnis dan deskripsi dapat ditambahkan.", "Workspace yang baru dibuat langsung dipilih sebagai workspace aktif.", "Untuk mengganti workspace, gunakan pemilih nama workspace di bagian atas sidebar. Pemilih tersedia jika akun memiliki lebih dari satu workspace."] },
          { heading: "Contoh penggunaan", example: "Jika Anda mengelola hotel dan usaha laundry, buat Workspace “Hotel Pesisir” dan “Laundry Bersih”. Masukkan prospek pemasangan panel surya hotel hanya ketika “Hotel Pesisir” aktif. Dengan begitu, catatan hotel tidak tercampur dengan prospek pelanggan laundry.", note: "Sebelum menambah atau mengimpor catatan, periksa nama ruang kerja di sidebar. Akses ke ruang kerja bergantung pada keanggotaan akun Anda; data modul dimuat dalam lingkup ruang kerja aktif." },
        ],
      },
    ],
  },
  {
    id: "data",
    title: "Data dan hubungan pelanggan",
    description: "Kelola prospek, orang, organisasi, dan pelanggan tanpa membuat catatan yang keliru.",
    articles: [
      {
        id: "leads",
        title: "Leads (Prospek)",
        summary: "Catat calon pelanggan dan ikuti kemajuan komunikasi sampai hasil penjualan diketahui.",
        sections: [
          { heading: "Lead dan Customer berbeda", paragraphs: ["Leads adalah daftar pusat orang yang menampung prospek serta record Contacts lama yang tetap dipertahankan. Customers — Dealing masih merupakan jenis record tersendiri pada implementasi saat ini; mengganti status Lead ke Won / Customer belum membuat relasi customer atau transaksi otomatis.", "Anda dapat membuat orang langsung dengan status Won / Customer jika transaksi sudah terjadi, tetapi Customer profile dan transaksi belum menjadi satu identitas kanonis yang tersinkron otomatis. Jangan membuat record kedua tanpa memeriksa Leads terlebih dahulu."] },
          { heading: "Menambahkan dan melengkapi Lead", steps: ["Pastikan workspace aktif benar, lalu buka Leads — All Prospects dan pilih Add Person.", "Isi Customer Name. Nama adalah satu-satunya field wajib; nomor telepon dan email boleh kosong.", "Tambahkan Phone Number, Email Address, Company / Business, Database Source (teks bebas), Status, Temperature, Priority, Address / Location, Date of Birth, atau Notes jika diketahui.", "Simpan. Gunakan edit pada baris untuk memperbarui informasi; gunakan nama untuk membuka profil."] },
          { heading: "Status, pencarian, dan pagination", paragraphs: ["Gunakan tepat tujuh status: New, First Contact, Follow Up, Interested, Negotiation, Won / Customer, dan Lost / No Deal. Status dapat dipilih langsung; urutan ini contoh, bukan alur wajib. Riwayat percobaan kontak berulang tidak diwakili status Follow Up 1/2/3.", "Leads memuat 100 record per halaman secara default dan menawarkan pemilih ukuran halaman. Search dan filter status diterapkan ke query Supabase lintas record workspace; gunakan Previous / Next untuk menjelajah hasil. Urutan stabil berdasarkan waktu pembuatan lalu ID.", "Database Source menerima teks bebas seperti Chery, BYD, FSI, CBN, atau Beverage Distributor. Date of Birth dapat disimpan, tetapi pengingat ulang tahun tahunan belum tersedia."] },
          { heading: "Hubungan dengan modul lain", paragraphs: ["Record Contacts yang sudah ada tetap tersimpan dan ditampilkan dalam daftar Leads; menu Contacts terpisah disembunyikan. Pencocokan email atau telepon tidak otomatis menggabungkan record duplikat.", "Task, Calendar, Activity, dan Follow-up dapat memilih Lead/Contact/Customer dari daftar pilihan. Company / Business pada Lead masih berupa teks dan bukan relasi bisnis formal."] },
          { heading: "Contoh", example: "Pemilik hotel bertanya tentang pemasangan panel surya. Hotel itu masih calon pembeli, jadi buat Lead atas nama pemilik, masukkan nama hotel pada kolom Company / business, catat cara menghubunginya, lalu atur status awal New. Setelah dihubungi, catat percakapan sebagai Activity dan jadwalkan Follow-up." },
          { heading: "Menghapus dan memulihkan", paragraphs: ["Pilih ikon hapus pada baris untuk memindahkan Lead ke Trash. Ini penghapusan sementara, bukan penghapusan permanen. Buka Trash pada ruang kerja yang sama untuk memulihkan catatan atau menghapusnya secara permanen. Penghapusan permanen tidak dapat dibatalkan."] },
        ],
      },
      {
        id: "contacts",
        title: "Data Contacts lama",
        summary: "Data kontak lama tetap dipertahankan dan ditampilkan di daftar Leads.",
        sections: [
          { heading: "Data dipertahankan", paragraphs: ["Contacts bukan lagi menu pembuatan terpisah. Record Contacts lama tidak dihapus dari Supabase dan query Leads memasukkannya bersama Leads untuk pencarian, filter status, serta pagination.", "Record yang berasal dari Contacts dapat memiliki field lama seperti position. Duplikat yang memiliki email atau telepon sama belum digabungkan; periksa detail sebelum membuat orang baru."] },
          { heading: "Menambah orang baru", steps: ["Gunakan Leads — All Prospects untuk semua orang baru, termasuk contact bisnis.", "Masukkan nama; tambahkan telepon/email bila tersedia.", "Gunakan Company / Business sebagai deskripsi teks sementara dan Database Source untuk asal data.", "Buat atau edit record Companies / Businesses secara terpisah bila perlu menyimpan profil organisasi."] },
        ],
      },
      {
        id: "companies",
        title: "Companies / Businesses (Perusahaan / Bisnis)",
        summary: "Catat profil organisasi yang menjadi tempat bekerja para Contact atau prospek.",
        sections: [
          { heading: "Informasi perusahaan", paragraphs: ["Company mewakili organisasi atau bisnis, bukan seseorang. Contohnya hotel, restoran, vila, usaha laundry, distributor, dan gudang.", "Formulir Company saat ini menyediakan nama bisnis (wajib), kategori bisnis, website, telepon, email, dan catatan. Alamat dan industri khusus tidak tersedia di formulir Company saat ini; jangan mengandalkan kolom alamat pada Lead/Contact sebagai alamat perusahaan terstruktur."] },
          { heading: "Membuat dan menghubungkan", steps: ["Pilih ruang kerja yang tepat, buka Companies / Businesses, lalu pilih Add Company.", "Masukkan nama organisasi dan informasi yang tersedia, kemudian simpan.", "Isi nama bisnis pada kolom Company di Lead atau Contact secara konsisten. Kolom tersebut adalah teks biasa, bukan relasi Company yang dipilih dari daftar.", "Edit catatan Company dari daftar jika informasi profil berubah."] },
          { heading: "Catatan hubungan", paragraphs: ["Satu perusahaan dapat memiliki banyak orang, tetapi aplikasi belum menyediakan alat khusus untuk mengelola hierarki kontak atau mengaitkan beberapa Contact melalui relasi formal. Profil dapat menampilkan Company dengan mencocokkan nama yang tersimpan, bila data cocok."] },
        ],
      },
      {
        id: "customers",
        title: "Customers (Pelanggan)",
        summary: "Kelola profil orang atau bisnis yang sudah menjadi pelanggan.",
        sections: [
          { heading: "Pelanggan dan calon pelanggan", paragraphs: ["Customers — Dealing menampung record customer yang sudah dibuat. Pipeline status Won / Customer belum mengonversi atau menautkan Lead ke Customers secara otomatis. Formulir Customer mewajibkan nama; phone dan email opsional.", "Sebelum membuat Customer, cari orang pada Leads agar Anda tidak tanpa sengaja membuat identitas ganda. Workflow konversi kanonis dan transaksi multi-riwayat belum tersedia."] },
          { heading: "Riwayat dan hubungan", paragraphs: ["Pilih nama Customer untuk membuka profil. Profil berusaha menemukan catatan orang yang memiliki ID, nomor telepon, WhatsApp, atau email yang cocok, beserta jadwal dan riwayat perubahan yang terkait menurut data tersimpan.", "Tasks, Calendar, Activities, dan Follow-ups dapat dikaitkan dengan pilihan Lead/Contact/Customer melalui kolom Customer / Lead. Pastikan pilihan yang benar sebelum menyimpan agar riwayat dapat ditelusuri."] },
          { heading: "Menjaga hubungan", bullets: ["Perbarui informasi kontak dan status pelanggan.", "Catat percakapan nyata pada Activities; gunakan Follow-ups untuk pengingat pekerjaan berikutnya.", "Jangan membuat Customer baru hanya untuk mengganti status Lead, kecuali Anda memang mengelola catatan pelanggan terpisah."] },
        ],
      },
    ],
  },
  {
    id: "aktivitas-penjualan",
    title: "Aktivitas dan pekerjaan penjualan",
    description: "Rencanakan pekerjaan, catat interaksi, dan tindak lanjuti prospek.",
    articles: [
      {
        id: "tasks",
        title: "Tasks (Tugas)",
        summary: "Daftar pekerjaan yang perlu diselesaikan, dengan tenggat dan prioritas bila diperlukan.",
        sections: [
          { heading: "Membuat tugas", steps: ["Buka Tasks dan pilih Add Task.", "Masukkan judul tugas. Deskripsi dapat dicatat pada kolom Description.", "Pilih Lead, Contact, atau Customer dari Customer / Lead jika tugas berkaitan dengan catatan tersebut; pilihan dapat dibiarkan kosong.", "Tambahkan Due date, Priority (Low, Medium, High, Urgent), dan Status (Pending, In Progress, Completed, Cancelled) bila sesuai.", "Simpan, lalu gunakan edit untuk memperbarui tugas."] },
          { heading: "Hal yang perlu diketahui", paragraphs: ["Tidak ada kolom Assigned user pada formulir Task saat ini. Tasks memiliki status dan tanggal jatuh tempo, tetapi daftar tidak menyediakan dasbor tugas harian atau pengingat otomatis khusus. Gunakan pencarian dan periksa tanggal/status pada daftar.", "Tugas yang berkaitan dengan pelanggan dapat ditampilkan di profil jika nilai Customer / Lead tersimpan dan dapat dicocokkan."] },
          { heading: "Contoh", example: "“Kirim revisi penawaran ke Hotel Pesisir” dengan tenggat 28 November, prioritas High, status Pending, dan Lead terkait. Setelah selesai, ubah status menjadi Completed." },
        ],
      },
      {
        id: "calendar",
        title: "Calendar (Kalender)",
        summary: "Catat agenda bertanggal seperti rapat atau kunjungan lokasi.",
        sections: [
          { heading: "Membuat agenda", steps: ["Buka Calendar dan pilih Add Event.", "Masukkan judul, tanggal, jenis agenda (Meeting, Appointment, Reminder, Other), dan deskripsi bila diperlukan.", "Pilih Lead, Contact, atau Customer pada Customer / Lead untuk mengaitkan agenda, jika relevan.", "Simpan. Edit catatan untuk memperbarui detail atau tanggal."] },
          { heading: "Kemampuan saat ini", paragraphs: ["Formulir menyimpan tanggal tanpa waktu mulai/selesai, lokasi terstruktur, undangan peserta, sinkronisasi kalender eksternal, atau pengingat otomatis. Calendar saat ini tampil sebagai daftar catatan, bukan tampilan kalender bulanan/mingguan. Follow-ups juga disimpan sebagai catatan tersendiri, bukan otomatis menjadi acara Calendar."] },
          { heading: "Mencegah agenda terlewat", bullets: ["Periksa daftar Calendar dan Tasks secara rutin.", "Tuliskan waktu, lokasi, dan instruksi penting di judul atau deskripsi karena kolom waktu dan lokasi khusus belum tersedia.", "Catat hasil pertemuan sebagai Activity setelah agenda berlangsung."] },
          { heading: "Contoh", example: "Buat agenda “Survei atap Hotel Pesisir”, tanggal kunjungan, jenis Appointment, pilih Lead hotel, lalu tulis titik temu dan kebutuhan akses di deskripsi." },
        ],
      },
      {
        id: "activities",
        title: "Activities (Aktivitas)",
        summary: "Riwayat interaksi bisnis yang dilakukan dengan Lead atau Customer.",
        sections: [
          { heading: "Interaksi yang dapat dicatat", paragraphs: ["Activity mencatat komunikasi atau interaksi bisnis, bukan tindakan pengguna di dalam aplikasi. Jenis yang tersedia: Phone Call, WhatsApp, Email, Meeting, Site Visit, Presentation, Follow-up, Note, dan Other. Ini adalah catatan manual; aplikasi tidak mengirim pesan atau melakukan panggilan dari formulir ini."] },
          { heading: "Mencatat interaksi", steps: ["Buka Activities, lalu pilih Add Activity.", "Isi Subject, pilih jenis Activity, dan masukkan tanggal serta waktu bila diketahui.", "Pilih Lead, Contact, atau Customer pada Customer / Lead agar interaksi berkaitan dengan catatan tersebut.", "Catat ringkasan percakapan, kebutuhan, keputusan, dan langkah berikutnya pada Description.", "Simpan. Buka profil orang terkait untuk membaca riwayat yang dapat dicocokkan."] },
          { heading: "Activities bukan Activity Log", paragraphs: ["Activities adalah catatan interaksi dengan pelanggan atau bisnis, seperti panggilan dan rapat. Activity Log adalah riwayat perubahan yang dilakukan pada catatan di CRM, seperti pembuatan, perubahan, pemulihan, atau penghapusan. Activity tidak otomatis merekam setiap tindakan aplikasi dan Activity Log bukan catatan percakapan."] },
        ],
      },
      {
        id: "followups",
        title: "Follow-ups (Tindak Lanjut)",
        summary: "Catat langkah komunikasi berikutnya agar prospek tidak terlupakan.",
        sections: [
          { heading: "Membuat tindak lanjut", steps: ["Buka Follow-ups dan pilih Add Follow-up.", "Isi Subject, pilih tanggal Follow-up, lalu pilih status Upcoming, Completed, atau Cancelled.", "Pilih Lead, Contact, atau Customer terkait melalui Customer / Lead bila tersedia.", "Tambahkan konteks pada Notes, lalu simpan. Perbarui status setelah tindak lanjut dilakukan."] },
          { heading: "Jadwal dan pengingat", paragraphs: ["Daftar menyimpan tanggal dan status, tetapi belum menyediakan pengingat/notifikasi otomatis, tampilan khusus overdue, atau pemisahan otomatis antara agenda mendatang dan yang lewat. Cari dan periksa tanggal serta status secara berkala. Follow-up tidak otomatis membuat Task atau Calendar event."] },
          { heading: "Contoh", example: "Buat tindak lanjut “Tanyakan keputusan penawaran panel surya” untuk tiga hari setelah proposal dikirim. Buat juga catatan “Balas pesan WhatsApp yang belum dijawab” dengan tanggal dan Lead yang tepat." },
        ],
      },
      {
        id: "pipeline",
        title: "Pipeline",
        summary: "Tinjau dan ubah status Lead pada tahap penjualan yang tersedia.",
        sections: [
          { heading: "Tahap yang tersedia", paragraphs: ["Pipeline membaca record Leads dan Contacts lama dalam workspace aktif. Status yang tersedia tepat tujuh: New, First Contact, Follow Up, Interested, Negotiation, Won / Customer, dan Lost / No Deal. Follow Up adalah status proses penjualan, bukan nomor percobaan komunikasi.", "Perpindahan status fleksibel; pengguna dapat memilih tahap yang sesuai tanpa wajib mengikuti tahapan berurutan."] },
          { heading: "Mengelola kemajuan", steps: ["Buka Pipeline untuk melihat orang di workspace aktif.", "Gunakan filter Status dan pencarian; query mencakup seluruh dataset dan ditampilkan dalam halaman.", "Ubah pilihan status pada baris. Pembaruan disimpan pada record yang sama dan ditampilkan pada Leads setelah dimuat ulang.", "Catat percakapan di Activities dan rencanakan langkah berikutnya melalui Tasks atau Follow-ups."] },
          { heading: "Batasan dan interpretasi", paragraphs: ["Pipeline bukan tempat membuat Lead baru dan tidak membuat Customer secara otomatis. Won dan Lost adalah nilai status Lead, bukan catatan transaksi atau bukti konversi Customer. Tidak ada nilai nominal deal, probabilitas, atau ringkasan nilai penjualan pada Pipeline saat ini."] },
          { heading: "Contoh alur", example: "Contoh: New → First Contact → Interested → Negotiation → Won / Customer setelah transaksi berhasil. Ini hanya contoh, bukan urutan wajib. Orang yang transaksinya sudah berhasil dapat dibuat langsung dengan status Won / Customer. Status Won / Customer saat ini tidak membuat record Customer atau transaksi otomatis." },
        ],
      },
    ],
  },
  {
    id: "pengelolaan",
    title: "Pelaporan, berkas, dan pengelolaan data",
    description: "Pahami alat yang tersedia untuk ekspor, pemulihan, dan peninjauan perubahan.",
    articles: [
      {
        id: "reports",
        title: "Reports (Laporan)",
        summary: "Menu Reports belum menyediakan laporan analitik.",
        sections: [
          { heading: "Ketersediaan saat ini", paragraphs: ["Halaman Reports masih berupa placeholder dan belum menyediakan analitik sumber/status Lead, pertumbuhan Customer, prioritas bisnis, performa Follow-up, transaksi, nilai penjualan, atau aktivitas. Jangan gunakan halaman ini untuk mengambil angka.", "Dashboard berbeda dari Reports: Dashboard menunjukkan hitungan aktual workspace (bukan tren atau laporan historis), sedangkan Reports belum menghasilkan analisis."] },
          { heading: "Sebelum fitur tersedia", bullets: ["Periksa catatan sumber pada modul Leads, Customers, Tasks, Activities, Follow-ups, atau Pipeline.", "Tahap Won/Lost adalah status Lead saat ini, bukan penghitungan pendapatan atau transaksi.", "Data yang ada di satu ruang kerja tidak boleh diasumsikan tercampur dengan ruang kerja lain."] },
        ],
      },
      {
        id: "import-export",
        title: "Import / Export (Impor / Ekspor)",
        summary: "Impor data kontak dari spreadsheet, CSV, PDF, dan gambar ke Leads pada workspace aktif.",
        sections: [
          { heading: "Format dan privasi", paragraphs: ["Smart Import menerima XLSX, XLS, CSV, PDF, JPG, JPEG, dan PNG (maksimal 20 MB; PDF maksimal 20 halaman; maksimal 10.000 baris). Spreadsheet dan CSV dibaca di browser. PDF diproses dengan PDF.js dan dokumen/gambar yang memerlukan OCR menggunakan Tesseract.js di browser. File asli tidak diunggah atau disimpan ke Supabase Storage dan tidak dikirim ke OpenAI, Gemini, atau API AI eksternal. Browser dapat mengunduh worker dan model OCR; isi file tetap diproses di perangkat. Hanya data yang dipilih dan dikonfirmasi dikirim ke Supabase."] },
          { heading: "Mengimpor data", steps: ["Pilih workspace tujuan yang aktif, lalu buka Import / Export.", "Tarik file ke area Smart Import atau tekan Browse Files. Data diimpor sebagai Leads; fitur Export CSV tetap tersedia untuk modul yang dipilih.", "Periksa mapping Nama dan Nomor Telepon. Mapping dapat diubah manual; data dapat diedit, dihapus, atau dipilih per baris sebelum disimpan.", "Nama dan nomor telepon wajib valid. Status Lead baru menjadi New jika file tidak menyediakan status.", "Tinjau jumlah valid, tidak valid, dan duplikat. Tekan Confirm Import hanya setelah menyetujui preview. Import berjalan berurutan dalam batch terbatas dan melaporkan keberhasilan/kegagalan per baris."] },
          { heading: "Mengekspor dan menjaga data", steps: ["Pilih modul yang akan diekspor dan pastikan ruang kerja aktif benar.", "Pilih Export CSV untuk mengunduh file catatan modul tersebut.", "Simpan hasil di lokasi yang dikelola dengan aman dan batasi akses sesuai kebijakan bisnis."] },
          { heading: "Duplikasi dan impor data lama", paragraphs: ["Deteksi duplikat menggunakan nomor telepon yang dinormalisasi dan email; nama yang sama saja tidak dianggap duplikat. Pilihan default adalah Skip Duplicate. Import New Records menambahkan record baru tanpa menimpa record lama, sedangkan Review Manually memungkinkan Anda memilih duplikat satu per satu.", "Tombol Migrate browser data adalah alat terpisah untuk record browser lama. Hasil migrasi melaporkan yang berhasil, sudah ada, dan gagal; data sumber browser dipertahankan."] },
        ],
      },
      {
        id: "trash",
        title: "Trash (Sampah)",
        summary: "Temukan, pulihkan, atau hapus permanen catatan yang sebelumnya dihapus.",
        sections: [
          { heading: "Penghapusan sementara dan permanen", paragraphs: ["Ikon hapus pada catatan yang mendukung penghapusan memindahkan catatan ke Trash (soft delete). Catatan tidak tampil di daftar aktif, tetapi masih dapat dipulihkan. Trash hanya menampilkan catatan yang dihapus dari ruang kerja aktif.", "Pilih Restore untuk mengembalikan catatan. Pilih hapus permanen untuk menghapus tanpa pemulihan; aplikasi meminta konfirmasi dan tindakan ini tidak dapat dibatalkan."] },
          { heading: "Menemukan dan memulihkan", steps: ["Pilih ruang kerja tempat catatan berada.", "Buka Trash dan cari catatan menggunakan kolom pencarian.", "Pastikan nama dan detail catatan benar, lalu pilih Restore.", "Kembali ke modul asal untuk menemukan catatan yang dipulihkan."] },
          { heading: "Batasan", paragraphs: ["Trash mengikuti ruang kerja aktif. Jika catatan tidak ditemukan, periksa ruang kerja dan pencarian. Activity Log tidak dicantumkan sebagai catatan CRM yang dapat dipulihkan, dan Workspace sendiri tidak memiliki aksi hapus dari daftar Workspaces saat ini."] },
        ],
      },
      {
        id: "activity-log",
        title: "Activity Log (Log Aktivitas)",
        summary: "Riwayat perubahan catatan CRM, terpisah dari interaksi dengan pelanggan.",
        sections: [
          { heading: "Informasi yang tersedia", paragraphs: ["Activity Log menampilkan hingga 200 perubahan CRM terbaru untuk ruang kerja yang dipilih. Perubahan yang dicatat meliputi pembuatan, pembaruan, penghapusan sementara, pemulihan, dan penghapusan permanen. Entri berisi jenis modul, tindakan, waktu kejadian, dan ID catatan.", "Daftar saat ini tidak menampilkan nama orang yang melakukan tindakan, rincian nilai sebelum/sesudah perubahan, dan tidak menyediakan filter atau pencarian berdasarkan pelaku. Karena itu, log tidak selalu dapat memastikan siapa yang melakukan perubahan atau nilai apa yang berubah."] },
          { heading: "Memeriksa perubahan", bullets: ["Pastikan ruang kerja yang benar aktif, lalu buka Activity Log.", "Tinjau modul, tindakan, waktu, dan ID catatan pada entri terbaru.", "Buka modul terkait untuk memeriksa catatan yang sekarang tersimpan.", "Jika catatan hilang, periksa Trash pada ruang kerja yang sama."] },
          { heading: "Activity Log bukan Activities", paragraphs: ["Activities adalah interaksi bisnis yang dimasukkan pengguna, seperti panggilan, WhatsApp, email, rapat, dan catatan. Activity Log merekam tindakan tertentu pada catatan CRM. Keduanya memiliki tujuan dan sumber yang berbeda."] },
        ],
      },
      {
        id: "menu-lain",
        title: "Menu lain: System status, Settings, Profile, User Management",
        summary: "Menjelaskan fungsi yang masih berupa layar dasar, agar tidak disalahartikan sebagai pengaturan aktif.",
        sections: [
          { heading: "Status yang sebenarnya", paragraphs: ["System status saat ini tidak menampilkan rincian status sistem. Settings, Profile, dan User Management saat ini memakai formulir catatan umum dengan kolom sederhana; menu ini belum menjadi panel pengaturan preferensi aplikasi, editor profil akun masuk, atau pengelola anggota dan izin tim.", "Jangan menyimpan kata sandi, kunci, atau informasi sensitif ke kolom catatan umum. Perubahan pada catatan di modul tersebut bukan perubahan konfigurasi akun maupun izin akses. Pengelolaan akses ruang kerja mengikuti akun dan keanggotaan yang tersedia pada aplikasi."] },
        ],
      },
    ],
  },
  {
    id: "alur-kerja",
    title: "Memahami Alur Kerja CRM",
    description: "Contoh langkah praktis untuk rutinitas penjualan sehari-hari.",
    articles: [
      {
        id: "alur-lead-customer",
        title: "Alur 1: Dari Lead baru sampai Customer",
        summary: "Catat prospek dan interaksi secara bertahap; registrasi Customer dilakukan terpisah.",
        sections: [
          { heading: "Langkah-langkah", steps: ["Terima informasi calon pelanggan dari telepon, pameran, rujukan, atau sumber lain.", "Buat satu record orang di Leads pada workspace yang benar. Isi nama; phone/email opsional.", "Isi Database Source dengan sumber bebas, misalnya Chery, BYD, FSI, CBN, atau Beverage Distributor.", "Pilih status sesuai kondisi nyata. Contoh New → First Contact → Interested → Negotiation → Won / Customer hanyalah contoh, bukan alur wajib.", "Gunakan tombol WhatsApp pada baris Leads jika nomor tersedia untuk membuka WhatsApp; tindakan ini membuka aplikasi/website WhatsApp dan tidak mengirim pesan otomatis.", "Catat komunikasi secara manual pada Activities dan buat Follow-up atau Task terpisah bila diperlukan.", "Jika transaksi berhasil, status Lead dapat diatur Won / Customer dan Customer dapat dicatat di modul Customers. Sinkronisasi identitas Customer serta pencatatan transaksi berulang belum otomatis tersedia."] },
        ],
      },
      {
        id: "rutinitas-harian",
        title: "Alur 2: Rutinitas penjualan harian",
        summary: "Urutan kerja harian yang memanfaatkan daftar yang memang tersedia.",
        sections: [
          { heading: "Awal, selama, dan akhir hari", steps: ["Periksa nama workspace aktif dan tinjau metrik Dashboard yang dihitung dari record aktif.", "Buka Leads dan cari orang baru atau yang perlu diperbarui; gunakan pencarian/status filter dan halaman berikutnya bila perlu.", "Periksa Pipeline dan ubah status jika ada perkembangan.", "Buka Calendar, Tasks, dan Follow-ups untuk meninjau jadwal serta status. Follow-up due/overdue belum menjadi notifikasi otomatis.", "Hubungi orang dan catat hasil komunikasi pada Activities.", "Perbarui record setelah pekerjaan selesai. Reports belum menyediakan laporan analitik."] },
        ],
      },
      {
        id: "banyak-kontak",
        title: "Alur 3: Satu perusahaan dengan banyak Contact",
        summary: "Pisahkan catatan organisasi dari beberapa orang yang bekerja di dalamnya.",
        sections: [
          { heading: "Contoh struktur pencatatan", steps: ["Buat satu Company bernama “Hotel Pesisir” dan lengkapi profil bisnis yang tersedia.", "Buat Contact “Rani” dengan jabatan Pemilik.", "Buat Contact “Bima” dengan jabatan General Manager.", "Buat Contact “Sari” dengan jabatan Manajer Pembelian.", "Buat Contact “Dewi” dengan jabatan Finance.", "Masukkan nama Company yang sama pada kolom Company setiap Contact agar mudah dikenali."] },
          { heading: "Batasan hubungan", paragraphs: ["Kolom Company pada Contact merupakan teks, bukan hubungan database yang dipilih dari Company. MY CRM saat ini tidak menyediakan daftar kontak perusahaan bertingkat. Gunakan ejaan nama bisnis yang konsisten dan simpan cara menghubungi setiap orang pada Contact masing-masing."] },
        ],
      },
      {
        id: "pulihkan-data",
        title: "Alur 4: Memulihkan data yang dihapus",
        summary: "Gunakan Trash untuk memulihkan catatan yang dihapus sementara.",
        sections: [
          { heading: "Langkah pemulihan", steps: ["Aktifkan Workspace tempat catatan sebelumnya berada.", "Buka Trash dan cari berdasarkan nama atau informasi pada catatan.", "Periksa bahwa catatan yang dipilih benar.", "Pilih Restore. Data kembali ke modul asal pada Workspace tersebut.", "Jika tidak ditemukan, periksa kata pencarian dan Workspace. Catatan yang telah dihapus permanen tidak dapat dipulihkan melalui Trash."] },
        ],
      },
      {
        id: "banyak-bisnis",
        title: "Alur 5: Mengelola beberapa bisnis",
        summary: "Pisahkan data bisnis dengan ruang kerja dan periksa pilihan aktif setiap kali berpindah.",
        sections: [
          { heading: "Contoh penggunaan", steps: ["Buat Workspace “Villa Mentari” dan Workspace “Restoran Dapur Kita”.", "Pilih Villa Mentari sebelum mencatat pemilik villa, prospek, tugas survei, atau tindak lanjut villa.", "Ganti ke Restoran Dapur Kita sebelum membuat catatan restoran.", "Saat ekspor atau impor, periksa lagi Workspace aktif karena operasi berkas menggunakan ruang kerja tersebut.", "Gunakan Activity Log dan Trash hanya setelah memastikan ruang kerja yang sesuai."] },
          { heading: "Mengapa perlu diperiksa", paragraphs: ["Data modul dibatasi oleh Workspace aktif. Kesalahan memilih ruang kerja dapat membuat catatan disimpan pada bisnis yang salah atau tidak terlihat pada daftar bisnis yang sedang dibuka. Mengganti Workspace tidak memindahkan atau menggabungkan catatan."] },
        ],
      },
    ],
  },
  {
    id: "hubungan-data",
    title: "Memahami hubungan data",
    description: "Gambaran ruang lingkup catatan dan cara modul terhubung di MY CRM.",
    articles: [
      {
        id: "relasi-data",
        title: "Peta hubungan data CRM",
        summary: "Workspace membatasi kumpulan catatan; beberapa hubungan bersifat pilihan sederhana atau pencocokan data.",
        sections: [
          { heading: "Gambaran umum", diagram: "Workspace aktif\n├── Leads — daftar pusat untuk orang dan Contacts lama\n├── Customers — record pelanggan yang dikelola terpisah saat ini\n├── Companies / Businesses\n├── Follow-ups, Tasks, Calendar, Activities\n└── Pipeline — tampilan status Leads\n\nDashboard: hitungan aktif dari workspace · Reports: placeholder" },
          { heading: "Hubungan yang tersedia", bullets: ["Record Leads dan Contacts lama ditampilkan bersama di daftar Leads; record lama tidak dihapus. Pencocokan email/telepon belum menggabungkan duplikat.", "Pipeline membaca status record Leads/Contacts dan memperbarui record sumber; bukan entitas peluang/deal terpisah.", "Tasks, Calendar, Activities, dan Follow-ups memiliki field pilihan Customer / Lead. Hubungan yang muncul di profil dicari berdasarkan ID atau kecocokan field yang tersedia; ini bukan relasi bisnis many-to-many.", "Company / Business pada Lead masih disimpan sebagai teks. Profil bisnis, relasi banyak orang, transaksi berulang, dan integrasi status Customer belum tersedia.", "Dashboard menghitung data dari workspace; Reports masih placeholder. Birthday reminders tahunan tidak dibuat otomatis dari Date of Birth."] },
          { heading: "Istilah dan batas fitur", paragraphs: ["Person adalah identitas orang; Lead adalah status/proses prospek; Customer berarti orang yang berhasil bertransaksi; Business adalah organisasi; Priority adalah penilaian potensi; Transaction adalah pembelian; Follow-up adalah rencana komunikasi berikutnya; Activity adalah catatan komunikasi. Saat ini status, customer record, dan transaksi belum menjadi satu relasi kanonis; kelola dengan hati-hati dan hindari duplikasi."] },
        ],
      },
    ],
  },
];

const faq = [
  ["Mengapa Lead saya tidak muncul di Customers?", "Pipeline status Won / Customer belum membuat Customer record otomatis. Customers masih berupa modul record terpisah; cari orang terlebih dahulu sebelum membuat record baru."],
  ["Mengapa Lead muncul di Leads tetapi tidak di Pipeline?", "Pipeline membaca Leads dan Contacts lama pada workspace aktif. Periksa workspace, pencarian, dan filter Status."],
  ["Apa perbedaan Leads dan Contacts?", "Leads adalah daftar pusat orang. Contacts tidak lagi memiliki menu tersendiri; record Contacts lama tetap ditampilkan bersama Leads. Pencocokan nomor/email tidak menggabungkan duplikat otomatis."],
  ["Apa perbedaan Contacts dan Companies?", "Contact mewakili orang; Company mewakili organisasi. Kolom Company pada Contact saat ini berupa teks, bukan tautan formal."],
  ["Mengapa saya memerlukan Workspace?", "Workspace memisahkan kumpulan catatan bisnis. Data modul dan alat seperti Trash serta Activity Log mengikuti Workspace aktif."],
  ["Di mana saya melihat tugas harian?", "Buka Tasks dan periksa tanggal, prioritas, serta status. Calendar menampilkan agenda bertanggal. Belum ada tampilan ringkasan tugas hari ini atau pengingat otomatis."],
  ["Bagaimana mengetahui pelanggan yang perlu ditindaklanjuti?", "Dashboard menghitung Pending dan Overdue Follow-ups berdasarkan tanggal dan status Upcoming. Follow-ups juga dapat dibuka dari sidebar; notifikasi otomatis belum tersedia."],
  ["Apa yang terjadi ketika saya menghapus Lead?", "Lead dipindahkan ke Trash (penghapusan sementara). Dari sana, pulihkan atau hapus permanen setelah konfirmasi."],
  ["Dapatkah saya memulihkan data yang dihapus?", "Ya, selama catatan masih ada di Trash. Pilih Workspace asal, cari catatan, lalu pilih Restore. Penghapusan permanen tidak dapat dibatalkan."],
  ["Apa perbedaan Activities dan Activity Log?", "Activities mencatat interaksi bisnis seperti panggilan dan rapat. Activity Log mencatat tindakan tertentu pada catatan CRM."],
  ["Mengapa angka Dashboard berbeda dari Leads?", "Dashboard menghitung record aktif dalam workspace, sedangkan Leads dapat memakai pencarian/status filter. Hapus filter dan pastikan workspace sama sebelum membandingkan."],
  ["Bagaimana mengimpor database orang?", "Gunakan CSV dengan header name sebagai kolom wajib. Impor sebagai Leads pada workspace aktif; phone, email, source, dan dateOfBirth opsional. Impor menambah record tanpa deteksi duplikasi otomatis."],
] as const;

const glossary = [
  ["CRM", "Sistem untuk mengelola informasi pelanggan, prospek, komunikasi, dan pekerjaan penjualan. MY CRM menyimpan data dalam Workspace."],
  ["Lead", "Calon pelanggan yang masih dijajaki. Contoh: pemilik hotel yang bertanya tentang panel surya."],
  ["Prospect", "Istilah umum untuk calon pembeli; di MY CRM biasanya dicatat sebagai Lead."],
  ["Contact", "Record orang lama. Contacts tidak lagi memiliki menu sendiri; record lama tetap muncul bersama Leads."],
  ["Company", "Catatan organisasi atau bisnis, misalnya hotel, restoran, atau distributor."],
  ["Customer", "Catatan orang atau bisnis yang sudah menjadi pelanggan. Lead tidak otomatis menjadi Customer."],
  ["Workspace", "Ruang kerja untuk memisahkan catatan satu bisnis dari bisnis lainnya."],
  ["Pipeline", "Tampilan status penjualan Leads. Bukan sistem deal terpisah pada versi ini."],
  ["Opportunity", "Peluang penjualan. Istilah ini dapat dipakai untuk peluang Lead, tetapi MY CRM belum memiliki catatan Opportunity tersendiri."],
  ["Conversion", "Perubahan calon pelanggan menjadi pelanggan. Status Won / Customer belum otomatis membuat Customer record atau transaksi."],
  ["Database Source", "Teks bebas yang mencatat asal data orang, misalnya Chery, BYD, FSI, CBN, atau distributor minuman."],
  ["Follow-up", "Tindak lanjut yang dijadwalkan, misalnya menanyakan keputusan atas proposal."],
  ["Activity", "Catatan interaksi bisnis, misalnya panggilan, email, rapat, atau kunjungan."],
  ["Task", "Pekerjaan yang perlu dilakukan, misalnya menyiapkan penawaran sebelum tanggal tertentu."],
  ["Deal", "Kesepakatan atau transaksi penjualan. Pipeline saat ini tidak menyimpan deal atau nilai transaksi tersendiri."],
  ["Won / Customer", "Status Lead bahwa peluang berhasil menurut proses tim; belum otomatis membuat transaksi atau Customer record."],
  ["Lost", "Status Lead bahwa peluang tidak berlanjut menurut proses tim."],
  ["Soft Delete", "Penghapusan sementara: catatan dipindahkan ke Trash sehingga dapat dipulihkan."],
  ["Restore", "Mengembalikan catatan dari Trash ke modul asal."],
  ["Import", "Memasukkan catatan dari file CSV. Impor CSV tidak menimpa atau mendeteksi duplikasi otomatis."],
  ["Export", "Mengunduh catatan modul dan Workspace aktif sebagai file CSV."],
  ["Activity Log", "Riwayat tindakan tertentu pada catatan CRM, misalnya pembuatan atau perubahan; berbeda dari catatan komunikasi Activities."],
] as const;

const troubleshooting = [
  ["Tidak dapat masuk", "Pastikan alamat akun dan informasi masuk benar, lalu coba lagi. Periksa koneksi internet. Jika sesi kedaluwarsa, masuk kembali. Aplikasi tidak menampilkan saluran dukungan khusus."],
  ["Tidak ada Workspace terpilih", "Buka Workspaces dan buat ruang kerja jika daftar kosong. Jika sebelumnya tersedia, pastikan Anda masuk dengan akun yang memiliki akses dan coba muat ulang aplikasi."],
  ["Data tidak terlihat", "Pastikan Workspace aktif benar, hapus teks pencarian, dan periksa apakah catatan berada di Trash. Pastikan juga formulir berhasil disimpan tanpa pesan kesalahan."],
  ["Lead tidak muncul di modul yang diharapkan", "Periksa workspace dan filter status. Leads mencakup Contacts lama; Customer masih merupakan modul record terpisah dan tidak otomatis dibuat dari status Won / Customer."],
  ["Impor gagal", "Gunakan CSV dengan baris judul dan minimal satu baris data, header wajib name. Pastikan kolom tersebut berisi nama; phone dan email opsional. Impor menggunakan workspace aktif dan hanya menerima CSV."],
  ["Ada catatan duplikat", "Impor CSV tidak mendeteksi duplikasi. Cari nama, nomor telepon, atau email sebelum membuat atau mengimpor catatan. Tidak ada penggabungan duplikat otomatis."],
  ["Tidak dapat memulihkan catatan", "Pastikan Workspace asal aktif, cari dengan istilah yang lebih pendek, dan periksa bahwa catatan belum dihapus permanen. Catatan yang dihapus permanen tidak dapat dipulihkan melalui Trash."],
  ["Activity atau Follow-up tidak ditemukan", "Periksa Workspace, teks pencarian, tanggal, dan status. Pastikan catatan disimpan dan pilihan Lead/Customer yang benar dipilih. Activities dan Follow-ups adalah modul berbeda."],
  ["Masalah izin atau akses", "Pastikan masuk menggunakan akun yang benar dan Workspace tersedia pada daftar akun. Periksa apakah akun masih memiliki akses aktif. User Management saat ini bukan panel pengelolaan keanggotaan/izin."],
] as const;

const featureCards = [
  { title: "Dasar CRM", description: "Workspace, Dashboard, dan langkah memulai.", target: "mulai" },
  { title: "Data pelanggan", description: "Leads, Contacts, Companies, dan Customers.", target: "data" },
  { title: "Pekerjaan penjualan", description: "Tasks, Calendar, Activities, Follow-ups, dan Pipeline.", target: "aktivitas-penjualan" },
  { title: "Kelola data", description: "Reports, CSV, Trash, Activity Log, dan menu lainnya.", target: "pengelolaan" },
  { title: "Alur kerja", description: "Contoh rutinitas dan proses CRM sehari-hari.", target: "alur-kerja" },
  { title: "Referensi", description: "Hubungan data, istilah CRM, FAQ, dan solusi masalah.", target: "hubungan-data" },
];
const popularArticles = [
  ["alur-lead-customer", "Dari Lead baru sampai Customer"],
  ["workspaces", "Membuat dan memilih Workspace"],
  ["pipeline", "Tahap Pipeline yang tersedia"],
  ["import-export", "Mengimpor dan mengekspor CSV"],
  ["pulihkan-data", "Memulihkan data dari Trash"],
] as const;

function articleSearchText(article: Article) {
  return [article.title, article.summary, ...article.sections.flatMap(section => [
    section.heading ?? "", ...(section.paragraphs ?? []), ...(section.bullets ?? []),
    ...(section.steps ?? []), section.example ?? "", section.note ?? "", section.diagram ?? "",
  ])].join(" ").toLocaleLowerCase("id");
}

export default function HelpCenter() {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase("id");
  const matchingSections = useMemo(() => sections.map(section => ({
    ...section,
    articles: section.articles.filter(article => !normalizedQuery || articleSearchText(article).includes(normalizedQuery)),
  })).filter(section => section.articles.length > 0), [normalizedQuery]);
  const matchingFaq = faq.filter(([question, answer]) => !normalizedQuery || `${question} ${answer}`.toLocaleLowerCase("id").includes(normalizedQuery));
  const matchingGlossary = glossary.filter(([term, definition]) => !normalizedQuery || `${term} ${definition}`.toLocaleLowerCase("id").includes(normalizedQuery));
  const matchingTroubleshooting = troubleshooting.filter(([title, detail]) => !normalizedQuery || `${title} ${detail}`.toLocaleLowerCase("id").includes(normalizedQuery));
  const resultsCount = matchingSections.reduce((total, section) => total + section.articles.length, 0) + matchingFaq.length + matchingGlossary.length + matchingTroubleshooting.length;
  const hasSearch = Boolean(normalizedQuery);
  const navigableSections = hasSearch ? matchingSections : sections;

  return (
    <div className="help-center" id="help-top" lang="id">
      <section className="help-search-panel" aria-label="Pencarian panduan">
        <div className="help-search-copy">
          <span className="help-eyebrow"><BookOpen size={15} /> PUSAT PANDUAN</span>
          <h2>Bagaimana kami dapat membantu?</h2>
          <p>Cari panduan modul, alur kerja, istilah, dan jawaban pertanyaan umum.</p>
        </div>
        <label className="help-search">
          <Search size={19} aria-hidden="true" />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Cari panduan, misalnya “Lead” atau “impor CSV”" aria-label="Cari artikel bantuan" />
          {query && <button type="button" onClick={() => setQuery("")}>Hapus</button>}
        </label>
        {hasSearch && <p className="help-result-count" role="status">{resultsCount ? `${resultsCount} hasil ditemukan untuk “${query.trim()}”.` : `Tidak ada panduan yang cocok dengan “${query.trim()}”. Coba kata kunci lain.`}</p>}
      </section>

      {!hasSearch && <>
        <section className="help-section" aria-labelledby="help-start-title">
          <div className="help-section-heading"><div><span className="help-eyebrow">MULAI DI SINI</span><h2 id="help-start-title">Getting Started</h2><p>Ikuti panduan singkat untuk menyiapkan ruang kerja dan mulai menggunakan CRM.</p></div></div>
          <div className="help-start-card">
            <div><h3>Siapkan MY CRM untuk bisnis Anda</h3><p>Buat Workspace, pastikan ruang kerja yang benar aktif, lalu catat prospek, pelanggan, dan pekerjaan penjualan.</p></div>
            <a className="help-link-button" href="#memulai">Baca panduan memulai <span aria-hidden="true">→</span></a>
          </div>
        </section>

        <section className="help-section" aria-labelledby="help-categories-title">
          <div className="help-section-heading"><div><span className="help-eyebrow">JELAJAHI PANDUAN</span><h2 id="help-categories-title">Kategori fitur</h2><p>Pilih area aplikasi untuk melihat panduan yang berkaitan.</p></div></div>
          <div className="help-category-grid">{featureCards.map(card => <a className="help-category-card" href={`#${card.target}`} key={card.target}><strong>{card.title}</strong><span>{card.description}</span><small>Lihat panduan <span aria-hidden="true">→</span></small></a>)}</div>
        </section>

        <section className="help-section" aria-labelledby="help-popular-title">
          <div className="help-section-heading"><div><span className="help-eyebrow">SERING DICARI</span><h2 id="help-popular-title">Artikel populer</h2></div></div>
          <div className="help-popular-list">{popularArticles.map(([id, title]) => <a key={id} href={`#${id}`}>{title}<span aria-hidden="true">→</span></a>)}</div>
        </section>
      </>}

      <div className="help-layout">
        <nav className="help-toc" aria-label="Navigasi panduan" data-lenis-prevent>
          <strong>Di halaman ini</strong>
          {navigableSections.map(section => <a href={`#${section.id}`} key={section.id}>{section.title}</a>)}
          {(!hasSearch || matchingFaq.length > 0) && <a href="#faq">Pertanyaan umum (FAQ)</a>}
          {(!hasSearch || matchingGlossary.length > 0) && <a href="#glosarium">Glosarium CRM</a>}
          {(!hasSearch || matchingTroubleshooting.length > 0) && <a href="#pemecahan-masalah">Pemecahan masalah</a>}
        </nav>
        <div className="help-articles">
          {matchingSections.map(section => <section className="help-section help-article-section" id={section.id} key={section.id}>
            <div className="help-section-heading"><div><span className="help-eyebrow">PANDUAN</span><h2>{section.title}</h2><p>{section.description}</p></div></div>
            <div className="help-article-list">{section.articles.map(article => <article className="help-article" id={article.id} key={article.id}>
              <h3>{article.title}</h3>
              <p className="help-article-summary">{article.summary}</p>
              {article.sections.map((content, index) => <section className="help-article-block" key={`${article.id}-${index}`}>
                {content.heading && <h4>{content.heading}</h4>}
                {content.paragraphs?.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
                {content.bullets && <ul>{content.bullets.map(item => <li key={item}>{item}</li>)}</ul>}
                {content.steps && <ol>{content.steps.map(item => <li key={item}>{item}</li>)}</ol>}
                {content.diagram && <pre className="help-diagram" data-lenis-prevent>{content.diagram}</pre>}
                {content.example && <div className="help-example"><strong>Contoh</strong><p>{content.example}</p></div>}
                {content.note && <p className="help-note">{content.note}</p>}
              </section>)}
              {!hasSearch && <a className="help-back-top" href="#help-top">Kembali ke atas <ArrowUp size={13} /></a>}
            </article>)}</div>
          </section>)}

          {(!hasSearch || matchingFaq.length > 0) && <section className="help-section help-article-section" id="faq">
            <div className="help-section-heading"><div><span className="help-eyebrow">JAWABAN CEPAT</span><h2>Pertanyaan umum (FAQ)</h2><p>Jawaban ringkas berdasarkan fitur MY CRM yang tersedia saat ini.</p></div></div>
            <div className="help-faq-list">{matchingFaq.map(([question, answer]) => <details className="help-faq-item" key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
          </section>}

          {(!hasSearch || matchingGlossary.length > 0) && <section className="help-section help-article-section" id="glosarium">
            <div className="help-section-heading"><div><span className="help-eyebrow">ISTILAH CRM</span><h2>Glosarium</h2><p>Arti istilah umum dengan contoh sederhana.</p></div></div>
            <dl className="help-glossary">{matchingGlossary.map(([term, definition]) => <div key={term}><dt>{term}</dt><dd>{definition}</dd></div>)}</dl>
          </section>}

          {(!hasSearch || matchingTroubleshooting.length > 0) && <section className="help-section help-article-section" id="pemecahan-masalah">
            <div className="help-section-heading"><div><span className="help-eyebrow">BANTUAN MANDIRI</span><h2>Pemecahan masalah</h2><p>Periksa hal-hal berikut sebelum mencoba kembali.</p></div></div>
            <div className="help-troubleshooting">{matchingTroubleshooting.map(([title, detail]) => <article key={title}><h3>{title}</h3><p>{detail}</p></article>)}</div>
          </section>}
          {hasSearch && resultsCount === 0 && <div className="help-no-results">Coba kata yang lebih umum, seperti “Workspace”, “Lead”, “Task”, atau “CSV”.</div>}
        </div>
      </div>
      <a className="help-floating-top" href="#help-top" aria-label="Kembali ke atas"><ArrowUp size={17} /></a>
    </div>
  );
}
