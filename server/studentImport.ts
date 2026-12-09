import crypto from 'node:crypto';
import path from 'node:path';
import * as XLSX from 'xlsx';
import type { ClassRecord, MadCbtDatabase, StudentRecord, UserRecord } from '../src/types/cbt.ts';

export interface ParsedStudentRowResult {
  row: number;
  status: 'create' | 'update' | 'skip' | 'error';
  fullName: string;
  classId: string;
  className: string;
  gender: 'L' | 'P';
  nis: string;
  nisn: string;
  studentCode: string;
  pin: string;
  message: string;
}

export interface StudentImportReport {
  ok: boolean;
  preview: boolean;
  totalRows: number;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  rows: ParsedStudentRowResult[];
}

function cleanCell(val: unknown, maxLen = 120): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeHeaderKey(rawKey: string): string {
  const k = rawKey
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (['nama', 'nama lengkap', 'nama peserta', 'nama peserta didik', 'nama siswa', 'fullname', 'full name', 'name', 'peserta'].includes(k)) {
    return 'fullName';
  }
  if (['kelas', 'nama kelas', 'class', 'class name', 'rombel', 'kelas rombel'].includes(k)) {
    return 'className';
  }
  if (['jk', 'j k', 'jenis kelamin', 'kelamin', 'gender', 'l p', 'lp'].includes(k)) {
    return 'gender';
  }
  if (['nis', 'no induk', 'nomor induk', 'nomor induk siswa'].includes(k)) {
    return 'nis';
  }
  if (['nisn'].includes(k)) {
    return 'nisn';
  }
  if (['kode', 'kode peserta', 'kode login', 'kode siswa', 'student code', 'studentcode', 'username', 'id peserta'].includes(k)) {
    return 'studentCode';
  }
  if (['pin', 'pin login', 'pin peserta', 'kode pin', 'password', 'kata sandi', 'sandi'].includes(k)) {
    return 'pin';
  }
  return k;
}

function normalizeGender(raw: string): { value: 'L' | 'P'; valid: boolean } {
  const clean = raw.toLowerCase().trim();
  if (!clean) return { value: 'L', valid: true };
  if (['l', 'lk', 'laki', 'laki-laki', 'laki laki', 'pria', 'putra', 'male', 'm', 'cowok'].includes(clean)) {
    return { value: 'L', valid: true };
  }
  if (['p', 'pr', 'perempuan', 'wanita', 'putri', 'female', 'f', 'cewek'].includes(clean)) {
    return { value: 'P', valid: true };
  }
  return { value: 'L', valid: false };
}

function resolveClass(rawClass: string, classes: ClassRecord[], defaultClassId: string): ClassRecord | null {
  const clean = rawClass.trim().toLowerCase();
  if (!clean) {
    return defaultClassId ? classes.find((c) => c.id === defaultClassId) || null : null;
  }
  const exact = classes.find((c) => c.id.toLowerCase() === clean || c.name.toLowerCase() === clean);
  if (exact) return exact;

  const stripKelas = (s: string) => s.toLowerCase().replace(/^kelas\s+/i, '').replace(/\s+/g, '').trim();
  const targetNorm = stripKelas(clean);
  const fuzzy = classes.find((c) => stripKelas(c.name) === targetNorm);
  return fuzzy || null;
}

function prefixForClass(cls: ClassRecord): string {
  if (cls.educationLevel === 'SMP/MTs') return 'SMP';
  if (cls.educationLevel === 'SMA/MA/SMK') return 'SMA';
  if (cls.educationLevel === 'PAUD/TK') return 'TK';
  if (cls.educationLevel === 'Umum') return 'UMM';
  return 'PES';
}

function detectCsvDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const semi = (firstLine.match(/;/g) || []).length;
  const comma = (firstLine.match(/,/g) || []).length;
  const tab = (firstLine.match(/\t/g) || []).length;
  if (tab > comma && tab > semi) return '\t';
  if (semi > comma) return ';';
  return ',';
}

