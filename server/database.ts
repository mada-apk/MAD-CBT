import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type ActivityLogRecord,
  type AppSettingsRecord,
  type MadCbtDatabase,
  type QuestionBankRecord,
  type QuestionOptionRecord,
  type UserRecord,
  type UserRole,
} from '../src/types/cbt.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'mad_cbt_db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

const REQUIRED_SHEETS: Array<keyof MadCbtDatabase> = [
  'Users',
  'Students',
  'Classes',
  'Subjects',
  'Documents',
  'Materials',
  'Competencies',
  'QuestionBank',
  'QuestionOptions',
  'Exams',
  'ExamQuestions',
  'ExamSessions',
  'Answers',
  'Results',
  'LearningProgress',
  'Analytics',
  'Cards',
  'ActivityLogs',
  'Settings',
];

const SESSION_SECRET_FILE = path.join(DATA_DIR, '.session_secret');
let cachedSessionKey: string | null = null;

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET) {
    return process.env.SESSION_SECRET;
  }
  if (cachedSessionKey) {
    return cachedSessionKey;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const existing = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSessionKey = existing;
        return cachedSessionKey;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
    cachedSessionKey = generated;
    return cachedSessionKey;
  } catch {
    cachedSessionKey = crypto.randomBytes(32).toString('hex');
    return cachedSessionKey;
  }
}

// Password hashing via scrypt (per-user 16-byte random salt)
export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(secret, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// Signed Bearer Token (HMAC-SHA256) with in-memory revocation set
export interface SessionClaims {
  uid: string;
  role: UserRole;
  studentId?: string;
  exp: number;
  jti: string;
}

const revokedTokens = new Set<string>();

export function issueSessionToken(claims: Omit<SessionClaims, 'exp' | 'jti'>): string {
  const payload: SessionClaims = {
    ...claims,
    exp: Date.now() + 12 * 60 * 60 * 1000, // 12 hours
    jti: crypto.randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (!parsed.uid || !parsed.role || parsed.exp < Date.now()) return null;
    if (revokedTokens.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionToken(jti: string): void {
  revokedTokens.add(jti);
}

// CacheService equivalent (short TTL in-memory cache invalidated on writes)
const cacheStore = new Map<string, { value: unknown; expiresAt: number }>();

export function cacheGet<T>(key: string): T | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cacheStore.delete(key);
    return null;
  }
  return entry.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs = 30000): void {
  cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function clearCache(): void {
  cacheStore.clear();
}

// LockService equivalent (sequential async mutex for atomic mutations)
let lockTail: Promise<void> = Promise.resolve();

export async function withDbLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const previous = lockTail;
  let release!: () => void;
  lockTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

function defaultSettings(): AppSettingsRecord {
  const now = new Date().toISOString();
  return {
    id: 'default',
    schoolName: 'Lembaga Pendidikan Terpadu Nusantara',
    educationLevel: 'Semua Jenjang',
    schoolLogoUrl: '',
    principalName: 'Hj. Siti Aminah, S.Pd., M.Pd.',
    teacherName: 'Ibu Hartati, S.Pd.',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    defaultPassingGrade: 75,
    defaultDurationMinutes: 45,
    showExamResultsDefault: true,
    themeAccent: 'blue',
    appTitle: 'MAD CBT – Smart Learning & Examination System',
    wallpaperPreset: 'none',
    wallpaperImageUrl: '',
    wallpaperOpacity: 28,
    landingHeroPreset: 'classroom-default',
    landingHeroImageUrl: '',
    landingHeroFit: 'cover',
    landingHeroPosition: 'center',
    landingHeroHeight: 'normal',
    landingHeroOverlay: 40,
    landingHeroShowText: true,
    scoringFormula: 'standard_100',
    questionTypesByMode: {
      cbt: [...CBT_ALLOWED_QUESTION_TYPES],
      non_cbt: [...NON_CBT_ALLOWED_QUESTION_TYPES],
    },
    masteryThresholds: {
      sangatBaik: 85,
      baik: 75,
      cukup: 60,
      minEvidenceCount: 2,
    },
    updatedAt: now,
  };
}

export function createEmptyDatabase(): MadCbtDatabase {
  return {
    Users: [],
    Students: [],
    Classes: [],
    Subjects: [],
    Documents: [],
    Materials: [],
    Competencies: [],
    QuestionBank: [],
    QuestionOptions: [],
    Exams: [],
    ExamQuestions: [],
    ExamSessions: [],
    Answers: [],
    Results: [],
    LearningProgress: [],
    Analytics: [],
    Cards: [],
    ActivityLogs: [],
    Settings: [defaultSettings()],
  };
}

let memoryDb: MadCbtDatabase | null = null;

export function createAllTables(): MadCbtDatabase {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const empty = createEmptyDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2), 'utf8');
    memoryDb = empty;
    return empty;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  const parsed = JSON.parse(raw) as Partial<MadCbtDatabase>;
  const normalized = createEmptyDatabase();
  for (const key of REQUIRED_SHEETS) {
    if (Array.isArray(parsed[key])) {
      (normalized[key] as unknown[]) = parsed[key] as unknown[];
    }
  }
  if (normalized.Settings.length === 0) {
    normalized.Settings = [defaultSettings()];
  } else {
    if (!normalized.Settings[0]!.educationLevel) {
      normalized.Settings[0]!.educationLevel = 'Semua Jenjang';
    }
    const existingQtbm = normalized.Settings[0]!.questionTypesByMode;
    normalized.Settings[0]!.questionTypesByMode = {
      cbt: sanitizeCbtQuestionTypes(existingQtbm?.cbt),
      non_cbt: sanitizeNonCbtQuestionTypes(existingQtbm?.non_cbt),
    };
  }
  normalized.Exams = normalized.Exams.map((ex) => {
    const examMode = ex.examMode === 'non_cbt' ? 'non_cbt' : 'cbt';
    return {
      ...ex,
      examMode,
      allowedQuestionTypes:
        examMode === 'cbt'
          ? sanitizeCbtQuestionTypes(ex.allowedQuestionTypes)
          : sanitizeNonCbtQuestionTypes(ex.allowedQuestionTypes),
    };
  });
  normalized.Classes = normalized.Classes.map((c) => {
    if (c.educationLevel) return c;
    const g = Number(c.gradeLevel || 0);
    const inferred =
      g <= 0 ? 'PAUD/TK' : g <= 6 ? 'SD/MI' : g <= 9 ? 'SMP/MTs' : g <= 12 ? 'SMA/MA/SMK' : 'Umum';
    return { ...c, educationLevel: inferred };
  });
  normalized.Students = normalized.Students.map((s) => {
    if (!s.displayPin && s.studentCode && s.pinHash && verifySecret(s.studentCode, s.pinHash)) {
      return { ...s, displayPin: s.studentCode };
    }
    return s;
  });
  memoryDb = normalized;
  return normalized;
}

export function initializeDatabase(): MadCbtDatabase {
  return createAllTables();
}

export function readDb(): MadCbtDatabase {
  if (!memoryDb) {
    return createAllTables();
  }
  return memoryDb;
}

export function writeDb(db: MadCbtDatabase): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
  memoryDb = db;
  clearCache();
}

