import JSZip from 'jszip';
import * as XLSX from 'xlsx';

export interface TemplateContext {
  subjectName?: string;
  classLevel?: string;
}

export function buildTxtDocumentTemplate(ctx: TemplateContext = {}): string {
  const subject = ctx.subjectName || 'Matematika / IPA / Bahasa Indonesia';
  const classLevel = ctx.classLevel || 'Kelas 5 SD / 7 SMP / 10 SMA';

  return `====================================================================
TEMPLATE DOKUMEN TERSTRUKTUR MAD CBT (SIAP EKSTRAKSI & PROSES AI)
Panduan: Isi bagian di bawah tag [NAMA_BAGIAN]. Jangan menghapus tag bertanda kurung siku [ ].
====================================================================

[MATA_PELAJARAN]
${subject}

[KELAS_JENJANG]
${classLevel}

[BAB]
Bab 1: Judul Bab Utama Materi

[SUBBAB]
1.1 Judul Subbab / Topik Pembelajaran

[TUJUAN_PEMBELAJARAN]
- Peserta didik mampu menjelaskan konsep utama materi secara runtut.
- Peserta didik mampu menerapkan konsep dan rumus pada soal latihan sehari-hari.

[KOMPETENSI]
KD.1 | Pemahaman Konsep Dasar | Menjelaskan pengertian dan ciri utama topik yang dipelajari.
KD.2 | Penerapan & Penalaran | Menyelesaikan permasalahan kontekstual terkait materi.

[KONSEP_UTAMA]
- Konsep Inti 1: Tuliskan definisi singkat yang mudah dipahami.
- Konsep Inti 2: Tuliskan poin penting atau sifat utama materi.

[RUMUS]
Rumus/Aturan 1 = Deskripsi komponen | Kapan dan bagaimana cara menggunakannya.
(Kosongkan atau tulis "-" jika mata pelajaran non-hitungan)

[PENJELASAN_MATERI]
Tuliskan paragraf pertama penjelasan konsep secara sederhana dan runtut sesuai jenjang peserta didik.

Tuliskan paragraf kedua tentang langkah kerja, sifat, atau aturan penting agar siswa mudah memahami alur materi.

[CONTOH_SEHARI_HARI]
- Contoh 1: Penerapan materi ini dalam aktivitas belajar atau kehidupan sehari-hari.
- Contoh 2: Situasi nyata yang sering dijumpai peserta didik.

[CONTOH_PENYELESAIAN]
Soal Contoh: Sebuah permasalahan singkat yang berkaitan langsung dengan materi.
Langkah 1: Identifikasi informasi yang diketahui dari soal.
Langkah 2: Terapkan konsep atau rumus yang sesuai.
Langkah 3: Hitung atau simpulkan hasil akhirnya dengan tepat.
Jawaban Akhir: Hasil akhir yang ringkas dan jelas.

[KESALAHAN_UMUM]
- Kesalahan 1: Kekeliruan konsep atau ketelitian yang sering dilakukan siswa beserta cara menghindarinya.

[RANGKUMAN]
Tuliskan 2-3 kalimat inti yang merangkum seluruh topik pada subbab ini untuk diingat peserta didik.

[SOAL_LATIHAN]
1. [PG] Tuliskan pertanyaan pilihan ganda biasa di sini?
A. Pilihan jawaban A
B. Pilihan jawaban B
C. Pilihan jawaban C
D. Pilihan jawaban D
Kunci: B
Pembahasan: Jelaskan mengapa B benar dan alasan pilihan lain kurang tepat.

2. [PG_KOMPLEKS] Manakah dua pernyataan yang benar berdasarkan materi di atas?
A. Pernyataan benar pertama
B. Pernyataan kurang tepat
C. Pernyataan benar kedua
D. Pernyataan kurang tepat lainnya
Kunci: A,C
Pembahasan: Pilihan A dan C sesuai konsep materi.

3. [BENAR_SALAH] Pernyataan yang diuji kebenarannya sesuai materi pembelajaran.
Kunci: Benar
Pembahasan: Jelaskan alasan pernyataan tersebut benar.

4. [MENJODOHKAN] Pasangkan istilah di sebelah kiri dengan keterangan di sebelah kanan:
Kunci: A:Pasangan 1|B:Pasangan 2|C:Pasangan 3
Item A: Istilah 1 -> Pasangan 1
Item B: Istilah 2 -> Pasangan 2
Item C: Istilah 3 -> Pasangan 3
Pembahasan: Setiap pasangan terhubung sesuai definisi pada materi.

5. [ISIAN_SINGKAT] Sebutkan istilah/angka tepat untuk melengkapi konsep utama materi!
Kunci: Jawaban Singkat
Pembahasan: Kata kunci yang dimaksud dijelaskan pada bagian konsep utama.

6. [URAIAN] Jelaskan dengan bahasamu sendiri penerapan materi ini dalam kehidupan sehari-hari!
Kunci: Memuat konsep inti, alasan logis, dan minimal satu contoh nyata.
Pembahasan: Penilaian berdasarkan kelengkapan konsep dan kejelasan uraian.
`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function buildDocxDocumentTemplate(ctx: TemplateContext = {}): Promise<Buffer> {
  const txt = buildTxtDocumentTemplate(ctx);
  const lines = txt.split(/\r?\n/);

  const paragraphsXml = lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return '<w:p/>';
      }
      const isTag = /^\[[A-Z0-9_]+\]$/.test(trimmed);
      const isHeader = /^=+$/.test(trimmed) || trimmed.startsWith('TEMPLATE DOKUMEN');
      if (isTag) {
        return `<w:p><w:pPr><w:spacing w:before="180" w:after="60"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="1D4ED8"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`;
      }
      if (isHeader) {
        return `<w:p><w:r><w:rPr><w:b/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`;
      }
      return `<w:p><w:r><w:rPr><w:sz w:val="21"/></w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`;
    })
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>
  </w:body>