function readSpreadsheetRows(buffer: Buffer, originalName: string): Array<Record<string, string>> {
  const ext = path.extname(originalName).toLowerCase();
  let wb: XLSX.WorkBook;

  if (ext === '.csv' || ext === '.txt') {
    const rawText = buffer.toString('utf8').replace(/^\uFEFF/, '');
    const fsDelim = detectCsvDelimiter(rawText);
    wb = XLSX.read(rawText, { type: 'string', FS: fsDelim, raw: false });
  } else {
    wb = XLSX.read(buffer, { type: 'buffer', raw: false });
  }

  const preferredSheet =
    wb.SheetNames.find((name) => name.toLowerCase().includes('peserta') || name.toLowerCase().includes('data')) ||
    wb.SheetNames[0];
  if (!preferredSheet) return [];

  const sheet = wb.Sheets[preferredSheet];
  if (!sheet) return [];

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: false });
  const mappedRows: Array<Record<string, string>> = [];

  for (const rawObj of rawRows) {
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawObj)) {
      const mappedKey = normalizeHeaderKey(k);
      const valStr = cleanCell(v, 140);
      if (mappedKey && valStr !== '') {
        normalized[mappedKey] = valStr;
      }
    }
    const hasAnyContent = Object.values(normalized).some((v) => v.length > 0);
    if (hasAnyContent) {
      mappedRows.push(normalized);
    }
  }

  return mappedRows;
}

