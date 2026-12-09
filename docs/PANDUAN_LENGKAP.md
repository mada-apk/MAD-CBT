# Panduan Lengkap MAD CBT – Smart Learning & Examination System

## 1. Arsitektur Sistem & Struktur Database (19 Tabel)
MAD CBT dirancang dengan arsitektur modular yang berjalan sekaligus sebagai Web App full-stack (Express + React + TypeScript) dan siap diekspor ke Google Apps Script (GAS) + Google Sheets + Google Drive.

19 Tabel Terstruktur:
1. `Users` — Akun guru, administrator, dan peserta didik (password ter-hash `scrypt`/SHA-256 + salt).
2. `Students` — Data NIS, NISN, kode peserta unik, kelas, avatar, dan PIN ter-hash.
3. `Classes` — Daftar kelas dan wali kelas.
4. `Subjects` — Daftar mata pelajaran dan kode mapel.
5. `Documents` — Metadata berkas unggahan (PDF, DOCX, DOC, PPTX, XLSX, TXT, JPG/PNG), teks preview, hasil ekstraksi, dan laporan kelengkapan.
6. `Materials` — Materi pembelajaran terstruktur sesuai jenjang (tujuan, penjelasan bertahap, contoh sehari-hari, rumus, contoh penyelesaian, kesalahan umum, rangkuman).
7. `Competencies` — Kompetensi dasar, tujuan pembelajaran, dan indikator soal.
8. `QuestionBank` — Bank soal untuk 6 tipe soal beserta pembahasan 7 komponen.
9. `QuestionOptions` — Pilihan jawaban, pasangan menjodohkan, dan penanda kebenaran.
10. `Exams` — Pengaturan ujian CBT (jadwal, durasi, passing grade, batas percobaan, acak soal/opsi, visibilitas hasil).
11. `ExamQuestions` — Relasi soal yang masuk ke dalam ujian beserta bobot nilai.
12. `ExamSessions` — Sesi aktif peserta, batas waktu server (`serverDeadlineAt`), heartbeat, dan token anti-submit ganda.
13. `Answers` — Jawaban latihan dan ujian, status koreksi otomatis/manual, dan waktu pengerjaan.
14. `Results` — Rekap nilai akhir, benar/salah/kosong, status ketuntasan, dan durasi.
15. `LearningProgress` — Status baca materi, bookmark, dan jumlah pengulangan siswa.
16. `Analytics` — Analisis diagnostik kompetensi per siswa (membedakan *Belum Cukup Bukti* vs *Perlu Bimbingan* / *Cukup* / *Baik* / *Sangat Baik*).
17. `Cards` — Kartu peserta & kartu ujian dengan QR Code.
18. `ActivityLogs` — Jejak audit seluruh aktivitas penting.
19. `Settings` — Identitas sekolah, kepala sekolah, tahun ajaran, rumus nilai, dan ambang penguasaan.

## 2. Panduan Instalasi & Konfigurasi Lokal / Cloud
1. Pastikan Node.js v20+ terpasang.
2. Jalankan `npm install`.
3. Konfigurasikan variabel lingkungan di panel Secrets / `.env`:
   - `GEMINI_API_KEY`: (Opsional) untuk ekstraksi cerdas dokumen PDF, gambar scan, dan dokumen terstruktur secara aman di sisi server.
   - `ADMIN_PASSCODE`: (Opsional) kode sandi administrator server-side. Jika dikosongkan, halaman pertama menyediakan formulir aktivasi akun Guru/Admin pertama.
4. Jalankan `npm run dev` (development) atau `npm run build && npm start` (produksi) pada port `3000`.