export function validateDatabase(): {
  valid: boolean;
  tables: Array<{ name: string; count: number; hasDuplicateIds: boolean }>;
  issues: string[];
} {
  const db = readDb();
  const issues: string[] = [];
  const tables: Array<{ name: string; count: number; hasDuplicateIds: boolean }> = [];

  for (const sheetName of REQUIRED_SHEETS) {
    const rows = db[sheetName] as Array<{ id?: string }>;
    if (!Array.isArray(rows)) {
      issues.push(`Tabel ${sheetName} hilang atau tidak valid.`);
      tables.push({ name: sheetName, count: 0, hasDuplicateIds: false });
      continue;
    }
    const seen = new Set<string>();
    let dup = false;
    for (const row of rows) {
      if (!row.id) {
        issues.push(`Baris tanpa ID ditemukan pada tabel ${sheetName}.`);
      } else if (seen.has(row.id)) {
        dup = true;
        issues.push(`Duplikasi ID "${row.id}" pada tabel ${sheetName}.`);
      } else {
        seen.add(row.id);
      }
    }
    tables.push({ name: sheetName, count: rows.length, hasDuplicateIds: dup });
  }

  return { valid: issues.length === 0, tables, issues };
}

export function backupDatabase(): { backupFile: string; createdAt: string; totalRecords: number } {
  const db = readDb();
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `mad_cbt_backup_${stamp}.json`;
  const fullPath = path.join(BACKUP_DIR, fileName);
  fs.writeFileSync(fullPath, JSON.stringify(db, null, 2), 'utf8');
  let totalRecords = 0;
  for (const sheet of REQUIRED_SHEETS) {
    totalRecords += (db[sheet] as unknown[]).length;
  }
  return { backupFile: fileName, createdAt: new Date().toISOString(), totalRecords };
}