export function buildStudentTemplateXlsx(classes: ClassRecord[]): Buffer {
  const defaultClassName = classes[0]?.name || 'Kelas 4A';
  const secondClassName = classes[1]?.name || defaultClassName;

  const dataSheetRows = [
    {
      'Nama Lengkap': 'Contoh: Ahmad Fauzi',
      Kelas: defaultClassName,
      'Jenis Kelamin (L/P)': 'L',
      NIS: '2026001',
      NISN: '0151234501',
      'Kode Peserta': '',
      'PIN Login': '',
    },
    {
      'Nama Lengkap': 'Contoh: Nabila Zahra',
      Kelas: secondClassName,
      'Jenis Kelamin (L/P)': 'P',
      NIS: '2026002',
      NISN: '0151234502',
      'Kode Peserta': 'PES-202',
      'PIN Login': '482910',
    },
  ];

  const guideRows = [
    { Kolom: 'Nama Lengkap', Status: 'Wajib', Keterangan: 'Nama lengkap peserta didik sesuai absensi/rapor.' },
    { Kolom: 'Kelas', Status: 'Wajib / Default', Keterangan: 'Isi sama persis dengan Nama Kelas di daftar bawah, atau kosongkan jika memilih Kelas Default saat upload.' },
    { Kolom: 'Jenis Kelamin (L/P)', Status: 'Opsional', Keterangan: 'Isi L (Laki-laki) atau P (Perempuan). Default: L.' },
    { Kolom: 'NIS', Status: 'Opsional', Keterangan: 'Nomor Induk Sekolah. Jika kosong akan dibuat otomatis.' },
    { Kolom: 'NISN', Status: 'Opsional', Keterangan: 'Nomor Induk Siswa Nasional (10 digit). Jika kosong akan dibuat otomatis.' },
    { Kolom: 'Kode Peserta', Status: 'Opsional', Keterangan: 'Kode login peserta (contoh: SD4A-005). Kosongkan agar sistem membuat otomatis sesuai jenjang.' },
    { Kolom: 'PIN Login', Status: 'Opsional', Keterangan: 'PIN masuk peserta minimal 4 karakter (contoh: 6 digit angka). Jika kosong, PIN otomatis sama dengan Kode Peserta.' },
  ];

  const classListRows =
    classes.length > 0
      ? classes.map((c) => ({
          'Nama Kelas (Copy ke Sheet Data_Peserta)': c.name,
          Jenjang: c.educationLevel || '-',
          Tingkat: c.gradeLevel,
          'Wali Kelas': c.homeroomTeacher || '-',
          'Tahun Ajaran': c.academicYear || '-',
        }))
      : [
          {
            'Nama Kelas (Copy ke Sheet Data_Peserta)': 'Belum ada kelas terdaftar',
            Jenjang: '-',
            Tingkat: 0,
            'Wali Kelas': '-',
            'Tahun Ajaran': '-',
          },
        ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(dataSheetRows);
  wsData['!cols'] = [
    { wch: 28 },
    { wch: 18 },
    { wch: 20 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'Data_Peserta');

  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  XLSX.utils.sheet_add_json(wsGuide, classListRows, { origin: 'A10' });
  wsGuide['!cols'] = [{ wch: 32 }, { wch: 18 }, { wch: 68 }, { wch: 22 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan_&_Daftar_Kelas');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r;]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function buildStudentTemplateCsv(classes: ClassRecord[]): string {
  const defaultClassName = classes[0]?.name || 'Kelas 4A';
  const secondClassName = classes[1]?.name || defaultClassName;
  const rows = [
    ['Nama Lengkap', 'Kelas', 'Jenis Kelamin (L/P)', 'NIS', 'NISN', 'Kode Peserta', 'PIN Login'],
    ['Contoh: Ahmad Fauzi', defaultClassName, 'L', '2026001', '0151234501', '', ''],
    ['Contoh: Nabila Zahra', secondClassName, 'P', '2026002', '0151234502', 'PES-202', '482910'],
  ];
  return '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

export function processStudentImport(params: {
  db: MadCbtDatabase;
  buffer: Buffer;
  originalName: string;
  defaultClassId: string;
  duplicateMode: 'skip' | 'update';
  preview: boolean;
  hashSecretFn: (secret: string) => string;
}): StudentImportReport {
  const { db, buffer, originalName, defaultClassId, duplicateMode, preview, hashSecretFn } = params;
  const rawRows = readSpreadsheetRows(buffer, originalName);

  if (rawRows.length === 0) {
    return {
      ok: true,
      preview,
      totalRows: 0,
      importedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      rows: [],
    };
  }

  const usedCodes = new Set(db.Students.map((s) => s.studentCode.toLowerCase()));
  const usedNisns = new Set(db.Students.map((s) => s.nisn.trim()).filter(Boolean));
  let seqCounter = db.Students.length + 1;
  const results: ParsedStudentRowResult[] = [];
  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  const now = new Date().toISOString();

  for (let i = 0; i < rawRows.length; i++) {
    const rowNumber = i + 2; // Header is row 1
    const r = rawRows[i]!;
    const fullName = cleanCell(r.fullName, 120);
    const rawClass = cleanCell(r.className, 80);
    const rawGender = cleanCell(r.gender, 20);
    const rawNis = cleanCell(r.nis, 40);
    const rawNisn = cleanCell(r.nisn, 40);
    const rawCode = cleanCell(r.studentCode, 40).toUpperCase().replace(/\s+/g, '');
    const rawPin = cleanCell(r.pin, 30);

    if (!fullName) {
      errorCount++;
      results.push({
        row: rowNumber,
        status: 'error',
        fullName: '-',
        classId: '',
        className: rawClass || '-',
        gender: 'L',
        nis: rawNis,
        nisn: rawNisn,
        studentCode: rawCode,
        pin: rawPin,
        message: 'Nama Lengkap wajib diisi.',
      });
      continue;
    }

    const cls = resolveClass(rawClass, db.Classes, defaultClassId);
    if (!cls) {
      errorCount++;
      results.push({
        row: rowNumber,
        status: 'error',
        fullName,
        classId: '',
        className: rawClass || '-',
        gender: 'L',
        nis: rawNis,
        nisn: rawNisn,
        studentCode: rawCode,
        pin: rawPin,
        message: rawClass
          ? `Kelas "${rawClass}" tidak ditemukan. Buat kelas dulu atau samakan namanya.`
          : 'Kolom Kelas kosong dan Kelas Default belum dipilih.',
      });
      continue;
    }

    const genderCheck = normalizeGender(rawGender);
    if (!genderCheck.valid) {
      errorCount++;
      results.push({
        row: rowNumber,
        status: 'error',
        fullName,
        classId: cls.id,
        className: cls.name,
        gender: 'L',
        nis: rawNis,
        nisn: rawNisn,
        studentCode: rawCode,
        pin: rawPin,
        message: `Jenis kelamin "${rawGender}" tidak valid. Gunakan L atau P.`,
      });
      continue;
    }

    if (rawPin && rawPin.length < 4) {
      errorCount++;
      results.push({
        row: rowNumber,
        status: 'error',
        fullName,
        classId: cls.id,
        className: cls.name,
        gender: genderCheck.value,
        nis: rawNis,
        nisn: rawNisn,
        studentCode: rawCode,
        pin: rawPin,
        message: 'PIN Login minimal 4 karakter (atau kosongkan agar otomatis).',
      });
      continue;
    }

    // Check existing student when code or NISN matches
    const existingByCode = rawCode ? db.Students.find((s) => s.studentCode.toLowerCase() === rawCode.toLowerCase()) : undefined;
    const existingByNisn = !existingByCode && rawNisn ? db.Students.find((s) => s.nisn === rawNisn) : undefined;
    const existing = existingByCode || existingByNisn;

    if (existing) {
      if (duplicateMode === 'update') {
        const updatedPin = rawPin || existing.displayPin || '';
        if (!preview) {
          existing.fullName = fullName;
          existing.classId = cls.id;
          existing.gender = genderCheck.value;
          if (rawNis) existing.nis = rawNis;
          if (rawNisn) existing.nisn = rawNisn;
          if (rawPin) {
            const pinHash = hashSecretFn(rawPin);
            existing.pinHash = pinHash;
            existing.displayPin = rawPin;
            const usr = db.Users.find((u) => u.id === existing.userId);
            if (usr) {
              usr.passwordHash = pinHash;
              usr.fullName = fullName;
              usr.updatedAt = now;
            }
          } else {
            const usr = db.Users.find((u) => u.id === existing.userId);
            if (usr) {
              usr.fullName = fullName;
              usr.updatedAt = now;
            }
          }
          existing.updatedAt = now;
        }
        updatedCount++;
        results.push({
          row: rowNumber,
          status: 'update',
          fullName,
          classId: cls.id,
          className: cls.name,
          gender: genderCheck.value,
          nis: rawNis || existing.nis,
          nisn: rawNisn || existing.nisn,
          studentCode: existing.studentCode,
          pin: updatedPin || '(tetap)',
          message: 'Data peserta diperbarui.',
        });
      } else {
        skippedCount++;
        results.push({
          row: rowNumber,
          status: 'skip',
          fullName,
          classId: cls.id,
          className: cls.name,
          gender: genderCheck.value,
          nis: rawNis || existing.nis,
          nisn: rawNisn || existing.nisn,
          studentCode: existing.studentCode,
          pin: existing.displayPin || '-',
          message: existingByCode
            ? `Kode Peserta ${existing.studentCode} sudah terdaftar (dilewati).`
            : `NISN ${rawNisn} sudah terdaftar atas nama ${existing.fullName} (dilewati).`,
        });
      }
      continue;
    }

    // Check duplicate inside same uploaded file
    if (rawCode && usedCodes.has(rawCode.toLowerCase())) {
      skippedCount++;
      results.push({
        row: rowNumber,
        status: 'skip',
        fullName,
        classId: cls.id,
        className: cls.name,
        gender: genderCheck.value,
        nis: rawNis,
        nisn: rawNisn,
        studentCode: rawCode,
        pin: rawPin,
        message: `Kode Peserta ${rawCode} duplikat di dalam file (dilewati).`,
      });
      continue;
    }
    if (rawNisn && usedNisns.has(rawNisn)) {
      skippedCount++;
      results.push({
        row: rowNumber,
        status: 'skip',
        fullName,
        classId: cls.id,
        className: cls.name,
        gender: genderCheck.value,
        nis: rawNis,
        nisn: rawNisn,
        studentCode: rawCode,
        pin: rawPin,
        message: `NISN ${rawNisn} duplikat di dalam file (dilewati).`,
      });
      continue;
    }

    // Generate unique studentCode if omitted
    const prefix = prefixForClass(cls);
    let finalCode = rawCode;
    if (!finalCode) {
      while (usedCodes.has(`${prefix}-${String(seqCounter).padStart(3, '0')}`.toLowerCase())) {
        seqCounter++;
      }
      finalCode = `${prefix}-${String(seqCounter).padStart(3, '0')}`;
      seqCounter++;
    }
    usedCodes.add(finalCode.toLowerCase());

    const seqNum = String(seqCounter).padStart(3, '0');
    const finalNis = rawNis || `2026${seqNum}`;
    const finalNisn = rawNisn || `016${String(Date.now() + i).slice(-7)}`;
    usedNisns.add(finalNisn);

    const finalPin = rawPin || finalCode;
    const avatarUrl =
      genderCheck.value === 'P'
        ? '/src/assets/images/avatar_student_girl_1796529329893.jpg'
        : '/src/assets/images/avatar_student_boy_1796529330248.jpg';

    if (!preview) {
      const pinHash = hashSecretFn(finalPin);
      const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const userRec: UserRecord = {
        id: userId,
        username: finalCode,
        email: `${finalCode.toLowerCase()}@siswa.madcbt.sch.id`,
        fullName,
        role: 'student',
        passwordHash: pinHash,
        avatarUrl,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      const stuRec: StudentRecord = {
        id: `stu_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        studentCode: finalCode,
        nis: finalNis,
        nisn: finalNisn,
        fullName,
        classId: cls.id,
        gender: genderCheck.value,
        avatarUrl,
        pinHash,
        displayPin: finalPin,
        createdAt: now,
        updatedAt: now,
      };
      db.Users.push(userRec);
      db.Students.push(stuRec);
    }

    importedCount++;
    results.push({
      row: rowNumber,
      status: 'create',
      fullName,
      classId: cls.id,
      className: cls.name,
      gender: genderCheck.value,
      nis: finalNis,
      nisn: finalNisn,
      studentCode: finalCode,
      pin: finalPin,
      message: 'Siap ditambahkan.',
    });
  }

  return {
    ok: true,
    preview,
    totalRows: rawRows.length,
    importedCount,
    updatedCount,
    skippedCount,
    errorCount,
    rows: results,
  };
}