## 3. Panduan Deployment Google Apps Script (GAS)
1. Buka Google Drive dan buat **Google Spreadsheet** baru (atau biarkan `Config.gs` membuatnya otomatis).
2. Buka **Extensions → Apps Script**.
3. Salin seluruh file `.gs` dan `.html` dari folder `/gas/` (dapat dilihat dan diunduh langsung dari menu **Pengaturan / Ekspor GAS** di Dashboard Guru):
   - Backend `.gs`: `Config`, `Utils`, `Database`, `Auth`, `DocumentProcessor`, `MaterialService`, `QuestionService`, `ExamService`, `ScoringService`, `AnalyticsService`, `CardGenerator`, `ReportService`, `RealtimeService`, `Code`.
   - Frontend `.html`: `Index`, `Styles`, `Components`, `Login`, `DashboardGuru`, `DashboardSiswa`, `Materi`, `Latihan`, `Ujian`, `Hasil`, `Scripts`.
4. (Opsional) Pada **Project Settings → Script Properties**, tambahkan:
   - `GEMINI_API_KEY`: Kunci Gemini API jika ingin ekstraksi AI di GAS.
   - `SPREADSHEET_ID`: ID Google Sheet database Anda.
5. (Opsional untuk OCR PDF/Gambar di GAS) Aktifkan **Services → Drive API (v2/v3)**.
6. Klik **Deploy → New deployment → Web app**:
   - *Execute as*: **Me**.
   - *Who has access*: **Anyone** (atau anggota domain sekolah).
7. Salin URL Web App dan bagikan kepada guru serta peserta didik.
8. **(Opsional XtGem Bebas Iklan)**: Gunakan berkas `XtGem_Embed_Bebas_Iklan.html` (atau generator di menu **Pengaturan & GAS**), ganti bagian `TEMPEL_LINK_EXEC_ANDA_DI_SINI` dengan link Web App Anda, lalu tempel di halaman HTML XtGem. Kode CSS & JavaScript pemblokir iklan bawaan sudah disisipkan di dalamnya.

## 4. Panduan Penggunaan Guru / Administrator
1. **Aktivasi & Login**: Masuk pada mode Guru/Admin. Anda dapat memuat data contoh lintas jenjang (SD/SMP/SMA) atau langsung menambahkan kelas, jenjang pendidikan, mapel, dan peserta didik.
2. **Upload & Verifikasi Dokumen**: Unggah PDF/DOCX/PPTX/XLSX/TXT/JPG/PNG di menu *Upload Dokumen*. Periksa bagian yang ditemukan dan bagian yang ditandai belum tersedia. Edit seperlunya lalu klik **Setujui & Publikasikan Materi**.
3. **Bank Soal & Latihan**: Kelola 6 tipe soal (PG, PG Kompleks, Benar/Salah, Menjodohkan, Isian Singkat, Uraian) lengkap dengan pembahasan langkah demi langkah.
4. **Jadwal Ujian & Kartu Ujian**: Buat ujian CBT dengan timer & passing grade, lalu cetak Kartu Peserta/Ujian ber-QR Code per kelas.
5. **Live Monitoring, Rekap & Analisis Kesulitan**: Pantau pengerjaan ujian secara berkala, periksa soal uraian, ekspor CSV/Excel atau cetak laporan PDF, dan tindak lanjuti rekomendasi remedial peserta didik.

## 5. Panduan Penggunaan Peserta Didik (Semua Jenjang)
1. **Masuk**: Pilih tab **Peserta Didik**, masukkan **Kode Peserta** dan **PIN** yang diberikan guru (tertera di Kartu Ujian).
2. **Belajar Materi**: Pilih kelas & mata pelajaran, baca penjelasan sederhana langkah demi langkah, contoh sehari-hari, rumus, dan tandai materi sudah dipelajari.
3. **Latihan Soal**: Pilih mode **Belajar** (pembahasan langsung muncul), **Simulasi** (pembahasan di akhir), atau **Remedial** (fokus pada bagian yang perlu diperkuat).
4. **Mengikuti Ujian**: Buka menu **Ujian**, kerjakan soal satu per satu, gunakan tombol **Ragu-ragu** bila perlu, dan perhatikan waktu hitung mundur. Jawaban tersimpan otomatis setiap beberapa detik.