export function listBackups(): Array<{ fileName: string; sizeBytes: number; createdAt: string }> {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, f));
      return { fileName: f, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function restoreDatabase(fileName: string): { restored: boolean; error?: string } {
  const safeName = path.basename(fileName);
  const resolved = path.resolve(BACKUP_DIR, safeName);
  if (!resolved.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(resolved)) {
    return { restored: false, error: 'File backup tidak ditemukan.' };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as Partial<MadCbtDatabase>;
    const normalized = createEmptyDatabase();
    for (const key of REQUIRED_SHEETS) {
      if (Array.isArray(parsed[key])) {
        (normalized[key] as unknown[]) = parsed[key] as unknown[];
      }
    }
    writeDb(normalized);
    return { restored: true };
  } catch {
    return { restored: false, error: 'Format file backup tidak valid.' };
  }
}

export function logActivity(
  db: MadCbtDatabase,
  actor: { userId: string; actorName: string; role: UserRole },
  action: string,
  targetType: string,
  targetId: string,
  details: string,
): void {
  const entry: ActivityLogRecord = {
    id: `log_${crypto.randomUUID().slice(0, 8)}`,
    userId: actor.userId,
    actorName: actor.actorName,
    role: actor.role,
    action,
    targetType,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  };
  db.ActivityLogs.unshift(entry);
  if (db.ActivityLogs.length > 500) {
    db.ActivityLogs = db.ActivityLogs.slice(0, 500);
  }
}

export function sanitizeText(input: unknown, maxLen = 4000): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

// Seeds multi-level curriculum data (SD/MI, SMP/MTs, SMA/MA/SMK) with visible participant codes for testing
export function seedDemoData(db: MadCbtDatabase, actorName = 'Sistem'): { seeded: boolean; message: string } {
  const now = new Date().toISOString();

  if (db.Classes.length === 0) {
    db.Classes.push(
      {
        id: 'cls_4a',
        name: 'Kelas 4A (SD)',
        educationLevel: 'SD/MI',
        gradeLevel: 4,
        homeroomTeacher: actorName,
        academicYear: '2026/2027',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cls_7a',
        name: 'Kelas 7A (SMP)',
        educationLevel: 'SMP/MTs',
        gradeLevel: 7,
        homeroomTeacher: 'Bapak Ahmad Fauzi, S.Pd.',
        academicYear: '2026/2027',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cls_10a',
        name: 'Kelas 10A (SMA/SMK)',
        educationLevel: 'SMA/MA/SMK',
        gradeLevel: 10,
        homeroomTeacher: 'Ibu Ratna Sari, M.Pd.',
        academicYear: '2026/2027',
        createdAt: now,
        updatedAt: now,
      },
    );
  }

  if (db.Subjects.length === 0) {
    db.Subjects.push(
      {
        id: 'subj_mat',
        code: 'MAT',
        name: 'Matematika',
        description: 'Bilangan pecahan, aljabar linear, dan pemodelan matematika bertingkat.',
        colorHex: '#2563EB',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'subj_ipas',
        code: 'IPA',
        name: 'IPA / IPAS',
        description: 'Energi, kalor, besaran & satuan, serta fenomena alam.',
        colorHex: '#0891B2',
        createdAt: now,
        updatedAt: now,
      },
    );
  }

  if (db.Students.length === 0) {
    const demoStudents = [
      {
        id: 'stu_01',
        code: 'SD4A-001',
        nis: '20260401',
        nisn: '0164829101',
        name: 'Budi Santoso',
        classId: 'cls_4a',
        gender: 'L' as const,
        avatar: '/src/assets/images/avatar_student_boy_1796529330248.jpg',
      },
      {
        id: 'stu_02',
        code: 'SMP7A-001',
        nis: '20260701',
        nisn: '0134829102',
        name: 'Siti Aisyah Putri',
        classId: 'cls_7a',
        gender: 'P' as const,
        avatar: '/src/assets/images/avatar_student_girl_1796529329893.jpg',
      },
      {
        id: 'stu_03',
        code: 'SMA10A-001',
        nis: '20261001',
        nisn: '0104829103',
        name: 'Raka Pratama',
        classId: 'cls_10a',
        gender: 'L' as const,
        avatar: '/src/assets/images/avatar_student_boy_1796529330248.jpg',
      },
    ];

    for (const s of demoStudents) {
      const uid = `usr_${s.id}`;
      const pinHash = hashSecret(s.code);
      const userRec: UserRecord = {
        id: uid,
        username: s.code,
        email: `${s.code.toLowerCase()}@siswa.madcbt.sch.id`,
        fullName: s.name,
        role: 'student',
        passwordHash: pinHash,
        avatarUrl: s.avatar,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      db.Users.push(userRec);
      db.Students.push({
        id: s.id,
        userId: uid,
        studentCode: s.code,
        nis: s.nis,
        nisn: s.nisn,
        fullName: s.name,
        classId: s.classId,
        gender: s.gender,
        avatarUrl: s.avatar,
        pinHash,
        displayPin: s.code,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (db.Competencies.length === 0) {
    db.Competencies.push(
      {
        id: 'comp_pecahan_1',
        code: 'MAT.4.1.1',
        subjectId: 'subj_mat',
        classId: 'cls_4a',
        chapter: 'Bab 1: Mengenal Pecahan',
        subchapter: '1.1 Arti Pecahan Sederhana',
        title: 'Mengenal pembilang dan penyebut pada pecahan sederhana',
        learningObjective: 'Peserta didik dapat mengenal arti pecahan setengah, sepertiga, dan seperempat dari benda nyata.',
        indicator: 'Menentukan nilai pecahan dari gambar bagian utuh.',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'comp_pecahan_2',
        code: 'MAT.4.1.2',
        subjectId: 'subj_mat',
        classId: 'cls_4a',
        chapter: 'Bab 1: Mengenal Pecahan',
        subchapter: '1.2 Membandingkan & Menjumlahkan Pecahan Berpenyebut Sama',
        title: 'Membandingkan dan menjumlahkan pecahan berpenyebut sama',
        learningObjective: 'Peserta didik mampu membandingkan dua pecahan dan menghitung penjumlahan pecahan berpenyebut sama.',
        indicator: 'Menyelesaikan operasi hitung dan perbandingan pecahan berpenyebut sama.',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'comp_energi_1',
        code: 'IPAS.4.2.1',
        subjectId: 'subj_ipas',
        classId: 'cls_4a',
        chapter: 'Bab 2: Energi di Sekitar Kita',
        subchapter: '2.1 Sumber dan Perubahan Bentuk Energi',
        title: 'Mengidentifikasi sumber energi dan perubahannya sehari-hari',
        learningObjective: 'Peserta didik memahami sumber energi matahari, listrik, serta perubahan energi pada alat rumah tangga.',
        indicator: 'Menjelaskan perubahan bentuk energi pada peralatan sehari-hari.',
        createdAt: now,
        updatedAt: now,
      },
    );
  }

  if (db.Materials.length === 0) {
    db.Materials.push(
      {
        id: 'mat_01',
        documentId: 'doc_kurikulum_mat_4',
        subjectId: 'subj_mat',
        classId: 'cls_4a',
        chapter: 'Bab 1: Mengenal Pecahan',
        subchapter: '1.1 Arti Pecahan Sederhana',
        orderIndex: 1,
        title: 'Mengenal Pecahan dari Benda di Sekitar Kita',
        learningObjectives: [
          'Menyebutkan arti pembilang dan penyebut dengan bahasa sendiri.',
          'Membaca dan menulis lambang pecahan sederhana seperti 1/2, 1/3, dan 1/4.',
        ],
        competencyIds: ['comp_pecahan_1'],
        kidFriendlySections: [
          'Bayangkan kamu memiliki 1 loyang pizza utuh yang dipotong menjadi 4 bagian sama besar. Jika kamu memakan 1 potong, bagian yang kamu makan disebut seperempat atau ditulis 1/4.',
          'Pada pecahan $\\frac{a}{b}$, angka di atas ($a$) disebut pembilang (banyak bagian yang dipilih), sedangkan angka di bawah ($b$) disebut penyebut (jumlah semua potongan yang sama besar).',
          'Syarat penting pecahan: semua potongan harus memiliki ukuran yang sama besar. Jika dipotong tidak sama besar, maka bagian tersebut belum bisa disebut pecahan yang adil.',
        ],
        dailyLifeExamples: [
          'Satu buah apel dibelah menjadi 2 bagian sama besar, tiap bagian bernilai 1/2.',
          'Satu batang cokelat berisi 4 kotak sama besar, mengambil 3 kotak berarti mengambil 3/4 bagian.',
        ],
        illustrationUrl: '/src/assets/images/illustration_math_fractions_1796529329428.jpg',
        comparisonTable: {
          headers: ['Lambang Pecahan', 'Pembilang', 'Penyebut', 'Cara Membaca'],
          rows: [
            ['1/2', '1', '2', 'Satu per dua (setengah)'],
            ['1/4', '1', '4', 'Satu per empat (seperempat)'],
            ['3/4', '3', '4', 'Tiga per empat'],
          ],
        },
        formulas: [
          {
            formula: '$\\text{Pecahan} = \\frac{\\text{Bagian yang diarsir (Pembilang)}}{\\text{Total seluruh bagian sama besar (Penyebut)}}$',
            usage: 'Hitung dulu jumlah seluruh potongan yang sama besar untuk angka bawah, lalu hitung bagian yang diminta untuk angka atas.',
          },
        ],
        workedExamples: [
          {
            problem: 'Sebuah kue bolu dipotong menjadi 8 bagian sama besar. Rani makan 3 potong. Berapa bagian kue yang dimakan Rani?',
            steps: [
              'Langkah 1: Hitung seluruh potongan kue = 8 potong (ini menjadi penyebut).',
              'Langkah 2: Hitung potongan yang dimakan Rani = 3 potong (ini menjadi pembilang).',
              'Langkah 3: Gabungkan menjadi pecahan: 3 per 8.',
            ],
            answer: '3/8 bagian kue',
          },
        ],
        commonMistakes: [
          'Sering tertukar meletakkan pembilang di bawah dan penyebut di atas.',
          'Menghitung bagian yang tersisa sebagai penyebut, padahal penyebut harus jumlah seluruh potongan awal.',
        ],
        summary: 'Pecahan menyatakan bagian dari keseluruhan yang dibagi sama besar. Angka atas adalah pembilang dan angka bawah adalah penyebut.',
        isApproved: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'mat_02',
        documentId: 'doc_kurikulum_mat_4',
        subjectId: 'subj_mat',
        classId: 'cls_4a',
        chapter: 'Bab 1: Mengenal Pecahan',
        subchapter: '1.2 Membandingkan & Menjumlahkan Pecahan Berpenyebut Sama',
        orderIndex: 2,
        title: 'Membandingkan dan Menjumlahkan Pecahan Berpenyebut Sama',
        learningObjectives: [
          'Membandingkan dua pecahan berpenyebut sama menggunakan tanda <, >, atau =.',
          'Menjumlahkan dua pecahan yang penyebutnya sama dengan tepat.',
        ],
        competencyIds: ['comp_pecahan_2'],
        kidFriendlySections: [
          'Jika penyebutnya sudah sama, membandingkan pecahan sangat mudah! Cukup lihat pembilangnya (angka bagian atas). Semakin besar angka atas, semakin besar nilainya.',
          'Begitu juga saat menjumlahkan pecahan berpenyebut sama: jumlahkan pembilangnya saja, sedangkan penyebutnya tetap sama dan TIDAK ikut dijumlahkan.',
        ],
        dailyLifeExamples: [
          'Pita sepanjang 2/6 meter disambung dengan pita 3/6 meter, total panjangnya adalah 5/6 meter.',
        ],
        formulas: [
          {
            formula: '$\\frac{a}{c} + \\frac{b}{c} = \\frac{a + b}{c}$',
            usage: 'Jumlahkan angka atas (a + b), biarkan angka bawah (c) tetap sama.',
          },
        ],
        workedExamples: [
          {
            problem: 'Hitung hasil dari 2/5 + 1/5!',
            steps: [
              'Langkah 1: Pastikan penyebutnya sama, yaitu sama-sama 5.',
              'Langkah 2: Jumlahkan pembilangnya: 2 + 1 = 3.',
              'Langkah 3: Penyebut tetap 5, sehingga hasilnya 3/5.',
            ],
            answer: '3/5',
          },
        ],
        commonMistakes: [
          'Ikut menjumlahkan penyebutnya (misal 2/5 + 1/5 ditulis 3/10, ini keliru!).',
        ],
        summary: 'Pada pecahan berpenyebut sama, hanya pembilang yang dibandingkan atau dijumlahkan; penyebutnya tetap.',
        isApproved: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'mat_03',
        documentId: 'doc_kurikulum_ipas_4',
        subjectId: 'subj_ipas',
        classId: 'cls_4a',
        chapter: 'Bab 2: Energi di Sekitar Kita',
        subchapter: '2.1 Sumber dan Perubahan Bentuk Energi',
        orderIndex: 3,
        title: 'Sumber Energi dan Perubahan Bentuk Energi',
        learningObjectives: [
          'Menjelaskan sumber energi terbesar di bumi.',
          'Memberikan contoh perubahan energi listrik menjadi energi gerak, cahaya, dan panas.',
        ],
        competencyIds: ['comp_energi_1'],
        kidFriendlySections: [
          'Energi adalah kemampuan untuk melakukan usaha atau membuat benda bergerak, menyala, atau hangat. Sumber energi terbesar di Bumi adalah Matahari.',
          'Energi tidak bisa hilang begitu saja, tetapi bisa berubah bentuk! Misalnya kipas angin mengubah energi listrik menjadi energi gerak.',
        ],
        dailyLifeExamples: [
          'Setrika listrik: energi listrik berubah menjadi energi panas untuk merapikan pakaian.',
          'Lampu belajar: energi listrik berubah menjadi energi cahaya.',
          'Panel surya di atap rumah: energi cahaya matahari berubah menjadi energi listrik.',
        ],
        formulas: [],
        workedExamples: [
          {
            problem: 'Perubahan energi apakah yang terjadi saat ibu menggunakan blender untuk membuat jus?',
            steps: [
              'Langkah 1: Blender dicolokkan ke stopkontak (menggunakan energi listrik).',
              'Langkah 2: Pisau di dalam blender berputar kencang (menghasilkan energi gerak).',
              'Langkah 3: Kesimpulannya adalah perubahan energi listrik menjadi energi gerak.',
            ],
            answer: 'Energi listrik menjadi energi gerak',
          },
        ],
        commonMistakes: [
          'Mengira lampu hanya menghasilkan cahaya tanpa sedikit panas.',
          'Tertukar antara sumber energi utama (Matahari) dan energi listrik.',
        ],
        summary: 'Energi dapat berubah bentuk sesuai alat yang digunakan, seperti listrik menjadi gerak pada kipas angin dan panas pada setrika.',
        isApproved: true,
        createdAt: now,
        updatedAt: now,
      },
    );
  }

  if (db.QuestionBank.length === 0) {
    const seedQuestions: Array<{
      q: QuestionBankRecord;
      opts: Array<{ label: string; text: string; matchTarget?: string; isCorrect: boolean }>;
    }> = [
      {
        q: {
          id: 'q_01',
          materialId: 'mat_01',
          competencyId: 'comp_pecahan_1',
          subjectId: 'subj_mat',
          classId: 'cls_4a',
          chapter: 'Bab 1: Mengenal Pecahan',
          subchapter: '1.1 Arti Pecahan Sederhana',
          indicator: 'Menentukan nilai pecahan dari potongan benda sama besar.',
          type: 'pg',
          difficulty: 'mudah',
          prompt: 'Sebuah martabak manis dipotong menjadi 4 bagian yang sama besar. Edo memakan 1 potong. Bagian martabak yang dimakan Edo bernilai pecahan...',
          correctAnswer: 'A',
          explanation: {
            correctAnswerLabel: 'A. 1/4',
            reasonCorrect: '1 potong adalah bagian yang dimakan (pembilang) dan 4 adalah total potongan sama besar (penyebut).',
            steps: [
              'Hitung jumlah seluruh potongan martabak = 4.',
              'Hitung potongan yang dimakan Edo = 1.',
              'Tuliskan pembilang di atas dan penyebut di bawah: 1/4.',
            ],
            formulaUsed: 'Pecahan = Bagian dipilih / Total bagian sama besar',
            easyTip: 'Ingat: Yang dimakan di ATAS, semua potongan di BAWAH.',
            wrongOptionsReason: 'Pilihan 1/3 atau 3/4 salah karena total potongannya adalah 4 dan yang dimakan hanya 1 potong.',
            similarExample: 'Jika kue dipotong 5 sama besar dan dimakan 2 potong, pecahannya adalah 2/5.',
          },
          isApproved: true,
          createdAt: now,
          updatedAt: now,
        },
        opts: [
          { label: 'A', text: '1/4', isCorrect: true },
          { label: 'B', text: '1/3', isCorrect: false },
          { label: 'C', text: '3/4', isCorrect: false },
          { label: 'D', text: '4/1', isCorrect: false },
        ],
      },
      {
        q: {
          id: 'q_02',
          materialId: 'mat_01',
          competencyId: 'comp_pecahan_1',
          subjectId: 'subj_mat',
          classId: 'cls_4a',
          chapter: 'Bab 1: Mengenal Pecahan',
          subchapter: '1.1 Arti Pecahan Sederhana',
          indicator: 'Mengidentifikasi pernyataan benar tentang pembilang dan penyebut.',
          type: 'benar_salah',
          difficulty: 'mudah',
          prompt: 'Pada pecahan 3/5, angka 5 disebut sebagai penyebut.',
          correctAnswer: 'Benar',
          explanation: {
            correctAnswerLabel: 'Benar',
            reasonCorrect: 'Pada pecahan 3/5, angka 3 berada di atas (pembilang) dan angka 5 berada di bawah (penyebut).',
            steps: [
              'Perhatikan posisi angka pada pecahan 3/5.',
              'Angka di bawah garis pecahan adalah penyebut, yaitu 5.',
            ],
            easyTip: 'Penyebut selalu berada di posisi bawah ("ye-bawah").',
            wrongOptionsReason: 'Jika memilih Salah, berarti tertukar antara pembilang dan penyebut.',
          },
          isApproved: true,
          createdAt: now,
          updatedAt: now,
        },
        opts: [
          { label: 'Benar', text: 'Benar', isCorrect: true },
          { label: 'Salah', text: 'Salah', isCorrect: false },
        ],
      },
      {
        q: {
          id: 'q_03',
          materialId: 'mat_02',
          competencyId: 'comp_pecahan_2',
          subjectId: 'subj_mat',
          classId: 'cls_4a',
          chapter: 'Bab 1: Mengenal Pecahan',
          subchapter: '1.2 Membandingkan & Menjumlahkan Pecahan Berpenyebut Sama',
          indicator: 'Menjumlahkan dua pecahan berpenyebut sama.',
          type: 'isian_singkat',
          difficulty: 'sedang',
          prompt: 'Hasil penjumlahan dari 2/7 + 3/7 adalah ... (tuliskan dalam bentuk a/b)',
          correctAnswer: '5/7',
          explanation: {
            correctAnswerLabel: '5/7',
            reasonCorrect: 'Penyebutnya sama-sama 7, sehingga pembilang 2 + 3 dijumlahkan menjadi 5, dan penyebut tetap 7.',
            steps: [
              'Cek penyebut: sama-sama 7.',
              'Jumlahkan pembilang: 2 + 3 = 5.',
              'Hasil akhir: 5/7.',
            ],
            formulaUsed: 'a/c + b/c = (a + b)/c',
            easyTip: 'Penyebut yang sama jangan pernah dijumlahkan!',
            similarExample: '1/6 + 4/6 = 5/6',
          },
          isApproved: true,
          createdAt: now,
          updatedAt: now,
        },
        opts: [],
      },
      {
        q: {
          id: 'q_04',
          materialId: 'mat_02',
          competencyId: 'comp_pecahan_2',
          subjectId: 'subj_mat',
          classId: 'cls_4a',
          chapter: 'Bab 1: Mengenal Pecahan',
          subchapter: '1.2 Membandingkan & Menjumlahkan Pecahan Berpenyebut Sama',
          indicator: 'Memilih pecahan yang lebih besar daripada 3/8.',
          type: 'pg_kompleks',
          difficulty: 'sedang',
          prompt: 'Pilihlah SEMUA pecahan di bawah ini yang nilainya lebih besar dari 3/8!',
          correctAnswer: 'B,D',
          explanation: {
            correctAnswerLabel: 'B (5/8) dan D (7/8)',
            reasonCorrect: 'Karena semua penyebutnya 8, pecahan yang lebih besar dari 3/8 adalah pecahan dengan pembilang lebih besar dari 3, yaitu 5 dan 7.',
            steps: [
              'Bandingkan pembilang dengan angka 3.',
              '2 < 3 (salah), 5 > 3 (benar), 1 < 3 (salah), 7 > 3 (benar).',
            ],
            easyTip: 'Jika angka bawah sudah sama, tinggal cari angka atas yang lebih besar!',
            wrongOptionsReason: '2/8 dan 1/8 lebih kecil daripada 3/8.',
          },
          isApproved: true,
          createdAt: now,
          updatedAt: now,
        },
        opts: [
          { label: 'A', text: '2/8', isCorrect: false },
          { label: 'B', text: '5/8', isCorrect: true },
          { label: 'C', text: '1/8', isCorrect: false },
          { label: 'D', text: '7/8', isCorrect: true },
        ],
      },
      {
        q: {
          id: 'q_05',
          materialId: 'mat_03',
          competencyId: 'comp_energi_1',
          subjectId: 'subj_ipas',
          classId: 'cls_4a',
          chapter: 'Bab 2: Energi di Sekitar Kita',
          subchapter: '2.1 Sumber dan Perubahan Bentuk Energi',
          indicator: 'Menjodohkan alat rumah tangga dengan perubahan energi yang terjadi.',
          type: 'menjodohkan',
          difficulty: 'sedang',
          prompt: 'Pasangkan alat berikut dengan perubahan energi yang tepat!',
          correctAnswer: 'A:Listrik -> Panas|B:Listrik -> Gerak|C:Listrik -> Cahaya',
          explanation: {
            correctAnswerLabel: 'Setrika (Listrik -> Panas), Kipas Angin (Listrik -> Gerak), Lampu (Listrik -> Cahaya)',
            reasonCorrect: 'Setiap alat mengubah energi listrik menjadi energi utama sesuai fungsinya.',
            steps: [
              'Setrika terasa panas saat digunakan -> listrik menjadi panas.',
              'Kipas angin berputar -> listrik menjadi gerak.',
              'Lampu menerangi ruangan -> listrik menjadi cahaya.',
            ],
            easyTip: 'Pikirkan manfaat utama benda itu: menghangatkan = panas, berputar = gerak, menerangi = cahaya.',
          },
          isApproved: true,
          createdAt: now,
          updatedAt: now,
        },
        opts: [
          { label: 'A', text: 'Setrika Listrik', matchTarget: 'Listrik -> Panas', isCorrect: true },
          { label: 'B', text: 'Kipas Angin', matchTarget: 'Listrik -> Gerak', isCorrect: true },
          { label: 'C', text: 'Lampu Belajar', matchTarget: 'Listrik -> Cahaya', isCorrect: true },
        ],
      },
      {
        q: {
          id: 'q_06',
          materialId: 'mat_03',
          competencyId: 'comp_energi_1',
          subjectId: 'subj_ipas',
          classId: 'cls_4a',
          chapter: 'Bab 2: Energi di Sekitar Kita',
          subchapter: '2.1 Sumber dan Perubahan Bentuk Energi',
          indicator: 'Menjelaskan manfaat energi matahari dalam kehidupan sehari-hari.',
          type: 'uraian',
          difficulty: 'sulit',
          prompt: 'Sebutkan dua contoh manfaat energi matahari bagi kegiatan manusia di rumah setiap hari!',
          correctAnswer: 'Mengeringkan pakaian yang dicuci dan membantu panel surya menghasilkan listrik (atau mengeringkan bahan makanan / menerangi bumi di siang hari).',
          explanation: {
            correctAnswerLabel: 'Contoh: menjemur pakaian dan mengeringkan kerupuk/ikan serta penerangan alami.',
            reasonCorrect: 'Energi panas dan cahaya matahari dimanfaatkan langsung untuk pengeringan serta penerangan alami.',
            steps: [
              'Sebutkan energi yang berasal dari matahari (panas dan cahaya).',
              'Tuliskan 2 kegiatan rumah tangga yang memanfaatkannya.',
            ],
            easyTip: 'Bayangkan apa yang terjadi di halaman rumah saat siang hari yang cerah.',
          },
          isApproved: true,
          createdAt: now,
          updatedAt: now,
        },
        opts: [],
      },
    ];

    for (const item of seedQuestions) {
      db.QuestionBank.push(item.q);
      item.opts.forEach((o, idx) => {
        const opt: QuestionOptionRecord = {
          id: `opt_${item.q.id}_${idx + 1}`,
          questionId: item.q.id,
          label: o.label,
          text: o.text,
          matchTarget: o.matchTarget,
          orderIndex: idx,
          isCorrect: o.isCorrect,
        };
        db.QuestionOptions.push(opt);
      });
    }
  }

  if (db.Exams.length === 0) {
    const startIso = new Date(Date.now() - 3600 * 1000).toISOString();
    const endIso = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    db.Exams.push({
      id: 'exam_mat_4a',
      title: 'Penilaian Harian 1: Pecahan Sederhana',
      subjectId: 'subj_mat',
      classId: 'cls_4a',
      chapterFilter: 'Bab 1: Mengenal Pecahan',
      competencyFilter: '',
      questionCount: 4,
      scheduledStart: startIso,
      scheduledEnd: endIso,
      durationMinutes: 30,
      passingGrade: 75,
      maxAttempts: 2,
      shuffleQuestions: true,
      shuffleOptions: false,
      showResultToStudent: true,
      isActive: true,
      accessCode: 'MAT4A',
      createdBy: actorName,
      createdAt: now,
      updatedAt: now,
    });
    ['q_01', 'q_02', 'q_03', 'q_04'].forEach((qid, idx) => {
      db.ExamQuestions.push({
        id: `eq_seed_${idx + 1}`,
        examId: 'exam_mat_4a',
        questionId: qid,
        orderIndex: idx,
        weight: 1,
      });
    });
  }

  writeDb(db);
  return { seeded: true, message: 'Data kurikulum contoh lintas jenjang (SD Kelas 4A, SMP Kelas 7A, SMA Kelas 10A, 2 mapel, 3 peserta, 3 materi, 6 soal, 1 ujian aktif) berhasil dimuat.' };
}