</w:document>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function buildXlsxDocumentTemplate(ctx: TemplateContext = {}): Buffer {
  const subject = ctx.subjectName || 'Matematika';
  const classLevel = ctx.classLevel || 'Kelas 5 SD';

  const materialRows = [
    {
      Mata_Pelajaran: subject,
      Kelas_Jenjang: classLevel,
      Bab: 'Bab 1: Judul Bab Materi',
      Subbab: '1.1 Judul Subbab / Topik',
      Judul_Materi: 'Pengenalan Konsep Dasar',
      Tujuan_Pembelajaran: 'Siswa memahami konsep dasar dan penerapannya; Siswa mampu menyelesaikan latihan.',
      Kompetensi_KD: 'KD.1 | Pemahaman Konsep | Menjelaskan konsep utama materi',
      Penjelasan_Materi:
        'Tuliskan penjelasan materi bertahap dan ramah siswa di kolom ini. Pisahkan paragraf dengan tanda titik koma (;) atau baris baru.',
      Rumus: 'Rumus = A x B | Digunakan untuk menghitung nilai utama',
      Contoh_Sehari_Hari: 'Contoh penerapan nyata konsep dalam kehidupan sehari-hari',
      Kesalahan_Umum: 'Kekeliruan yang sering dilakukan peserta didik dan cara menghindarinya',
      Rangkuman: 'Ringkasan inti dari subbab pembelajaran ini.',
    },
  ];

  const questionRows = [
    {
      Tipe_Soal: 'pg',
      Kesulitan: 'mudah',
      Pertanyaan: 'Tuliskan pertanyaan pilihan ganda biasa di sini?',
      Opsi_A: 'Pilihan A',
      Opsi_B: 'Pilihan B (Benar)',
      Opsi_C: 'Pilihan C',
      Opsi_D: 'Pilihan D',
      Kunci_Jawaban: 'B',
      Alasan_Benar: 'Jelaskan mengapa B adalah jawaban yang tepat.',
      Tips_Mudah: 'Kata kunci atau cara cepat mengingat konsep.',
    },
    {
      Tipe_Soal: 'pg_kompleks',
      Kesulitan: 'sedang',
      Pertanyaan: 'Pilih dua pernyataan yang benar!',
      Opsi_A: 'Pernyataan 1 (Benar)',
      Opsi_B: 'Pernyataan 2 (Salah)',
      Opsi_C: 'Pernyataan 3 (Benar)',
      Opsi_D: 'Pernyataan 4 (Salah)',
      Kunci_Jawaban: 'A,C',
      Alasan_Benar: 'A dan C sesuai dengan konsep inti materi.',
      Tips_Mudah: 'Cocokkan setiap opsi dengan definisi utama.',
    },
    {
      Tipe_Soal: 'menjodohkan',
      Kesulitan: 'sedang',
      Pertanyaan: 'Pasangkan kolom kiri dengan pasangan yang tepat!',
      Opsi_A: 'Istilah 1',
      Opsi_B: 'Istilah 2',
      Opsi_C: 'Istilah 3',
      Opsi_D: '',
      Kunci_Jawaban: 'A:Pasangan 1|B:Pasangan 2|C:Pasangan 3',
      Alasan_Benar: 'Setiap pasangan terhubung sesuai kategori materi.',
      Tips_Mudah: 'Mulai dari istilah yang paling mudah dikenali.',
    },
    {
      Tipe_Soal: 'uraian',
      Kesulitan: 'sulit',
      Pertanyaan: 'Jelaskan penerapan konsep materi ini dengan contoh nyata!',
      Opsi_A: '',
      Opsi_B: '',
      Opsi_C: '',
      Opsi_D: '',
      Kunci_Jawaban: 'Memuat definisi konsep, alur penjelasan, dan satu contoh penerapan nyata.',
      Alasan_Benar: 'Rubrik penilaian kelengkapan konsep uraian.',
      Tips_Mudah: 'Gunakan kalimat terstruktur dan sertakan contoh.',
    },
  ];

  const wb = XLSX.utils.book_new();
  const wsMat = XLSX.utils.json_to_sheet(materialRows);
  const wsQ = XLSX.utils.json_to_sheet(questionRows);
  XLSX.utils.book_append_sheet(wb, wsMat, 'Struktur_Materi');
  XLSX.utils.book_append_sheet(wb, wsQ, 'Daftar_Soal');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function getBulkMaterialSampleText(): string {
  return `=== MAPEL: Matematika | KELAS: Kelas 5 SD ===
# BAB: Bab 1 - Operasi Pecahan
## SUBBAB: 1.1 Penjumlahan Pecahan Berpenyebut Sama
Tujuan: Peserta didik mampu menjumlahkan pecahan berpenyebut sama dengan tepat.
Penjelasan: Pecahan dengan penyebut sama dapat langsung dijumlahkan pembilangnya sedangkan penyebutnya tetap.
Rumus: a/c + b/c = (a + b)/c | Berlaku jika kedua penyebut sama (c ≠ 0).
Contoh: Kue dipotong menjadi 8 bagian sama besar. Mengambil 2 potong lalu 3 potong berarti 2/8 + 3/8 = 5/8 bagian.
Kesalahan Umum: Jangan menjumlahkan penyebut dengan penyebut (misal 2/8 + 3/8 bukan 5/16).
Rangkuman: Penjumlahan pecahan berpenyebut sama dilakukan dengan menjumlahkan pembilang saja.

## SUBBAB: 1.2 Penjumlahan Pecahan Berpenyebut Berbeda
Tujuan: Peserta didik dapat menyamakan penyebut menggunakan KPK sebelum menjumlahkan pecahan.
Penjelasan: Samakan terlebih dahulu penyebut kedua pecahan menggunakan Kelipatan Persekutuan Terkecil (KPK), lalu jumlahkan pembilangnya.
Rumus: a/b + c/d = (a·d + c·b) / (b·d) | Gunakan KPK agar angka lebih sederhana.
Contoh: 1/2 liter air ditambah 1/4 liter air menjadi 2/4 + 1/4 = 3/4 liter.
Rangkuman: Selalu samakan penyebut dengan KPK sebelum menjumlahkan pecahan yang berbeda penyebut.

=== MAPEL: Ilmu Pengetahuan Alam (IPA) | KELAS: Kelas 5 SD ===
# BAB: Bab 2 - Sistem Pernapasan Manusia
## SUBBAB: 2.1 Organ Pernapasan dan Fungsinya
Tujuan: Peserta didik mampu mengidentifikasi urutan organ pernapasan manusia beserta fungsinya.
Penjelasan: Udara masuk melalui rongga hidung untuk disaring dan dihangatkan, melewati faring, laring, trakea, bronkus, bronkiolus, hingga menuju alveolus di paru-paru tempat pertukaran oksigen dan karbon dioksida.
Contoh: Ketika berolahraga, frekuensi napas meningkat karena otot membutuhkan lebih banyak oksigen.
Kesalahan Umum: Mengira pertukaran gas terjadi di trakea, padahal berlangsung di alveolus.
Rangkuman: Alur pernapasan: Hidung -> Tenggorokan (Trakea) -> Bronkus -> Paru-paru (Alveolus).`;
}
