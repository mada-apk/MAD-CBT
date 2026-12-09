import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import {
  backupDatabase,
  cacheGet,
  cacheSet,
  clearCache,
  hashSecret,
  initializeDatabase,
  issueSessionToken,
  listBackups,
  logActivity,
  readDb,
  restoreDatabase,
  revokeSessionToken,
  sanitizeText,
  seedDemoData,
  type SessionClaims,
  validateDatabase,
  verifySecret,
  verifySessionToken,
  withDbLock,
  writeDb,
} from './server/database.ts';
import {
  extractTextLocally,
  generateQuestionsWithGeminiOrLocal,
  generateSingleQuestionWithAiOrLocal,
  parseBulkMaterialsWithAiOrLocal,
  processUploadedDocument,
  testGeminiConnection,
  type CandidateQuestion,
  type DifficultyPreset,
  type QuestionMixPreset,
} from './server/documentProcessor.ts';
import {
  buildDocxDocumentTemplate,
  buildTxtDocumentTemplate,
  buildXlsxDocumentTemplate,
  getBulkMaterialSampleText,
} from './server/documentTemplate.ts';
import {
  generateEducationalIllustration,
  ILLUSTRATION_DIR,
  sanitizeSvgMarkup,
  type IllustrationAspect,
  type IllustrationStyle,
} from './server/illustrationGenerator.ts';
import {
  generateQuestionAndImagePackage,
  regenerateSingleDraftWithImage,
} from './server/questionPackageGenerator.ts';
import { listGasAndDocFiles } from './server/gasBundle.ts';
import {
  buildDiagnosticOverview,
  computeDifficultyWeight,
  evaluateAnswer,
  finalizeExamResult,
  recalculateAnalyticsForStudent,
} from './server/scoringAndAnalytics.ts';
import {
  buildStudentTemplateCsv,
  buildStudentTemplateXlsx,
  processStudentImport,
} from './server/studentImport.ts';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  examAppliesToClass,
  isQuestionTypeAllowedInMode,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type AnswerRecord,
  type CardRecord,
  type ClassRecord,
  type CompetencyRecord,
  type DeliveryMode,
  type DifficultyLevel,
  type DocumentRecord,
  type ExamQuestionRecord,
  type ExamRecord,
  type ExamSessionRecord,
  type GeneratedQuestionDraft,
  type LearningProgressRecord,
  type MadCbtDatabase,
  type MaterialRecord,
  type QuestionBankRecord,
  type QuestionOptionRecord,
  type QuestionType,
  type SafeQuestionForStudent,
  type StudentRecord,
  type SubjectRecord,
  type UserRecord,
  type VisualStyle,
} from './src/types/cbt.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const WALLPAPER_DIR = path.resolve(UPLOAD_DIR, 'wallpapers');
const LANDING_HERO_DIR = path.resolve(UPLOAD_DIR, 'landing-heroes');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(WALLPAPER_DIR, { recursive: true });
fs.mkdirSync(LANDING_HERO_DIR, { recursive: true });

initializeDatabase();

const ALLOWED_EXTS = new Set(['.pdf', '.docx', '.doc', '.pptx', '.xlsx', '.txt', '.jpg', '.jpeg', '.png']);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `doc_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB max
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      cb(new Error('Format dokumen tidak didukung. Gunakan PDF, DOCX, DOC, PPTX, XLSX, TXT, JPG, atau PNG.'));
      return;
    }
    cb(null, true);
  },
});

const STUDENT_SHEET_EXTS = new Set(['.xlsx', '.xls', '.csv', '.txt']);
const uploadStudentSheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!STUDENT_SHEET_EXTS.has(ext)) {
      cb(new Error('Format file peserta tidak didukung. Gunakan .xlsx, .xls, atau .csv.'));
      return;
    }
    cb(null, true);
  },
});

const WALLPAPER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const uploadWallpaper = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, WALLPAPER_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `wp_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!WALLPAPER_EXTS.has(ext)) {
      cb(new Error('Format wallpaper harus JPG, JPEG, PNG, atau WEBP.'));
      return;
    }
    cb(null, true);
  },
});

const uploadLandingHero = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, LANDING_HERO_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `hero_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!WALLPAPER_EXTS.has(ext)) {
      cb(new Error('Format gambar tampilan awal harus JPG, JPEG, PNG, atau WEBP.'));
      return;
    }
    cb(null, true);
  },
});

const ILLUSTRATION_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.svg']);
const uploadIllustration = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, ILLUSTRATION_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `ill_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ILLUSTRATION_EXTS.has(ext)) {
      cb(new Error('Format gambar ilustrasi harus JPG, JPEG, PNG, WEBP, atau SVG.'));
      return;
    }
    cb(null, true);
  },
});

interface AuthedRequest extends express.Request {
  auth?: SessionClaims;
}

function requireAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login diperlukan.' });
    return;
  }
  const token = header.slice(7).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Token sesi tidak valid atau sudah berakhir.' });
    return;
  }
  req.auth = claims;
  next();
}

function requireTeacher(req: AuthedRequest, res: express.Response, next: express.NextFunction): void {
  if (!req.auth || (req.auth.role !== 'admin' && req.auth.role !== 'teacher')) {
    res.status(403).json({ error: 'Akses ditolak. Khusus Guru / Administrator.' });
    return;
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: express.Response, next: express.NextFunction): void {
  if (!req.auth || req.auth.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Pengaturan gambar tampilan awal khusus Administrator.' });
    return;
  }
  next();
}

function stripSensitiveUser(u: UserRecord) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    avatarUrl: u.avatarUrl,
    isActive: u.isActive,
    createdAt: u.createdAt,
  };
}

function toSafeQuestion(
  q: QuestionBankRecord,
  options: QuestionOptionRecord[],
  shuffleOptions = false,
): SafeQuestionForStudent {
  const qOpts = options
    .filter((o) => o.questionId === q.id)
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((o) => ({
      id: o.id,
      label: o.label,
      text: o.text,
      matchTarget: o.matchTarget,
      matchTargets: o.matchTargets,
      orderIndex: o.orderIndex,
    }));
  if (shuffleOptions && q.type === 'pg') {
    for (let i = qOpts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = qOpts[i]!;
      qOpts[i] = qOpts[j]!;
      qOpts[j] = tmp;
    }
  }
  return {
    id: q.id,
    materialId: q.materialId,
    competencyId: q.competencyId,
    subjectId: q.subjectId,
    classId: q.classId,
    chapter: q.chapter,
    subchapter: q.subchapter,
    indicator: q.indicator,
    type: q.type,
    difficulty: q.difficulty,
    prompt: q.prompt,
    imageUrl: q.imageUrl,
    imageCaption: q.imageCaption,
    matchColumns: q.matchColumns,
    essayConfig: q.essayConfig,
    options: qOpts,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/wallpapers/:fileName', (req, res) => {
    const safeName = path.basename(String(req.params.fileName || ''));
    const resolved = path.resolve(WALLPAPER_DIR, safeName);
    if (!safeName || !resolved.startsWith(WALLPAPER_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Wallpaper tidak ditemukan.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  app.get('/api/landing-heroes/:fileName', (req, res) => {
    const safeName = path.basename(String(req.params.fileName || ''));
    const resolved = path.resolve(LANDING_HERO_DIR, safeName);
    if (!safeName || !resolved.startsWith(LANDING_HERO_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Gambar tampilan awal tidak ditemukan.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  app.get('/api/illustrations/:fileName', (req, res) => {
    const safeName = path.basename(String(req.params.fileName || ''));
    const resolved = path.resolve(ILLUSTRATION_DIR, safeName);
    if (!safeName || !resolved.startsWith(ILLUSTRATION_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Ilustrasi tidak ditemukan.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (safeName.toLowerCase().endsWith('.svg')) {
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    }
    res.sendFile(resolved);
  });

  // 1. Bootstrap status & first-run admin claim
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const db = readDb();
    const hasTeacherAccount = db.Users.some((u) => u.role === 'admin' || u.role === 'teacher');
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const settings = db.Settings[0];
    res.json({
      needsAdminSetup: !hasTeacherAccount && !hasEnvPasscode,
      hasEnvAdminOverride: hasEnvPasscode,
      schoolName: settings?.schoolName || 'MAD CBT School',
      appTitle: settings?.appTitle || 'MAD CBT – Smart Learning & Examination System',
      hasDemoData: db.Students.length > 0 || db.Materials.length > 0,
      wallpaperPreset: settings?.wallpaperPreset || 'none',
      wallpaperImageUrl: settings?.wallpaperImageUrl || '',
      wallpaperOpacity: settings?.wallpaperOpacity ?? 28,
      landingHeroPreset: settings?.landingHeroPreset || 'classroom-default',
      landingHeroImageUrl: settings?.landingHeroImageUrl || '',
      landingHeroFit: settings?.landingHeroFit || 'cover',
      landingHeroPosition: settings?.landingHeroPosition || 'center',
      landingHeroHeight: settings?.landingHeroHeight || 'normal',
      landingHeroOverlay: settings?.landingHeroOverlay ?? 40,
      landingHeroShowText: settings?.landingHeroShowText ?? true,
    });
  });

  app.post('/api/auth/claim-admin', async (req, res) => {
    try {
      const fullName = sanitizeText(req.body?.fullName, 120);
      const email = sanitizeText(req.body?.email, 120).toLowerCase();
      const password = String(req.body?.password || '');
      const includeDemoData = Boolean(req.body?.includeDemoData);

      if (!fullName || !email || password.length < 6) {
        res.status(400).json({ error: 'Nama lengkap, email, dan password (minimal 6 karakter) wajib diisi.' });
        return;
      }

      const result = await withDbLock(() => {
        const db = readDb();
        const hasTeacher = db.Users.some((u) => u.role === 'admin' || u.role === 'teacher');
        const hasEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
        if (hasTeacher || hasEnv) {
          return { conflict: true as const };
        }
        const now = new Date().toISOString();
        const adminUser: UserRecord = {
          id: `usr_${crypto.randomUUID().slice(0, 8)}`,
          username: email.split('@')[0] || 'guru',
          email,
          fullName,
          role: 'admin',
          passwordHash: hashSecret(password),
          avatarUrl: '/src/assets/images/avatar_teacher_1796529331669.jpg',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
        db.Users.push(adminUser);
        if (db.Settings[0]) {
          db.Settings[0].teacherName = fullName;
          db.Settings[0].updatedAt = now;
        }
        if (includeDemoData) {
          seedDemoData(db, fullName);
        }
        logActivity(db, { userId: adminUser.id, actorName: fullName, role: 'admin' }, 'CLAIM_ADMIN', 'Users', adminUser.id, 'Aktivasi akun Guru/Administrator pertama');
        writeDb(db);
        const token = issueSessionToken({ uid: adminUser.id, role: adminUser.role });
        return { conflict: false as const, token, user: stripSensitiveUser(adminUser) };
      });

      if (result.conflict) {
        res.status(409).json({ error: 'Akun administrator sudah diaktifkan.' });
        return;
      }
      res.json({ token: result.token, user: result.user });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal aktivasi akun.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const mode = req.body?.roleMode === 'student' ? 'student' : 'teacher';
    const identifier = sanitizeText(req.body?.identifier, 120).toLowerCase();
    const secret = String(req.body?.secret || '');

    if (!identifier || !secret) {
      res.status(400).json({ error: 'Identitas dan kata sandi/PIN wajib diisi.' });
      return;
    }

    const db = readDb();

    if (mode === 'student') {
      const student = db.Students.find(
        (s) => s.studentCode.toLowerCase() === identifier || s.nisn.toLowerCase() === identifier,
      );
      if (!student || !verifySecret(secret, student.pinHash)) {
        res.status(401).json({ error: 'Kode peserta atau PIN tidak cocok.' });
        return;
      }
      const user = db.Users.find((u) => u.id === student.userId);
      const token = issueSessionToken({ uid: student.userId, role: 'student', studentId: student.id });
      await withDbLock(() => {
        const fresh = readDb();
        logActivity(fresh, { userId: student.userId, actorName: student.fullName, role: 'student' }, 'LOGIN', 'Students', student.id, 'Peserta didik masuk');
        writeDb(fresh);
      });
      res.json({
        token,
        user: user
          ? stripSensitiveUser(user)
          : { id: student.userId, username: student.studentCode, email: '', fullName: student.fullName, role: 'student', avatarUrl: student.avatarUrl, isActive: true, createdAt: student.createdAt },
        student: {
          id: student.id,
          studentCode: student.studentCode,
          nis: student.nis,
          nisn: student.nisn,
          fullName: student.fullName,
          classId: student.classId,
          gender: student.gender,
          avatarUrl: student.avatarUrl,
        },
      });
      return;
    }

    // Teacher / Admin login (env ADMIN_PASSCODE overrides if configured)
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const matchedTeacher = db.Users.find(
      (u) =>
        (u.role === 'admin' || u.role === 'teacher') &&
        (u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier),
    );

    if (envPasscode && secret === envPasscode) {
      let adminUser = matchedTeacher || db.Users.find((u) => u.role === 'admin');
      if (!adminUser) {
        const now = new Date().toISOString();
        adminUser = {
          id: `usr_${crypto.randomUUID().slice(0, 8)}`,
          username: identifier,
          email: identifier.includes('@') ? identifier : `${identifier}@madcbt.sch.id`,
          fullName: 'Administrator MAD CBT',
          role: 'admin',
          passwordHash: hashSecret(envPasscode),
          avatarUrl: '/src/assets/images/avatar_teacher_1796529331669.jpg',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
        await withDbLock(() => {
          const fresh = readDb();
          fresh.Users.push(adminUser!);
          writeDb(fresh);
        });
      }
      const token = issueSessionToken({ uid: adminUser.id, role: adminUser.role });
      res.json({ token, user: stripSensitiveUser(adminUser) });
      return;
    }

    if (!matchedTeacher || !verifySecret(secret, matchedTeacher.passwordHash)) {
      res.status(401).json({ error: 'Email/username atau password guru tidak valid.' });
      return;
    }

    const token = issueSessionToken({ uid: matchedTeacher.id, role: matchedTeacher.role });
    await withDbLock(() => {
      const fresh = readDb();
      logActivity(fresh, { userId: matchedTeacher.id, actorName: matchedTeacher.fullName, role: matchedTeacher.role }, 'LOGIN', 'Users', matchedTeacher.id, 'Guru/Admin masuk');
      writeDb(fresh);
    });
    res.json({ token, user: stripSensitiveUser(matchedTeacher) });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth?.jti) revokeSessionToken(req.auth.jti);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const user = db.Users.find((u) => u.id === req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const student = req.auth!.studentId ? db.Students.find((s) => s.id === req.auth!.studentId) : undefined;
    res.json({
      user: stripSensitiveUser(user),
      student: student
        ? {
            id: student.id,
            studentCode: student.studentCode,
            nis: student.nis,
            nisn: student.nisn,
            fullName: student.fullName,
            classId: student.classId,
            gender: student.gender,
            avatarUrl: student.avatarUrl,
          }
        : undefined,
    });
  });

  // 2. Role-scoped workspace bootstrap data (NEVER leaks answer keys or other students' private data to students)
  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const auth = req.auth!;
    const settings = db.Settings[0];

    if (auth.role === 'student') {
      const stu = db.Students.find((s) => s.id === auth.studentId);
      if (!stu) {
        res.status(404).json({ error: 'Profil peserta didik tidak ditemukan.' });
        return;
      }
      const approvedMaterials = db.Materials.filter((m) => m.isApproved);
      const myProgress = db.LearningProgress.filter((p) => p.studentId === stu.id);
      const matchingClassExams = db.Exams.filter((e) => examAppliesToClass(e, stu.classId));
      const myExams = matchingClassExams.filter((e) => e.isActive);
      const inactiveExams = matchingClassExams
        .filter((e) => !e.isActive)
        .map((e) => ({
          id: e.id,
          title: e.title,
          subjectId: e.subjectId,
          classId: e.classId,
          targetClassIds: e.targetClassIds,
          questionCount: e.questionCount,
          durationMinutes: e.durationMinutes,
          examMode: e.examMode,
          isActive: false,
        }));
      const examTitlesById: Record<string, string> = {};
      for (const e of db.Exams) {
        examTitlesById[e.id] = e.title;
      }
      const mySessions = db.ExamSessions.filter((s) => s.studentId === stu.id);
      const myResults = db.Results.filter((r) => {
        if (r.studentId !== stu.id) return false;
        const ex = db.Exams.find((e) => e.id === r.examId);
        return ex ? ex.showResultToStudent : true;
      });
      const myAnalytics = db.Analytics.filter((a) => a.studentId === stu.id);
      const myCards = db.Cards.filter((c) => c.studentId === stu.id);

      // Count approved questions per material without leaking prompts/answers
      const questionCountByMaterial: Record<string, number> = {};
      for (const q of db.QuestionBank) {
        if (!q.isApproved) continue;
        questionCountByMaterial[q.materialId] = (questionCountByMaterial[q.materialId] || 0) + 1;
      }

      // Build reviewedQuestions ONLY from student's own completed practice attempts or submitted exams with showResultToStudent=true
      const completedSessionIds = new Set(
        mySessions.filter((s) => s.status === 'submitted' || s.status === 'timed_out').map((s) => s.id),
      );
      const visibleExamIds = new Set(
        db.Exams.filter((e) => e.showResultToStudent).map((e) => e.id),
      );
      const latestByQuestion = new Map<string, (typeof db.Answers)[number]>();
      const myAnswersSorted = db.Answers.filter((a) => {
        if (a.studentId !== stu.id) return false;
        if (a.mode === 'practice') return true;
        if (a.mode === 'exam' && a.examId && completedSessionIds.has(a.sessionId) && visibleExamIds.has(a.examId)) {
          return true;
        }
        return false;
      }).sort((a, b) => new Date(b.answeredAt).getTime() - new Date(a.answeredAt).getTime());

      for (const ans of myAnswersSorted) {
        if (!latestByQuestion.has(ans.questionId)) {
          latestByQuestion.set(ans.questionId, ans);
        }
      }

      const reviewedQuestions = Array.from(latestByQuestion.values())
        .map((ans) => {
          const q = db.QuestionBank.find((item) => item.id === ans.questionId);
          if (!q) return null;
          return {
            questionId: q.id,
            materialId: q.materialId,
            subjectId: q.subjectId,
            classId: q.classId,
            chapter: q.chapter,
            subchapter: q.subchapter,
            type: q.type,
            difficulty: q.difficulty,
            prompt: q.prompt,
            imageUrl: q.imageUrl,
            imageCaption: q.imageCaption,
            options: db.QuestionOptions.filter((o) => o.questionId === q.id)
              .sort((a, b) => a.orderIndex - b.orderIndex)
              .map((o) => ({ label: o.label, text: o.text, matchTarget: o.matchTarget, matchTargets: o.matchTargets })),
            studentAnswer: ans.studentAnswer,
            isCorrect: ans.isCorrect,
            correctAnswer: q.correctAnswer,
            explanation: q.explanation,
            sourceMode: ans.mode,
            answeredAt: ans.answeredAt,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      res.json({
        role: 'student',
        settings,
        classes: db.Classes,
        subjects: db.Subjects,
        competencies: db.Competencies,
        materials: approvedMaterials,
        learningProgress: myProgress,
        exams: myExams,
        inactiveExams,
        examTitlesById,
        examSessions: mySessions,
        results: myResults,
        analytics: myAnalytics,
        cards: myCards,
        questionCountByMaterial,
        reviewedQuestions,
      });
      return;
    }

    // Teacher / Admin full workspace (with cached read option)
    const cached = cacheGet<Record<string, unknown>>('teacher_workspace');
    if (cached) {
      res.json(cached);
      return;
    }

    const payload = {
      role: auth.role,
      settings,
      classes: db.Classes,
      subjects: db.Subjects,
      students: db.Students.map((s) => ({
        id: s.id,
        userId: s.userId,
        studentCode: s.studentCode,
        displayPin: s.displayPin || '',
        nis: s.nis,
        nisn: s.nisn,
        fullName: s.fullName,
        classId: s.classId,
        gender: s.gender,
        avatarUrl: s.avatarUrl,
        createdAt: s.createdAt,
      })),
      documents: db.Documents,
      materials: db.Materials,
      competencies: db.Competencies,
      questions: db.QuestionBank,
      questionOptions: db.QuestionOptions,
      exams: db.Exams,
      examQuestions: db.ExamQuestions,
      examSessions: db.ExamSessions,
      answers: db.Answers,
      results: db.Results,
      analytics: db.Analytics,
      cards: db.Cards,
      activityLogs: db.ActivityLogs.slice(0, 60),
    };
    cacheSet('teacher_workspace', payload, 10000);
    res.json(payload);
  });

  // 3. Classes, Subjects, Students, Settings CRUD (Teacher/Admin)
  app.post('/api/classes', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const name = sanitizeText(req.body?.name, 80);
    const gradeLevel = Number(req.body?.gradeLevel ?? 1);
    const allowedLevels = new Set(['PAUD/TK', 'SD/MI', 'SMP/MTs', 'SMA/MA/SMK', 'Umum']);
    const inferredLevel =
      gradeLevel <= 0 ? 'PAUD/TK' : gradeLevel <= 6 ? 'SD/MI' : gradeLevel <= 9 ? 'SMP/MTs' : gradeLevel <= 12 ? 'SMA/MA/SMK' : 'Umum';
    const educationLevel = (allowedLevels.has(req.body?.educationLevel) ? req.body.educationLevel : inferredLevel) as ClassRecord['educationLevel'];
    const homeroomTeacher = sanitizeText(req.body?.homeroomTeacher, 100);
    const academicYear = sanitizeText(req.body?.academicYear, 30) || '2026/2027';
    if (!name) {
      res.status(400).json({ error: 'Nama kelas wajib diisi.' });
      return;
    }
    const created = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      const rec: ClassRecord = {
        id: `cls_${crypto.randomUUID().slice(0, 8)}`,
        name,
        educationLevel,
        gradeLevel,
        homeroomTeacher,
        academicYear,
        createdAt: now,
        updatedAt: now,
      };
      db.Classes.push(rec);
      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'CREATE_CLASS', 'Classes', rec.id, `Menambah kelas ${name} (${educationLevel})`);
      writeDb(db);
      return rec;
    });
    res.json(created);
  });

  app.delete('/api/classes/:id', requireAuth, requireTeacher, async (req, res) => {
    await withDbLock(() => {
      const db = readDb();
      db.Classes = db.Classes.filter((c) => c.id !== req.params.id);
      writeDb(db);
    });
    res.json({ ok: true });
  });

  app.post('/api/subjects', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const code = sanitizeText(req.body?.code, 30).toUpperCase();
    const name = sanitizeText(req.body?.name, 100);
    const description = sanitizeText(req.body?.description, 300);
    const colorHex = sanitizeText(req.body?.colorHex, 20) || '#2563EB';
    if (!name || !code) {
      res.status(400).json({ error: 'Kode dan nama mata pelajaran wajib diisi.' });
      return;
    }
    const created = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      const rec: SubjectRecord = {
        id: `subj_${crypto.randomUUID().slice(0, 8)}`,
        code,
        name,
        description,
        colorHex,
        createdAt: now,
        updatedAt: now,
      };
      db.Subjects.push(rec);
      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'CREATE_SUBJECT', 'Subjects', rec.id, `Menambah mapel ${name}`);
      writeDb(db);
      return rec;
    });
    res.json(created);
  });

  app.delete('/api/subjects/:id', requireAuth, requireTeacher, async (req, res) => {
    await withDbLock(() => {
      const db = readDb();
      db.Subjects = db.Subjects.filter((s) => s.id !== req.params.id);
      writeDb(db);
    });
    res.json({ ok: true });
  });

  app.post('/api/students', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const fullName = sanitizeText(req.body?.fullName, 120);
    const classId = sanitizeText(req.body?.classId, 60);
    const nis = sanitizeText(req.body?.nis, 40);
    const nisn = sanitizeText(req.body?.nisn, 40);
    const gender = req.body?.gender === 'P' ? 'P' : 'L';
    const customCode = sanitizeText(req.body?.studentCode, 40).toUpperCase();
    const rawPin = sanitizeText(req.body?.pin, 30);

    if (!fullName || !classId) {
      res.status(400).json({ error: 'Nama peserta didik dan kelas wajib diisi.' });
      return;
    }

    const created = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      const seq = String(db.Students.length + 1).padStart(3, '0');
      const cls = db.Classes.find((c) => c.id === classId);
      const prefix = cls?.educationLevel === 'SMP/MTs' ? 'SMP' : cls?.educationLevel === 'SMA/MA/SMK' ? 'SMA' : cls?.educationLevel === 'PAUD/TK' ? 'TK' : cls?.educationLevel === 'Umum' ? 'UMM' : 'PES';
      const studentCode = customCode || `${prefix}-${seq}`;
      if (db.Students.some((s) => s.studentCode.toLowerCase() === studentCode.toLowerCase())) {
        throw new Error(`Kode peserta ${studentCode} sudah digunakan.`);
      }
      const initialPin = rawPin || studentCode;
      const pinHash = hashSecret(initialPin);
      const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const avatarUrl =
        gender === 'P'
          ? '/src/assets/images/avatar_student_girl_1796529329893.jpg'
          : '/src/assets/images/avatar_student_boy_1796529330248.jpg';

      const userRec: UserRecord = {
        id: userId,
        username: studentCode,
        email: `${studentCode.toLowerCase()}@siswa.madcbt.sch.id`,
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
        studentCode,
        nis: nis || `2026${seq}`,
        nisn: nisn || `016${Date.now().toString().slice(-7)}`,
        fullName,
        classId,
        gender,
        avatarUrl,
        pinHash,
        displayPin: initialPin,
        createdAt: now,
        updatedAt: now,
      };
      db.Users.push(userRec);
      db.Students.push(stuRec);
      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'CREATE_STUDENT', 'Students', stuRec.id, `Menambah peserta ${fullName} (${studentCode})`);
      writeDb(db);
      return { student: { ...stuRec, pinHash: undefined }, initialPin };
    });

    res.json(created);
  });

  app.put('/api/students/:id/pin', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const rawPin = sanitizeText(req.body?.pin, 30);
    if (rawPin && rawPin.length < 4) {
      res.status(400).json({ error: 'PIN minimal 4 karakter.' });
      return;
    }
    const generatedPin = rawPin || String(Math.floor(100000 + Math.random() * 900000));
    const updated = await withDbLock(() => {
      const db = readDb();
      const stu = db.Students.find((s) => s.id === req.params.id);
      if (!stu) return null;
      const now = new Date().toISOString();
      const pinHash = hashSecret(generatedPin);
      stu.pinHash = pinHash;
      stu.displayPin = generatedPin;
      stu.updatedAt = now;
      const usr = db.Users.find((u) => u.id === stu.userId);
      if (usr) {
        usr.passwordHash = pinHash;
        usr.updatedAt = now;
      }
      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'RESET_STUDENT_PIN', 'Students', stu.id, `Memperbarui PIN peserta ${stu.fullName} (${stu.studentCode})`);
      writeDb(db);
      return {
        ok: true,
        id: stu.id,
        studentCode: stu.studentCode,
        displayPin: generatedPin,
      };
    });

    if (!updated) {
      res.status(404).json({ error: 'Peserta didik tidak ditemukan.' });
      return;
    }
    res.json(updated);
  });

  app.get('/api/students/template', requireAuth, requireTeacher, (req, res) => {
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const db = readDb();
    if (format === 'csv') {
      const csv = buildStudentTemplateCsv(db.Classes);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="format_upload_peserta_mad_cbt.csv"');
      res.send(csv);
      return;
    }
    const buf = buildStudentTemplateXlsx(db.Classes);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="format_upload_peserta_mad_cbt.xlsx"');
    res.send(buf);
  });

  app.post('/api/students/import', requireAuth, requireTeacher, uploadStudentSheet.single('file'), async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Berkas Excel (.xlsx/.xls) atau CSV (.csv) wajib dipilih.' });
        return;
      }
      const defaultClassId = sanitizeText(req.body?.defaultClassId, 60);
      const duplicateMode = req.body?.duplicateMode === 'update' ? 'update' : 'skip';
      const preview = String(req.body?.preview ?? req.query?.preview ?? '') === 'true' || String(req.query?.preview ?? '') === '1';

      if (preview) {
        const snapDb = structuredClone(readDb());
        const report = processStudentImport({
          db: snapDb,
          buffer: file.buffer,
          originalName: file.originalname,
          defaultClassId,
          duplicateMode,
          preview: true,
          hashSecretFn: hashSecret,
        });
        res.json(report);
        return;
      }

      const report = await withDbLock(() => {
        const db = readDb();
        const out = processStudentImport({
          db,
          buffer: file.buffer,
          originalName: file.originalname,
          defaultClassId,
          duplicateMode,
          preview: false,
          hashSecretFn: hashSecret,
        });
        if (out.importedCount > 0 || out.updatedCount > 0) {
          logActivity(
            db,
            { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
            'IMPORT_STUDENTS',
            'Students',
            defaultClassId || 'BULK',
            `Impor massal peserta didik: +${out.importedCount} baru, ${out.updatedCount} diperbarui, ${out.skippedCount} dilewati`,
          );
          writeDb(db);
        }
        return out;
      });

      res.json(report);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memproses file peserta didik.' });
    }
  });

  app.delete('/api/students/:id', requireAuth, requireTeacher, async (req, res) => {
    await withDbLock(() => {
      const db = readDb();
      const target = db.Students.find((s) => s.id === req.params.id);
      db.Students = db.Students.filter((s) => s.id !== req.params.id);
      if (target) {
        db.Users = db.Users.filter((u) => u.id !== target.userId);
      }
      writeDb(db);
    });
    res.json({ ok: true });
  });

  app.put('/api/settings', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const allowedWallpapers = new Set([
      'none',
      'ocean-breeze',
      'emerald-meadow',
      'sunset-warm',
      'midnight-aurora',
      'dot-grid',
      'classroom-photo',
      'custom',
    ]);
    const allowedLandingHeroes = new Set([
      'classroom-default',
      'digital-library',
      'science-exploration',
      'campus-bright',
      'gradient-minimal',
      'custom',
    ]);
    const allowedLandingFits = new Set(['cover', 'contain']);
    const allowedLandingPositions = new Set(['center', 'top', 'bottom', 'left', 'right']);
    const allowedLandingHeights = new Set(['compact', 'normal', 'tall']);
    const body = req.body || {};
    const touchesLandingHero =
      body.landingHeroPreset !== undefined ||
      body.landingHeroImageUrl !== undefined ||
      body.landingHeroFit !== undefined ||
      body.landingHeroPosition !== undefined ||
      body.landingHeroHeight !== undefined ||
      body.landingHeroOverlay !== undefined ||
      body.landingHeroShowText !== undefined;
    if (touchesLandingHero && req.auth?.role !== 'admin') {
      res.status(403).json({ error: 'Akses ditolak. Pengaturan gambar tampilan awal hanya dapat diubah oleh Admin.' });
      return;
    }
    const updated = await withDbLock(() => {
      const db = readDb();
      const cur = db.Settings[0]!;
      const nextPreset = allowedWallpapers.has(String(body.wallpaperPreset))
        ? (String(body.wallpaperPreset) as NonNullable<typeof cur.wallpaperPreset>)
        : (cur.wallpaperPreset || 'none');
      const nextImageUrl =
        typeof body.wallpaperImageUrl === 'string'
          ? sanitizeText(body.wallpaperImageUrl, 500)
          : (cur.wallpaperImageUrl || '');
      const rawOpacity = Number(body.wallpaperOpacity ?? cur.wallpaperOpacity ?? 28);
      const nextOpacity = Number.isFinite(rawOpacity) ? Math.min(90, Math.max(10, Math.round(rawOpacity))) : 28;
      const nextHeroPreset = allowedLandingHeroes.has(String(body.landingHeroPreset))
        ? (String(body.landingHeroPreset) as NonNullable<typeof cur.landingHeroPreset>)
        : (cur.landingHeroPreset || 'classroom-default');
      const nextHeroImageUrl =
        typeof body.landingHeroImageUrl === 'string'
          ? sanitizeText(body.landingHeroImageUrl, 500)
          : (cur.landingHeroImageUrl || '');
      const nextHeroFit = allowedLandingFits.has(String(body.landingHeroFit))
        ? (String(body.landingHeroFit) as NonNullable<typeof cur.landingHeroFit>)
        : (cur.landingHeroFit || 'cover');
      const nextHeroPosition = allowedLandingPositions.has(String(body.landingHeroPosition))
        ? (String(body.landingHeroPosition) as NonNullable<typeof cur.landingHeroPosition>)
        : (cur.landingHeroPosition || 'center');
      const nextHeroHeight = allowedLandingHeights.has(String(body.landingHeroHeight))
        ? (String(body.landingHeroHeight) as NonNullable<typeof cur.landingHeroHeight>)
        : (cur.landingHeroHeight || 'normal');
      const rawHeroOverlay = Number(body.landingHeroOverlay ?? cur.landingHeroOverlay ?? 40);
      const nextHeroOverlay = Number.isFinite(rawHeroOverlay)
        ? Math.min(80, Math.max(0, Math.round(rawHeroOverlay / 10) * 10))
        : 40;
      const nextHeroShowText =
        typeof body.landingHeroShowText === 'boolean'
          ? body.landingHeroShowText
          : (cur.landingHeroShowText ?? true);
      const nextQuestionTypesByMode = {
        cbt:
          body.questionTypesByMode?.cbt !== undefined
            ? sanitizeCbtQuestionTypes(body.questionTypesByMode.cbt)
            : sanitizeCbtQuestionTypes(cur.questionTypesByMode?.cbt),
        non_cbt:
          body.questionTypesByMode?.non_cbt !== undefined
            ? sanitizeNonCbtQuestionTypes(body.questionTypesByMode.non_cbt)
            : sanitizeNonCbtQuestionTypes(cur.questionTypesByMode?.non_cbt),
      };
      const next = {
        ...cur,
        schoolName: sanitizeText(body.schoolName, 120) || cur.schoolName,
        educationLevel: body.educationLevel || cur.educationLevel || 'Semua Jenjang',
        schoolLogoUrl: sanitizeText(body.schoolLogoUrl, 500),
        principalName: sanitizeText(body.principalName, 120) || cur.principalName,
        teacherName: sanitizeText(body.teacherName, 120) || cur.teacherName,
        academicYear: sanitizeText(body.academicYear, 30) || cur.academicYear,
        semester: body.semester === 'Genap' ? ('Genap' as const) : ('Ganjil' as const),
        defaultPassingGrade: Math.min(100, Math.max(0, Number(body.defaultPassingGrade ?? cur.defaultPassingGrade))),
        defaultDurationMinutes: Math.max(0, Number(body.defaultDurationMinutes ?? cur.defaultDurationMinutes)),
        showExamResultsDefault: Boolean(body.showExamResultsDefault ?? cur.showExamResultsDefault),
        themeAccent: (['blue', 'indigo', 'cyan'].includes(body.themeAccent) ? body.themeAccent : cur.themeAccent) as 'blue' | 'indigo' | 'cyan',
        appTitle: sanitizeText(body.appTitle, 140) || cur.appTitle,
        wallpaperPreset: nextPreset,
        wallpaperImageUrl: nextImageUrl,
        wallpaperOpacity: nextOpacity,
        landingHeroPreset: nextHeroPreset,
        landingHeroImageUrl: nextHeroImageUrl,
        landingHeroFit: nextHeroFit,
        landingHeroPosition: nextHeroPosition,
        landingHeroHeight: nextHeroHeight,
        landingHeroOverlay: nextHeroOverlay,
        landingHeroShowText: nextHeroShowText,
        scoringFormula: body.scoringFormula === 'weighted_difficulty' ? ('weighted_difficulty' as const) : ('standard_100' as const),
        questionTypesByMode: nextQuestionTypesByMode,
        masteryThresholds: {
          sangatBaik: Number(body.masteryThresholds?.sangatBaik ?? cur.masteryThresholds.sangatBaik),
          baik: Number(body.masteryThresholds?.baik ?? cur.masteryThresholds.baik),
          cukup: Number(body.masteryThresholds?.cukup ?? cur.masteryThresholds.cukup),
          minEvidenceCount: Math.max(1, Number(body.masteryThresholds?.minEvidenceCount ?? cur.masteryThresholds.minEvidenceCount)),
        },
        updatedAt: new Date().toISOString(),
      };
      db.Settings[0] = next;
      logActivity(db, { userId: req.auth!.uid, actorName: 'Admin', role: req.auth!.role }, 'UPDATE_SETTINGS', 'Settings', 'default', 'Memperbarui pengaturan sekolah');
      clearCache();
      writeDb(db);
      return next;
    });
    res.json(updated);
  });

  app.post('/api/settings/wallpaper/upload', requireAuth, requireTeacher, uploadWallpaper.single('wallpaper'), async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Berkas gambar wallpaper wajib dipilih.' });
        return;
      }
      const resolvedPath = path.resolve(file.path);
      if (!resolvedPath.startsWith(WALLPAPER_DIR + path.sep)) {
        res.status(400).json({ error: 'Path berkas wallpaper tidak valid.' });
        return;
      }

      const publicUrl = `/api/wallpapers/${path.basename(resolvedPath)}`;
      const updated = await withDbLock(() => {
        const db = readDb();
        const cur = db.Settings[0]!;
        const oldUrl = cur.wallpaperImageUrl || '';
        if (oldUrl.startsWith('/api/wallpapers/')) {
          const oldPath = path.resolve(WALLPAPER_DIR, path.basename(oldUrl));
          if (oldPath !== resolvedPath && oldPath.startsWith(WALLPAPER_DIR + path.sep) && fs.existsSync(oldPath)) {
            try {
              fs.unlinkSync(oldPath);
            } catch {
              // ignore unlink error
            }
          }
        }
        const rawOpacity = Number(req.body?.wallpaperOpacity ?? cur.wallpaperOpacity ?? 35);
        const nextOpacity = Number.isFinite(rawOpacity) ? Math.min(90, Math.max(10, Math.round(rawOpacity))) : 35;
        const next = {
          ...cur,
          wallpaperPreset: 'custom' as const,
          wallpaperImageUrl: publicUrl,
          wallpaperOpacity: nextOpacity,
          updatedAt: new Date().toISOString(),
        };
        db.Settings[0] = next;
        logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'UPLOAD_WALLPAPER', 'Settings', 'default', 'Mengunggah wallpaper kustom aplikasi');
        clearCache();
        writeDb(db);
        return next;
      });

      res.json({ settings: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengunggah wallpaper.' });
    }
  });

  app.delete('/api/settings/wallpaper', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const updated = await withDbLock(() => {
      const db = readDb();
      const cur = db.Settings[0]!;
      const oldUrl = cur.wallpaperImageUrl || '';
      if (oldUrl.startsWith('/api/wallpapers/')) {
        const oldPath = path.resolve(WALLPAPER_DIR, path.basename(oldUrl));
        if (oldPath.startsWith(WALLPAPER_DIR + path.sep) && fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore
          }
        }
      }
      const next = {
        ...cur,
        wallpaperPreset: 'none' as const,
        wallpaperImageUrl: '',
        updatedAt: new Date().toISOString(),
      };
      db.Settings[0] = next;
      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'DELETE_WALLPAPER', 'Settings', 'default', 'Menghapus wallpaper kustom');
      clearCache();
      writeDb(db);
      return next;
    });
    res.json({ settings: updated });
  });

  app.post('/api/settings/landing-hero/upload', requireAuth, requireAdmin, (req: AuthedRequest, res, next) => {
    uploadLandingHero.single('heroImage')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengunggah gambar tampilan awal.' });
        return;
      }
      next();
    });
  }, async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Berkas gambar tampilan awal wajib dipilih.' });
        return;
      }
      const resolvedPath = path.resolve(file.path);
      if (!resolvedPath.startsWith(LANDING_HERO_DIR + path.sep)) {
        res.status(400).json({ error: 'Path berkas gambar tidak valid.' });
        return;
      }

      const publicUrl = `/api/landing-heroes/${path.basename(resolvedPath)}`;
      const updated = await withDbLock(() => {
        const db = readDb();
        const cur = db.Settings[0]!;
        const oldUrl = cur.landingHeroImageUrl || '';
        if (oldUrl.startsWith('/api/landing-heroes/')) {
          const oldPath = path.resolve(LANDING_HERO_DIR, path.basename(oldUrl));
          if (oldPath !== resolvedPath && oldPath.startsWith(LANDING_HERO_DIR + path.sep) && fs.existsSync(oldPath)) {
            try {
              fs.unlinkSync(oldPath);
            } catch {
              // ignore unlink error
            }
          }
        }
        const next = {
          ...cur,
          landingHeroPreset: 'custom' as const,
          landingHeroImageUrl: publicUrl,
          updatedAt: new Date().toISOString(),
        };
        db.Settings[0] = next;
        logActivity(db, { userId: req.auth!.uid, actorName: 'Admin', role: req.auth!.role }, 'UPLOAD_LANDING_HERO', 'Settings', 'default', 'Mengunggah gambar tampilan awal aplikasi');
        clearCache();
        writeDb(db);
        return next;
      });

      res.json({ settings: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengunggah gambar tampilan awal.' });
    }
  });

  app.delete('/api/settings/landing-hero', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    const updated = await withDbLock(() => {
      const db = readDb();
      const cur = db.Settings[0]!;
      const oldUrl = cur.landingHeroImageUrl || '';
      if (oldUrl.startsWith('/api/landing-heroes/')) {
        const oldPath = path.resolve(LANDING_HERO_DIR, path.basename(oldUrl));
        if (oldPath.startsWith(LANDING_HERO_DIR + path.sep) && fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore
          }
        }
      }
      const next = {
        ...cur,
        landingHeroPreset: 'classroom-default' as const,
        landingHeroImageUrl: '',
        landingHeroFit: 'cover' as const,
        landingHeroPosition: 'center' as const,
        landingHeroHeight: 'normal' as const,
        landingHeroOverlay: 40,
        landingHeroShowText: true,
        updatedAt: new Date().toISOString(),
      };
      db.Settings[0] = next;
      logActivity(db, { userId: req.auth!.uid, actorName: 'Admin', role: req.auth!.role }, 'RESET_LANDING_HERO', 'Settings', 'default', 'Mengembalikan gambar tampilan awal ke default');
      clearCache();
      writeDb(db);
      return next;
    });
    res.json({ settings: updated });
  });

  function insertCandidateQuestionsToDb(
    db: MadCbtDatabase,
    candidates: CandidateQuestion[],
    meta: {
      materialId: string;
      competencyId: string;
      subjectId: string;
      classId: string;
      chapter: string;
      subchapter: string;
      indicator: string;
      sourceDocumentId?: string;
    },
  ): QuestionBankRecord[] {
    const now = new Date().toISOString();
    const created: QuestionBankRecord[] = [];
    for (const cq of candidates) {
      if (!cq.prompt || !cq.prompt.trim()) continue;
      const qId = `q_${crypto.randomUUID().slice(0, 8)}`;
      const qType = cq.type || 'pg';
      const qRec: QuestionBankRecord = {
        id: qId,
        materialId: meta.materialId,
        competencyId: meta.competencyId,
        subjectId: meta.subjectId,
        classId: meta.classId,
        chapter: meta.chapter,
        subchapter: meta.subchapter,
        indicator: meta.indicator,
        type: qType,
        difficulty: cq.difficulty || 'sedang',
        prompt: cq.prompt.trim(),
        imageUrl: cq.imageUrl ? sanitizeText(cq.imageUrl, 400) : undefined,
        imageCaption: cq.imageCaption ? sanitizeText(cq.imageCaption, 200) : undefined,
        correctAnswer: cq.correctAnswer,
        explanation: {
          correctAnswerLabel: cq.correctAnswer,
          reasonCorrect: cq.reasonCorrect || cq.explanation || 'Sesuai materi dokumen.',
          steps: cq.steps || [],
          formulaUsed: cq.formulaUsed,
          easyTip: cq.easyTip || 'Baca kembali inti materi pada subbab ini.',
          wrongOptionsReason: cq.wrongOptionsReason,
          similarExample: cq.similarExample,
        },
        sourceDocumentId: meta.sourceDocumentId,
        isApproved: true,
        createdAt: now,
        updatedAt: now,
      };
      db.QuestionBank.push(qRec);
      created.push(qRec);

      if (qType === 'benar_salah') {
        const isTrueAns = cq.correctAnswer.trim().toLowerCase() === 'benar';
        db.QuestionOptions.push(
          { id: `opt_${qId}_1`, questionId: qId, label: 'Benar', text: 'Benar', orderIndex: 0, isCorrect: isTrueAns },
          { id: `opt_${qId}_2`, questionId: qId, label: 'Salah', text: 'Salah', orderIndex: 1, isCorrect: !isTrueAns },
        );
      } else if (qType === 'menjodohkan') {
        const pairs = cq.correctAnswer
          .split('|')
          .map((p) => p.trim())
          .filter(Boolean);
        pairs.forEach((pair, idx) => {
          const colonIdx = pair.indexOf(':');
          const label = colonIdx > 0 ? pair.slice(0, colonIdx).trim().toUpperCase() : String.fromCharCode(65 + idx);
          const rhs = colonIdx > 0 ? pair.slice(colonIdx + 1).trim() : pair;
          const targets = rhs.split('::').map((t) => t.trim()).filter(Boolean);
          const rawOpt = (cq.options || [])[idx] || '';
          const leftText = rawOpt.includes('::') ? rawOpt.split('::')[0]!.trim() : rawOpt || `Item ${label}`;
          db.QuestionOptions.push({
            id: `opt_${qId}_${idx + 1}`,
            questionId: qId,
            label,
            text: leftText,
            matchTarget: targets[0] || rhs,
            matchTargets: targets.length > 0 ? targets : [rhs],
            orderIndex: idx,
            isCorrect: true,
          });
        });
      } else if (qType === 'pg' || qType === 'pg_kompleks') {
        const letters = ['A', 'B', 'C', 'D', 'E'];
        const correctLabels = new Set(cq.correctAnswer.toUpperCase().split(',').map((s) => s.trim()));
        (cq.options || []).forEach((optText, i) => {
          const label = letters[i] || String(i + 1);
          db.QuestionOptions.push({
            id: `opt_${qId}_${i + 1}`,
            questionId: qId,
            label,
            text: optText,
            orderIndex: i,
            isCorrect: correctLabels.has(label) || cq.correctAnswer === optText,
          });
        });
      }
    }
    return created;
  }

  function publishDocumentToMaterialsAndQuestions(
    db: MadCbtDatabase,
    doc: DocumentRecord,
  ): { material: MaterialRecord; questionsCreated: number; competenciesCreated: number } {
    const now = new Date().toISOString();
    const ex = doc.extractedPayload;

    const compIds: string[] = [];
    const compsToMake =
      ex.competencies.length > 0
        ? ex.competencies
        : [
            {
              code: `KD.${db.Competencies.length + 1}`,
              title: ex.subchapter || doc.fileName,
              indicator: ex.learningObjectives[0] || 'Memahami isi materi dokumen',
            },
          ];

    for (const c of compsToMake) {
      const cid = `comp_${crypto.randomUUID().slice(0, 8)}`;
      const compRec: CompetencyRecord = {
        id: cid,
        code: sanitizeText(c.code, 40),
        subjectId: doc.subjectId,
        classId: doc.classId,
        chapter: sanitizeText(ex.chapter, 140),
        subchapter: sanitizeText(ex.subchapter, 140),
        title: sanitizeText(c.title, 200),
        learningObjective: ex.learningObjectives[0] || c.title,
        indicator: sanitizeText(c.indicator, 200),
        createdAt: now,
        updatedAt: now,
      };
      db.Competencies.push(compRec);
      compIds.push(cid);
    }

    const matId = `mat_${crypto.randomUUID().slice(0, 8)}`;
    const matRec: MaterialRecord = {
      id: matId,
      documentId: doc.id,
      subjectId: doc.subjectId,
      classId: doc.classId,
      chapter: sanitizeText(ex.chapter, 140),
      subchapter: sanitizeText(ex.subchapter, 140),
      orderIndex: db.Materials.length + 1,
      title: sanitizeText(ex.subchapter || ex.chapter || doc.fileName, 180),
      learningObjectives: ex.learningObjectives,
      competencyIds: compIds,
      kidFriendlySections: ex.simpleExplanation.length > 0 ? ex.simpleExplanation : [ex.summary],
      dailyLifeExamples: ex.dailyExamples,
      formulas: ex.formulas,
      workedExamples: ex.stepByStepExamples,
      commonMistakes: ex.commonMistakes,
      summary: ex.summary,
      isApproved: true,
      createdAt: now,
      updatedAt: now,
    };
    db.Materials.push(matRec);

    const createdQs = insertCandidateQuestionsToDb(db, ex.candidateQuestions || [], {
      materialId: matId,
      competencyId: compIds[0] || '',
      subjectId: doc.subjectId,
      classId: doc.classId,
      chapter: matRec.chapter,
      subchapter: matRec.subchapter,
      indicator: compsToMake[0]?.indicator || matRec.title,
      sourceDocumentId: doc.id,
    });

    doc.status = 'approved';
    doc.updatedAt = now;
    return {
      material: matRec,
      questionsCreated: createdQs.length,
      competenciesCreated: compIds.length,
    };
  }

  // 4. Document Upload, Template Download, Extraction, Auto-Generate & Publish
  app.get('/api/documents/template', requireAuth, requireTeacher, async (req, res) => {
    try {
      const format = String(req.query.format || 'docx').toLowerCase();
      const subjectName = sanitizeText(String(req.query.subjectName || ''), 100);
      const classLevel = sanitizeText(String(req.query.classLevel || ''), 80);

      if (format === 'txt') {
        const txt = buildTxtDocumentTemplate({ subjectName, classLevel });
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="template_dokumen_mad_cbt.txt"');
        res.send(txt);
        return;
      }

      if (format === 'xlsx') {
        const buf = buildXlsxDocumentTemplate({ subjectName, classLevel });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="template_dokumen_mad_cbt.xlsx"');
        res.send(buf);
        return;
      }

      const docxBuf = await buildDocxDocumentTemplate({ subjectName, classLevel });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', 'attachment; filename="template_dokumen_mad_cbt.docx"');
      res.send(docxBuf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template dokumen.' });
    }
  });

  app.post('/api/ai/generate-illustration', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const prompt = sanitizeText(req.body?.prompt, 600);
      if (!prompt) {
        res.status(400).json({ error: 'Deskripsi ilustrasi/gambar wajib diisi.' });
        return;
      }
      const allowedStyles = new Set([
        'ilustrasi',
        'diagram',
        'grafik',
        'peta_konsep',
        'tabel_visual',
        'bangun_datar',
        'peta',
      ]);
      const style = (allowedStyles.has(String(req.body?.style)) ? String(req.body?.style) : 'diagram') as IllustrationStyle;
      const allowedAspects = new Set(['16:9', '4:3', '1:1']);
      const aspectRatio = (allowedAspects.has(String(req.body?.aspectRatio)) ? String(req.body?.aspectRatio) : '16:9') as IllustrationAspect;

      const result = await generateEducationalIllustration({
        prompt,
        subjectName: sanitizeText(req.body?.subjectName, 100),
        classLevel: sanitizeText(req.body?.classLevel, 80),
        chapter: sanitizeText(req.body?.chapter, 140),
        subchapter: sanitizeText(req.body?.subchapter, 140),
        style,
        aspectRatio,
        visualFacts: Array.isArray(req.body?.visualFacts)
          ? req.body.visualFacts.map((v: unknown) => sanitizeText(v, 140)).filter(Boolean)
          : undefined,
        questionPrompt: sanitizeText(req.body?.questionPrompt, 600) || undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat ilustrasi materi.' });
    }
  });

  app.post('/api/illustrations/upload', requireAuth, requireTeacher, uploadIllustration.single('file'), (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Berkas gambar ilustrasi wajib dipilih.' });
        return;
      }
      const resolved = path.resolve(file.path);
      if (!resolved.startsWith(ILLUSTRATION_DIR + path.sep)) {
        res.status(400).json({ error: 'Path ilustrasi tidak valid.' });
        return;
      }
      if (resolved.toLowerCase().endsWith('.svg')) {
        const raw = fs.readFileSync(resolved, 'utf8');
        const cleaned = sanitizeSvgMarkup(raw, 800, 450);
        if (!cleaned) {
          fs.unlinkSync(resolved);
          res.status(400).json({ error: 'File SVG tidak valid.' });
          return;
        }
        fs.writeFileSync(resolved, cleaned, 'utf8');
      }
      res.json({
        imageUrl: `/api/illustrations/${path.basename(resolved)}`,
        caption: sanitizeText(req.body?.caption || file.originalname, 160),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengunggah gambar ilustrasi.' });
    }
  });

  // 4. Document Upload, Extraction, Auto-Generate & Publish
  app.post('/api/documents/upload', requireAuth, requireTeacher, upload.single('file'), async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Berkas dokumen wajib diunggah.' });
        return;
      }
      const resolvedPath = path.resolve(file.path);
      if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Path file tidak valid.' });
        return;
      }
      const subjectId = sanitizeText(req.body?.subjectId, 60);
      const classId = sanitizeText(req.body?.classId, 60);
      const rawCount = Number(req.body?.questionCount ?? 10);
      const questionCount = Number.isFinite(rawCount)
        ? (rawCount <= 0 ? 0 : Math.max(5, Math.min(100, Math.round(rawCount))))
        : 10;
      const allowedPresets = new Set(['mixed', 'pg', 'hots', 'pg_bs_isian', 'cbt_mix', 'pg_kompleks', 'menjodohkan']);
      const deliveryMode: DeliveryMode | undefined =
        req.body?.deliveryMode === 'cbt' ? 'cbt' : req.body?.deliveryMode === 'non_cbt' ? 'non_cbt' : undefined;
      const questionTypes = (allowedPresets.has(String(req.body?.questionTypes))
        ? String(req.body?.questionTypes)
        : deliveryMode === 'cbt'
          ? 'cbt_mix'
          : 'mixed') as QuestionMixPreset;
      let parsedAllowedTypes: QuestionType[] | undefined;
      if (typeof req.body?.allowedTypes === 'string' && req.body.allowedTypes.trim()) {
        try {
          const maybeArr = req.body.allowedTypes.trim().startsWith('[')
            ? JSON.parse(req.body.allowedTypes)
            : req.body.allowedTypes.split(',').map((s: string) => s.trim());
          if (Array.isArray(maybeArr) && maybeArr.length > 0) {
            parsedAllowedTypes = maybeArr as QuestionType[];
          }
        } catch {
          parsedAllowedTypes = undefined;
        }
      } else if (Array.isArray(req.body?.allowedTypes)) {
        parsedAllowedTypes = req.body.allowedTypes as QuestionType[];
      }
      if (deliveryMode === 'cbt' && parsedAllowedTypes) {
        const hasDisallowed = parsedAllowedTypes.some((t) => !isQuestionTypeAllowedInMode(t, 'cbt'));
        if (hasDisallowed) {
          res.status(400).json({
            error: 'Mode CBT hanya mendukung soal PG Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
          });
          return;
        }
      }
      const allowedDiffs = new Set(['mixed', 'mudah', 'sedang', 'sulit']);
      const difficultyMix = (allowedDiffs.has(String(req.body?.difficultyMix))
        ? String(req.body?.difficultyMix)
        : 'mixed') as DifficultyPreset;
      const autoPublish = String(req.body?.autoPublish ?? 'false') === 'true' || String(req.body?.autoPublish ?? '') === '1';

      const dbSnap = readDb();
      const subjName = dbSnap.Subjects.find((s) => s.id === subjectId)?.name || 'Mata Pelajaran';
      const cls = dbSnap.Classes.find((c) => c.id === classId);
      const clsName = cls ? `${cls.educationLevel || ''} ${cls.name}`.trim() : 'Semua Jenjang';

      const extraction = await processUploadedDocument({
        filePath: resolvedPath,
        fileName: file.originalname,
        mimeType: file.mimetype,
        subjectName: subjName,
        classLevel: clsName,
        generationOptions: {
          questionCount,
          questionTypes,
          difficultyMix,
          deliveryMode,
          allowedTypes: parsedAllowedTypes,
        },
      });

      const outcome = await withDbLock(() => {
        const db = readDb();
        const now = new Date().toISOString();
        const rec: DocumentRecord = {
          id: `doc_${crypto.randomUUID().slice(0, 8)}`,
          fileName: sanitizeText(file.originalname, 180),
          fileType: file.mimetype || path.extname(file.originalname),
          fileSize: file.size,
          storagePath: path.basename(resolvedPath),
          subjectId,
          classId,
          uploadedBy: req.auth!.uid,
          rawTextPreview: extraction.rawTextPreview,
          extractedPayload: extraction.extractedPayload,
          extractionReport: extraction.extractionReport,
          status: 'pending_review',
          createdAt: now,
          updatedAt: now,
        };
        db.Documents.unshift(rec);
        logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'UPLOAD_DOCUMENT', 'Documents', rec.id, `Mengunggah dokumen ${rec.fileName}`);

        let publishedResult: { material: MaterialRecord; questionsCreated: number; competenciesCreated: number } | null = null;
        if (autoPublish) {
          publishedResult = publishDocumentToMaterialsAndQuestions(db, rec);
          logActivity(
            db,
            { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
            'PUBLISH_DOCUMENT',
            'Materials',
            publishedResult.material.id,
            `Otomatis menerbitkan materi & ${publishedResult.questionsCreated} soal dari ${rec.fileName}`,
          );
        }

        writeDb(db);
        return {
          ...rec,
          autoPublished: Boolean(publishedResult),
          materialCreated: publishedResult?.material,
          questionsCreated: publishedResult?.questionsCreated || 0,
        };
      });

      res.json(outcome);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memproses dokumen.' });
    }
  });

  app.post('/api/documents/:id/generate-questions', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const dbSnap = readDb();
      const doc = dbSnap.Documents.find((d) => d.id === req.params.id);
      if (!doc) {
        res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
        return;
      }

      const rawCount = Number(req.body?.questionCount ?? 10);
      const questionCount = Number.isFinite(rawCount) ? Math.max(5, Math.min(100, Math.round(rawCount))) : 10;
      const allowedPresets = new Set(['mixed', 'pg', 'hots', 'pg_bs_isian', 'cbt_mix', 'pg_kompleks', 'menjodohkan']);
      const deliveryMode: DeliveryMode | undefined =
        req.body?.deliveryMode === 'cbt' ? 'cbt' : req.body?.deliveryMode === 'non_cbt' ? 'non_cbt' : undefined;
      const questionTypes = (allowedPresets.has(String(req.body?.questionTypes))
        ? String(req.body?.questionTypes)
        : deliveryMode === 'cbt'
          ? 'cbt_mix'
          : 'mixed') as QuestionMixPreset;
      const requestedAllowedTypes = Array.isArray(req.body?.allowedTypes)
        ? (req.body.allowedTypes as QuestionType[])
        : undefined;
      if (deliveryMode === 'cbt' && requestedAllowedTypes) {
        const hasDisallowed = requestedAllowedTypes.some((t) => !isQuestionTypeAllowedInMode(t, 'cbt'));
        if (hasDisallowed) {
          res.status(400).json({
            error: 'Mode CBT hanya mendukung soal PG Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
          });
          return;
        }
      }
      const allowedDiffs = new Set(['mixed', 'mudah', 'sedang', 'sulit']);
      const difficultyMix = (allowedDiffs.has(String(req.body?.difficultyMix))
        ? String(req.body?.difficultyMix)
        : 'mixed') as DifficultyPreset;
      const append = Boolean(req.body?.append);
      const publishToBank = Boolean(req.body?.publishToBank);

      let sourceText = [
        doc.rawTextPreview,
        doc.extractedPayload.simpleExplanation.join('\n'),
        doc.extractedPayload.dailyExamples.join('\n'),
        doc.extractedPayload.formulas.map((f) => `${f.formula} (${f.usage})`).join('\n'),
        doc.extractedPayload.summary,
      ]
        .filter(Boolean)
        .join('\n\n');

      if (doc.storagePath) {
        const resolved = path.resolve(UPLOAD_DIR, path.basename(doc.storagePath));
        if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
          const ext = path.extname(doc.fileName).toLowerCase();
          const local = await extractTextLocally(resolved, ext);
          if (local.text.trim().length > sourceText.length) {
            sourceText = local.text;
          }
        }
      }

      const subjName = dbSnap.Subjects.find((s) => s.id === doc.subjectId)?.name || doc.extractedPayload.subjectName || 'Mata Pelajaran';
      const cls = dbSnap.Classes.find((c) => c.id === doc.classId);
      const clsLevel = cls ? `${cls.educationLevel || ''} ${cls.name}`.trim() : doc.extractedPayload.classLevel || 'Umum';

      const generated = await generateQuestionsWithGeminiOrLocal({
        sourceText,
        subjectName: subjName,
        classLevel: clsLevel,
        chapter: doc.extractedPayload.chapter,
        subchapter: doc.extractedPayload.subchapter,
        options: {
          questionCount,
          questionTypes,
          difficultyMix,
          deliveryMode,
          allowedTypes: requestedAllowedTypes,
        },
      });

      const updated = await withDbLock(() => {
        const db = readDb();
        const curDoc = db.Documents.find((d) => d.id === req.params.id);
        if (!curDoc) return null;
        const nextCandidates = append
          ? [...(curDoc.extractedPayload.candidateQuestions || []), ...generated.questions]
          : generated.questions;
        curDoc.extractedPayload = {
          ...curDoc.extractedPayload,
          candidateQuestions: nextCandidates,
        };
        curDoc.updatedAt = new Date().toISOString();

        let pushedToBank = 0;
        if (publishToBank) {
          const linkedMaterial = db.Materials.find((m) => m.documentId === curDoc.id);
          if (linkedMaterial) {
            const createdQs = insertCandidateQuestionsToDb(db, generated.questions, {
              materialId: linkedMaterial.id,
              competencyId: linkedMaterial.competencyIds[0] || '',
              subjectId: linkedMaterial.subjectId,
              classId: linkedMaterial.classId,
              chapter: linkedMaterial.chapter,
              subchapter: linkedMaterial.subchapter,
              indicator: linkedMaterial.title,
              sourceDocumentId: curDoc.id,
            });
            pushedToBank = createdQs.length;
          }
        }

        logActivity(
          db,
          { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
          'AUTO_GENERATE_QUESTIONS',
          'Documents',
          curDoc.id,
          `Auto-generate ${generated.questions.length} soal dari ${curDoc.fileName} (${generated.method})`,
        );
        writeDb(db);
        return { document: curDoc, generatedCount: generated.questions.length, pushedToBank, method: generated.method, note: generated.note };
      });

      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat soal otomatis dari dokumen.' });
    }
  });

  app.put('/api/documents/:id', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const updated = await withDbLock(() => {
      const db = readDb();
      const idx = db.Documents.findIndex((d) => d.id === req.params.id);
      if (idx < 0) return null;
      const cur = db.Documents[idx]!;
      cur.extractedPayload = req.body?.extractedPayload || cur.extractedPayload;
      cur.status = req.body?.status || cur.status;
      cur.updatedAt = new Date().toISOString();
      db.Documents[idx] = cur;
      writeDb(db);
      return cur;
    });
    if (!updated) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }
    res.json(updated);
  });

  app.post('/api/documents/:id/publish', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const published = await withDbLock(() => {
      const db = readDb();
      const doc = db.Documents.find((d) => d.id === req.params.id);
      if (!doc) return null;
      const result = publishDocumentToMaterialsAndQuestions(db, doc);
      logActivity(
        db,
        { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
        'PUBLISH_DOCUMENT',
        'Materials',
        result.material.id,
        `Mempublikasikan materi dari ${doc.fileName} (+${result.questionsCreated} soal)`,
      );
      writeDb(db);
      return { material: result.material, questionsCreated: result.questionsCreated };
    });

    if (!published) {
      res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
      return;
    }
    res.json(published);
  });

  app.delete('/api/documents/:id', requireAuth, requireTeacher, async (req, res) => {
    await withDbLock(() => {
      const db = readDb();
      const doc = db.Documents.find((d) => d.id === req.params.id);
      if (doc && doc.storagePath) {
        const resolved = path.resolve(UPLOAD_DIR, path.basename(doc.storagePath));
        if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
      }
      db.Documents = db.Documents.filter((d) => d.id !== req.params.id);
      writeDb(db);
    });
    res.json({ ok: true });
  });

  // 5. Materials, Bulk Input, Reorder & Student Learning Progress
  app.get('/api/materials/bulk-sample', requireAuth, requireTeacher, (_req, res) => {
    res.json({ sampleText: getBulkMaterialSampleText() });
  });

  app.post('/api/materials/bulk-parse', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const rawText = String(req.body?.rawText || '').trim();
      if (!rawText) {
        res.status(400).json({ error: 'Teks materi massal tidak boleh kosong.' });
        return;
      }
      const dbSnap = readDb();
      const defSubj = dbSnap.Subjects.find((s) => s.id === req.body?.defaultSubjectId)?.name || dbSnap.Subjects[0]?.name || 'Umum';
      const defClsObj = dbSnap.Classes.find((c) => c.id === req.body?.defaultClassId) || dbSnap.Classes[0];
      const defCls = defClsObj ? `${defClsObj.educationLevel || ''} ${defClsObj.name}`.trim() : 'Semua Jenjang';

      const parsed = await parseBulkMaterialsWithAiOrLocal({
        rawText,
        defaultSubjectName: defSubj,
        defaultClassLevel: defCls,
      });

      const enriched = parsed.items.map((it, idx) => {
        const matchedSubj = dbSnap.Subjects.find(
          (s) => s.name.toLowerCase().trim() === it.subjectName.toLowerCase().trim() || s.code.toLowerCase().trim() === it.subjectName.toLowerCase().trim(),
        );
        const matchedCls =
          dbSnap.Classes.find(
            (c) =>
              `${c.educationLevel || ''} ${c.name}`.toLowerCase().includes(it.classLevel.toLowerCase().trim()) ||
              it.classLevel.toLowerCase().includes(c.name.toLowerCase().trim()),
          ) || defClsObj;
        return {
          tempId: `bulk_${idx + 1}_${crypto.randomUUID().slice(0, 6)}`,
          subjectId: matchedSubj?.id || '',
          subjectName: matchedSubj?.name || it.subjectName,
          createNewSubject: !matchedSubj,
          classId: matchedCls?.id || req.body?.defaultClassId || dbSnap.Classes[0]?.id || '',
          classLevel: matchedCls?.name || it.classLevel,
          chapter: it.chapter,
          subchapter: it.subchapter,
          title: it.title,
          learningObjectives: it.learningObjectives,
          kidFriendlySections: it.kidFriendlySections,
          dailyLifeExamples: it.dailyLifeExamples,
          formulas: it.formulas,
          commonMistakes: it.commonMistakes,
          summary: it.summary,
          isApproved: true,
        };
      });

      res.json({ items: enriched, method: parsed.method });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memproses input materi massal.' });
    }
  });

  app.post('/api/materials/bulk-save', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        res.status(400).json({ error: 'Belum ada item materi untuk disimpan.' });
        return;
      }

      const saved = await withDbLock(() => {
        const db = readDb();
        const now = new Date().toISOString();
        const palette = ['#2563EB', '#0EA5E9', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];
        const createdSubjects: SubjectRecord[] = [];
        const createdMaterials: MaterialRecord[] = [];

        for (const item of rawItems) {
          const title = sanitizeText(item.title || item.subchapter, 180);
          if (!title) continue;

          let subjectId = sanitizeText(item.subjectId, 60);
          const subjectNameInput = sanitizeText(item.subjectName, 100);
          if (!subjectId || !db.Subjects.some((s) => s.id === subjectId)) {
            const existingByName = subjectNameInput
              ? db.Subjects.find((s) => s.name.toLowerCase().trim() === subjectNameInput.toLowerCase().trim())
              : undefined;
            if (existingByName) {
              subjectId = existingByName.id;
            } else if (subjectNameInput) {
              const newSubjId = `subj_${crypto.randomUUID().slice(0, 8)}`;
              const autoCode =
                subjectNameInput
                  .replace(/[^A-Za-z0-9\s]/g, '')
                  .split(/\s+/)
                  .map((w) => w[0] || '')
                  .join('')
                  .toUpperCase()
                  .slice(0, 5) || `MP${db.Subjects.length + 1}`;
              const subjRec: SubjectRecord = {
                id: newSubjId,
                code: autoCode,
                name: subjectNameInput,
                description: `Mata pelajaran ${subjectNameInput}`,
                colorHex: palette[db.Subjects.length % palette.length]!,
                createdAt: now,
                updatedAt: now,
              };
              db.Subjects.push(subjRec);
              createdSubjects.push(subjRec);
              subjectId = newSubjId;
            } else {
              subjectId = db.Subjects[0]?.id || '';
            }
          }

          const classId = sanitizeText(item.classId, 60) || db.Classes[0]?.id || '';
          const chapter = sanitizeText(item.chapter, 140) || 'Bab Umum';
          const subchapter = sanitizeText(item.subchapter, 140) || title;
          const learningObjectives = Array.isArray(item.learningObjectives)
            ? item.learningObjectives.map((s: unknown) => sanitizeText(s, 300)).filter(Boolean)
            : [];
          const kidFriendlySections = Array.isArray(item.kidFriendlySections)
            ? item.kidFriendlySections.map((s: unknown) => sanitizeText(s, 3000)).filter(Boolean)
            : [];
          const dailyLifeExamples = Array.isArray(item.dailyLifeExamples)
            ? item.dailyLifeExamples.map((s: unknown) => sanitizeText(s, 600)).filter(Boolean)
            : [];
          const formulas = Array.isArray(item.formulas)
            ? item.formulas
                .map((f: { formula?: unknown; usage?: unknown }) => ({
                  formula: sanitizeText(f?.formula, 300),
                  usage: sanitizeText(f?.usage, 400),
                }))
                .filter((f: { formula: string }) => f.formula)
            : [];
          const commonMistakes = Array.isArray(item.commonMistakes)
            ? item.commonMistakes.map((s: unknown) => sanitizeText(s, 400)).filter(Boolean)
            : [];
          const summary = sanitizeText(item.summary, 1000) || kidFriendlySections[0] || title;

          const compId = `comp_${crypto.randomUUID().slice(0, 8)}`;
          const compRec: CompetencyRecord = {
            id: compId,
            code: `KD.${db.Competencies.length + 1}`,
            subjectId,
            classId,
            chapter,
            subchapter,
            title,
            learningObjective: learningObjectives[0] || `Memahami ${title}`,
            indicator: learningObjectives[0] || `Menjelaskan ${subchapter}`,
            createdAt: now,
            updatedAt: now,
          };
          db.Competencies.push(compRec);

          const matRec: MaterialRecord = {
            id: `mat_${crypto.randomUUID().slice(0, 8)}`,
            documentId: '',
            subjectId,
            classId,
            chapter,
            subchapter,
            orderIndex: db.Materials.length + 1,
            title,
            learningObjectives,
            competencyIds: [compId],
            kidFriendlySections: kidFriendlySections.length > 0 ? kidFriendlySections : [summary],
            dailyLifeExamples,
            illustrationUrl: sanitizeText(item.illustrationUrl, 400) || undefined,
            illustrationCaption: sanitizeText(item.illustrationCaption, 200) || undefined,
            formulas,
            workedExamples: [],
            commonMistakes,
            summary,
            isApproved: item.isApproved !== false,
            createdAt: now,
            updatedAt: now,
          };
          db.Materials.push(matRec);
          createdMaterials.push(matRec);
        }

        logActivity(
          db,
          { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
          'BULK_CREATE_MATERIALS',
          'Materials',
          'BULK',
          `Menambahkan ${createdMaterials.length} materi secara massal (${createdSubjects.length} mapel baru)`,
        );
        clearCache();
        writeDb(db);
        return {
          createdCount: createdMaterials.length,
          subjectsCreatedCount: createdSubjects.length,
          materials: createdMaterials,
          subjects: createdSubjects,
        };
      });

      res.json(saved);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan materi massal.' });
    }
  });

  app.put('/api/materials/reorder', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const orderedIds: string[] = Array.isArray(req.body?.orderedIds)
      ? (req.body.orderedIds as unknown[]).map((item) => String(item))
      : [];
    const patches = Array.isArray(req.body?.items)
      ? (req.body.items as Array<{ id: string; orderIndex?: number; chapter?: string; subchapter?: string; subjectId?: string; classId?: string }>)
      : [];

    const updated = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();

      if (orderedIds.length > 0) {
        const orderMap = new Map<string, number>();
        orderedIds.forEach((id: string, idx: number) => orderMap.set(id, idx + 1));
        for (const m of db.Materials) {
          const nextIdx = orderMap.get(m.id);
          if (nextIdx !== undefined) {
            m.orderIndex = nextIdx;
            m.updatedAt = now;
          }
        }
      }

      for (const p of patches) {
        const m = db.Materials.find((item) => item.id === p.id);
        if (!m) continue;
        if (typeof p.orderIndex === 'number') m.orderIndex = p.orderIndex;
        if (p.chapter !== undefined) m.chapter = sanitizeText(p.chapter, 140) || m.chapter;
        if (p.subchapter !== undefined) m.subchapter = sanitizeText(p.subchapter, 140) || m.subchapter;
        if (p.subjectId !== undefined) m.subjectId = sanitizeText(p.subjectId, 60) || m.subjectId;
        if (p.classId !== undefined) m.classId = sanitizeText(p.classId, 60) || m.classId;
        m.updatedAt = now;
      }

      db.Materials.sort((a, b) => a.orderIndex - b.orderIndex);
      clearCache();
      writeDb(db);
      return db.Materials;
    });

    res.json({ ok: true, materials: updated });
  });

  app.post('/api/materials', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const body = req.body || {};
    const title = sanitizeText(body.title, 180);
    if (!title) {
      res.status(400).json({ error: 'Judul materi wajib diisi.' });
      return;
    }
    const mat = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      const rec: MaterialRecord = {
        id: `mat_${crypto.randomUUID().slice(0, 8)}`,
        documentId: sanitizeText(body.documentId, 60),
        subjectId: sanitizeText(body.subjectId, 60),
        classId: sanitizeText(body.classId, 60),
        chapter: sanitizeText(body.chapter, 140) || 'Bab Umum',
        subchapter: sanitizeText(body.subchapter, 140) || title,
        orderIndex: Number(body.orderIndex || db.Materials.length + 1),
        title,
        learningObjectives: Array.isArray(body.learningObjectives) ? body.learningObjectives : [],
        competencyIds: Array.isArray(body.competencyIds) ? body.competencyIds : [],
        kidFriendlySections: Array.isArray(body.kidFriendlySections) ? body.kidFriendlySections : [],
        dailyLifeExamples: Array.isArray(body.dailyLifeExamples) ? body.dailyLifeExamples : [],
        illustrationUrl: sanitizeText(body.illustrationUrl, 400) || undefined,
        illustrationCaption: sanitizeText(body.illustrationCaption, 200) || undefined,
        formulas: Array.isArray(body.formulas) ? body.formulas : [],
        workedExamples: Array.isArray(body.workedExamples) ? body.workedExamples : [],
        commonMistakes: Array.isArray(body.commonMistakes) ? body.commonMistakes : [],
        summary: sanitizeText(body.summary, 1000),
        isApproved: body.isApproved !== false,
        createdAt: now,
        updatedAt: now,
      };
      db.Materials.push(rec);
      clearCache();
      writeDb(db);
      return rec;
    });
    res.json(mat);
  });

  app.put('/api/materials/:id', requireAuth, requireTeacher, async (req, res) => {
    const updated = await withDbLock(() => {
      const db = readDb();
      const idx = db.Materials.findIndex((m) => m.id === req.params.id);
      if (idx < 0) return null;
      const prev = db.Materials[idx]!;
      const body = req.body || {};
      const next: MaterialRecord = {
        ...prev,
        ...body,
        id: req.params.id,
        title: body.title !== undefined ? sanitizeText(body.title, 180) || prev.title : prev.title,
        chapter: body.chapter !== undefined ? sanitizeText(body.chapter, 140) || prev.chapter : prev.chapter,
        subchapter: body.subchapter !== undefined ? sanitizeText(body.subchapter, 140) || prev.subchapter : prev.subchapter,
        subjectId: body.subjectId !== undefined ? sanitizeText(body.subjectId, 60) : prev.subjectId,
        classId: body.classId !== undefined ? sanitizeText(body.classId, 60) : prev.classId,
        illustrationUrl: body.illustrationUrl !== undefined ? sanitizeText(body.illustrationUrl, 400) || undefined : prev.illustrationUrl,
        illustrationCaption: body.illustrationCaption !== undefined ? sanitizeText(body.illustrationCaption, 200) || undefined : prev.illustrationCaption,
        summary: body.summary !== undefined ? sanitizeText(body.summary, 1000) : prev.summary,
        updatedAt: new Date().toISOString(),
      };
      db.Materials[idx] = next;

      // Preserve relational consistency across linked competencies and questions
      for (const comp of db.Competencies) {
        if (next.competencyIds.includes(comp.id)) {
          comp.subjectId = next.subjectId;
          comp.classId = next.classId;
          comp.chapter = next.chapter;
          comp.subchapter = next.subchapter;
          comp.updatedAt = next.updatedAt;
        }
      }
      for (const q of db.QuestionBank) {
        if (q.materialId === next.id) {
          q.subjectId = next.subjectId;
          q.classId = next.classId;
          q.chapter = next.chapter;
          q.subchapter = next.subchapter;
          q.updatedAt = next.updatedAt;
        }
      }

      clearCache();
      writeDb(db);
      return next;
    });
    if (!updated) {
      res.status(404).json({ error: 'Materi tidak ditemukan.' });
      return;
    }
    res.json(updated);
  });

  app.post('/api/materials/:id/generate-questions', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const dbSnap = readDb();
      const mat = dbSnap.Materials.find((m) => m.id === req.params.id);
      if (!mat) {
        res.status(404).json({ error: 'Materi tidak ditemukan.' });
        return;
      }

      const rawCount = Number(req.body?.questionCount ?? 10);
      const questionCount = Number.isFinite(rawCount) ? Math.max(5, Math.min(100, Math.round(rawCount))) : 10;
      const allowedPresets = new Set(['mixed', 'pg', 'hots', 'pg_bs_isian', 'cbt_mix', 'pg_kompleks', 'menjodohkan']);
      const deliveryMode: DeliveryMode | undefined =
        req.body?.deliveryMode === 'cbt' ? 'cbt' : req.body?.deliveryMode === 'non_cbt' ? 'non_cbt' : undefined;
      const questionTypes = (allowedPresets.has(String(req.body?.questionTypes))
        ? String(req.body?.questionTypes)
        : deliveryMode === 'cbt'
          ? 'cbt_mix'
          : 'mixed') as QuestionMixPreset;
      const requestedAllowedTypes = Array.isArray(req.body?.allowedTypes)
        ? (req.body.allowedTypes as QuestionType[])
        : undefined;
      if (deliveryMode === 'cbt' && requestedAllowedTypes) {
        const hasDisallowed = requestedAllowedTypes.some((t) => !isQuestionTypeAllowedInMode(t, 'cbt'));
        if (hasDisallowed) {
          res.status(400).json({
            error: 'Mode CBT hanya mendukung soal PG Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
          });
          return;
        }
      }
      const allowedDiffs = new Set(['mixed', 'mudah', 'sedang', 'sulit']);
      const difficultyMix = (allowedDiffs.has(String(req.body?.difficultyMix))
        ? String(req.body?.difficultyMix)
        : 'mixed') as DifficultyPreset;

      const linkedDoc = mat.documentId ? dbSnap.Documents.find((d) => d.id === mat.documentId) : undefined;
      let docText = linkedDoc?.rawTextPreview || '';
      if (linkedDoc?.storagePath) {
        const resolved = path.resolve(UPLOAD_DIR, path.basename(linkedDoc.storagePath));
        if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
          const local = await extractTextLocally(resolved, path.extname(linkedDoc.fileName).toLowerCase());
          if (local.text.trim().length > docText.length) docText = local.text;
        }
      }

      const sourceText = [
        mat.title,
        ...mat.learningObjectives,
        ...mat.kidFriendlySections,
        ...mat.dailyLifeExamples,
        ...mat.formulas.map((f) => `${f.formula} - ${f.usage}`),
        ...mat.workedExamples.map((w) => `${w.problem} ${w.steps.join(' ')} Jawaban: ${w.answer}`),
        mat.summary,
        docText,
      ]
        .filter(Boolean)
        .join('\n\n');

      const subjName = dbSnap.Subjects.find((s) => s.id === mat.subjectId)?.name || 'Mata Pelajaran';
      const cls = dbSnap.Classes.find((c) => c.id === mat.classId);
      const clsLevel = cls ? `${cls.educationLevel || ''} ${cls.name}`.trim() : 'Umum';

      const generated = await generateQuestionsWithGeminiOrLocal({
        sourceText,
        subjectName: subjName,
        classLevel: clsLevel,
        chapter: mat.chapter,
        subchapter: mat.subchapter,
        options: {
          questionCount,
          questionTypes,
          difficultyMix,
          deliveryMode,
          allowedTypes: requestedAllowedTypes,
        },
      });

      const saved = await withDbLock(() => {
        const db = readDb();
        const curMat = db.Materials.find((m) => m.id === req.params.id);
        if (!curMat) return null;
        const createdQs = insertCandidateQuestionsToDb(db, generated.questions, {
          materialId: curMat.id,
          competencyId: curMat.competencyIds[0] || '',
          subjectId: curMat.subjectId,
          classId: curMat.classId,
          chapter: curMat.chapter,
          subchapter: curMat.subchapter,
          indicator: curMat.title,
          sourceDocumentId: curMat.documentId || undefined,
        });
        logActivity(
          db,
          { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
          'AUTO_GENERATE_QUESTIONS',
          'QuestionBank',
          curMat.id,
          `Auto-generate ${createdQs.length} soal untuk materi ${curMat.title} (${generated.method})`,
        );
        clearCache();
        writeDb(db);
        return {
          ok: true,
          questionsCreated: createdQs.length,
          method: generated.method,
          note: generated.note,
        };
      });

      res.json(saved);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat soal otomatis dari materi.' });
    }
  });

  app.delete('/api/materials/:id', requireAuth, requireTeacher, async (req, res) => {
    await withDbLock(() => {
      const db = readDb();
      db.Materials = db.Materials.filter((m) => m.id !== req.params.id);
      clearCache();
      writeDb(db);
    });
    res.json({ ok: true });
  });

  app.post('/api/learning-progress', requireAuth, async (req: AuthedRequest, res) => {
    const studentId = req.auth!.studentId;
    if (!studentId) {
      res.status(400).json({ error: 'Khusus akun peserta didik.' });
      return;
    }
    const materialId = sanitizeText(req.body?.materialId, 60);
    const action = sanitizeText(req.body?.action, 30); // 'complete' | 'bookmark' | 'repeat' | 'open'
    const updated = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      let rec = db.LearningProgress.find((p) => p.studentId === studentId && p.materialId === materialId);
      if (!rec) {
        rec = {
          id: `lp_${crypto.randomUUID().slice(0, 8)}`,
          studentId,
          materialId,
          status: 'in_progress',
          isBookmarked: false,
          repeatCount: 0,
          lastAccessedAt: now,
          completedAt: null,
        };
        db.LearningProgress.push(rec);
      }
      rec.lastAccessedAt = now;
      if (action === 'complete') {
        rec.status = 'completed';
        rec.completedAt = now;
      } else if (action === 'bookmark') {
        rec.isBookmarked = !rec.isBookmarked;
      } else if (action === 'repeat') {
        rec.repeatCount += 1;
      }
      writeDb(db);
      return rec;
    });
    res.json(updated);
  });

  // 6. Question Bank CRUD, AI Draft & Interactive Practice Modes
  app.post('/api/questions/ai-draft', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const dbSnap = readDb();
      const mat = dbSnap.Materials.find((m) => m.id === req.body?.materialId) || dbSnap.Materials[0];
      const allowedTypes = new Set(['pg', 'pg_kompleks', 'benar_salah', 'menjodohkan', 'isian_singkat', 'uraian']);
      const questionType = (allowedTypes.has(String(req.body?.type)) ? String(req.body?.type) : 'pg') as QuestionBankRecord['type'];
      const targetMode = req.body?.targetMode === 'cbt' ? 'cbt' : req.body?.targetMode === 'non_cbt' ? 'non_cbt' : 'all';
      if (targetMode === 'cbt' && !isQuestionTypeAllowedInMode(questionType, 'cbt')) {
        res.status(400).json({
          error: 'Mode CBT hanya mengizinkan Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
        });
        return;
      }
      const allowedDiffs = new Set(['mudah', 'sedang', 'sulit']);
      const difficulty = (allowedDiffs.has(String(req.body?.difficulty)) ? String(req.body?.difficulty) : 'sedang') as QuestionBankRecord['difficulty'];
      const matchingColumnsCount = Math.max(2, Math.min(4, Number(req.body?.matchingColumnsCount || 2)));

      const subjName = dbSnap.Subjects.find((s) => s.id === mat?.subjectId)?.name || 'Mata Pelajaran';
      const cls = dbSnap.Classes.find((c) => c.id === mat?.classId);
      const clsLevel = cls ? `${cls.educationLevel || ''} ${cls.name}`.trim() : 'Umum';
      const sourceText = mat
        ? [mat.title, ...mat.learningObjectives, ...mat.kidFriendlySections, ...mat.dailyLifeExamples, mat.summary].filter(Boolean).join('\n')
        : String(req.body?.topicHint || 'Materi Pembelajaran Umum');

      const draft = await generateSingleQuestionWithAiOrLocal({
        sourceText,
        subjectName: subjName,
        classLevel: clsLevel,
        chapter: mat?.chapter || 'Umum',
        subchapter: mat?.subchapter || mat?.title || 'Umum',
        questionType,
        difficulty,
        matchingColumnsCount,
      });
      res.json(draft);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat draf soal AI.' });
    }
  });

  app.post('/api/questions', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const body = req.body || {};
    const prompt = sanitizeText(body.prompt, 2000);
    if (!prompt) {
      res.status(400).json({ error: 'Teks soal wajib diisi.' });
      return;
    }
    const validQTypes = new Set<string>(NON_CBT_ALLOWED_QUESTION_TYPES);
    const requestedType = validQTypes.has(String(body.type)) ? (String(body.type) as QuestionType) : 'pg';
    const targetMode: 'all' | DeliveryMode =
      body.targetMode === 'cbt' ? 'cbt' : body.targetMode === 'non_cbt' ? 'non_cbt' : 'all';
    if (targetMode === 'cbt' && !isQuestionTypeAllowedInMode(requestedType, 'cbt')) {
      res.status(400).json({
        error: 'Mode CBT hanya mengizinkan Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
      });
      return;
    }

    const created = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      const qId = `q_${crypto.randomUUID().slice(0, 8)}`;
      const mat = db.Materials.find((m) => m.id === sanitizeText(body.materialId, 60));
      const essayCfg =
        body.essayConfig && typeof body.essayConfig === 'object'
          ? {
              expectedRows: Math.max(2, Math.min(16, Number(body.essayConfig.expectedRows || 4))),
              maxLength: body.essayConfig.maxLength ? Math.max(50, Math.min(5000, Number(body.essayConfig.maxLength))) : undefined,
              answerFormat: (['teks', 'langkah', 'poin'].includes(String(body.essayConfig.answerFormat))
                ? String(body.essayConfig.answerFormat)
                : 'teks') as 'teks' | 'langkah' | 'poin',
              placeholder: sanitizeText(body.essayConfig.placeholder, 200) || undefined,
              rubricNotes: sanitizeText(body.essayConfig.rubricNotes, 500) || undefined,
            }
          : undefined;

      const resolvedTargetMode: 'all' | DeliveryMode =
        !isQuestionTypeAllowedInMode(requestedType, 'cbt') ? 'non_cbt' : targetMode;

      const qRec: QuestionBankRecord = {
        id: qId,
        materialId: sanitizeText(body.materialId, 60),
        competencyId: sanitizeText(body.competencyId, 60) || mat?.competencyIds[0] || '',
        subjectId: sanitizeText(body.subjectId, 60) || mat?.subjectId || '',
        classId: sanitizeText(body.classId, 60) || mat?.classId || '',
        chapter: sanitizeText(body.chapter, 140) || mat?.chapter || 'Umum',
        subchapter: sanitizeText(body.subchapter, 140) || mat?.subchapter || 'Umum',
        indicator: sanitizeText(body.indicator, 200) || mat?.title || 'Pemahaman konsep',
        type: requestedType,
        difficulty: body.difficulty || 'sedang',
        prompt,
        imageUrl: sanitizeText(body.imageUrl, 400) || undefined,
        imageCaption: sanitizeText(body.imageCaption, 200) || undefined,
        matchColumns: Array.isArray(body.matchColumns)
          ? body.matchColumns.map((c: unknown) => sanitizeText(c, 80)).filter(Boolean)
          : undefined,
        essayConfig: requestedType === 'uraian' ? essayCfg : undefined,
        correctAnswer: sanitizeText(body.correctAnswer, 1200),
        explanation: {
          correctAnswerLabel: sanitizeText(body.explanation?.correctAnswerLabel || body.correctAnswer, 300),
          reasonCorrect: sanitizeText(body.explanation?.reasonCorrect, 1000),
          steps: Array.isArray(body.explanation?.steps) ? body.explanation.steps : [],
          formulaUsed: sanitizeText(body.explanation?.formulaUsed, 200),
          easyTip: sanitizeText(body.explanation?.easyTip, 400),
          wrongOptionsReason: sanitizeText(body.explanation?.wrongOptionsReason, 600),
          similarExample: sanitizeText(body.explanation?.similarExample, 600),
        },
        targetMode: resolvedTargetMode,
        isApproved: body.isApproved !== false,
        createdAt: now,
        updatedAt: now,
      };
      db.QuestionBank.push(qRec);
      const opts = Array.isArray(body.options) ? body.options : [];
      opts.forEach((o: { label?: string; text?: string; matchTarget?: string; matchTargets?: string[]; isCorrect?: boolean }, idx: number) => {
        const targets = Array.isArray(o.matchTargets)
          ? o.matchTargets.map((t) => sanitizeText(t, 200)).filter(Boolean)
          : o.matchTarget
            ? [sanitizeText(o.matchTarget, 200)]
            : undefined;
        db.QuestionOptions.push({
          id: `opt_${qId}_${idx + 1}`,
          questionId: qId,
          label: sanitizeText(o.label, 20) || String(idx + 1),
          text: sanitizeText(o.text, 400),
          matchTarget: targets?.[0] || (o.matchTarget ? sanitizeText(o.matchTarget, 200) : undefined),
          matchTargets: targets,
          orderIndex: idx,
          isCorrect: Boolean(o.isCorrect),
        });
      });
      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'CREATE_QUESTION', 'QuestionBank', qId, `Menambah soal ${qRec.type}`);
      clearCache();
      writeDb(db);
      return qRec;
    });
    res.json(created);
  });

  app.post('/api/questions/generate-package', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const body = req.body || {};
      const dbSnap = readDb();
      const deliveryMode: DeliveryMode = body.deliveryMode === 'non_cbt' ? 'non_cbt' : 'cbt';

      if (deliveryMode === 'cbt' && Array.isArray(body.allowedTypes)) {
        const hasDisallowed = body.allowedTypes.some(
          (t: unknown) => !CBT_ALLOWED_QUESTION_TYPES.includes(String(t) as QuestionType),
        );
        if (hasDisallowed) {
          res.status(400).json({
            error:
              'Mode CBT hanya mendukung Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
          });
          return;
        }
      }

      const qtSettings = dbSnap.Settings[0]?.questionTypesByMode;
      const allowedTypes =
        deliveryMode === 'cbt'
          ? (Array.isArray(body.allowedTypes) && body.allowedTypes.length > 0
              ? sanitizeCbtQuestionTypes(body.allowedTypes)
              : sanitizeCbtQuestionTypes(qtSettings?.cbt))
          : (Array.isArray(body.allowedTypes) && body.allowedTypes.length > 0
              ? sanitizeNonCbtQuestionTypes(body.allowedTypes)
              : sanitizeNonCbtQuestionTypes(qtSettings?.non_cbt));

      const mat = body.materialId ? dbSnap.Materials.find((m) => m.id === String(body.materialId)) : undefined;
      const subjectId = sanitizeText(body.subjectId, 60) || mat?.subjectId || dbSnap.Subjects[0]?.id || '';
      const classId = sanitizeText(body.classId, 60) || mat?.classId || dbSnap.Classes[0]?.id || '';
      const chapter = sanitizeText(body.chapter, 140) || mat?.chapter || 'Umum';
      const subchapter = sanitizeText(body.subchapter, 140) || mat?.subchapter || mat?.title || 'Materi Pembelajaran';

      const comp = mat?.competencyIds[0] ? dbSnap.Competencies.find((c) => c.id === mat.competencyIds[0]) : undefined;
      const learningObjective =
        sanitizeText(body.learningObjective, 300) ||
        mat?.learningObjectives?.[0] ||
        comp?.learningObjective ||
        `Memahami konsep ${subchapter}`;
      const indicator =
        sanitizeText(body.indicator, 300) ||
        comp?.indicator ||
        mat?.title ||
        learningObjective;

      const subjName = dbSnap.Subjects.find((s) => s.id === subjectId)?.name || 'Mata Pelajaran';
      const clsObj = dbSnap.Classes.find((c) => c.id === classId);
      const classLevel = sanitizeText(body.classLevel, 80) || (clsObj ? `${clsObj.educationLevel || ''} ${clsObj.name}`.trim() : 'Umum');

      const extraNotes = sanitizeText(body.extraMaterialNotes, 12000);
      const sourceText = [
        mat ? mat.title : subchapter,
        learningObjective,
        indicator,
        ...(mat?.learningObjectives || []),
        ...(mat?.kidFriendlySections || []),
        ...(mat?.dailyLifeExamples || []),
        ...(mat?.formulas || []).map((f) => `${f.formula} - ${f.usage}`),
        ...(mat?.workedExamples || []).map((w) => `${w.problem} ${w.steps.join(' ')} Jawaban: ${w.answer}`),
        mat?.summary || '',
        extraNotes,
      ]
        .filter(Boolean)
        .join('\n\n');

      const rawCount = Number(body.questionCount ?? 6);
      const questionCount = Number.isFinite(rawCount) ? Math.max(1, Math.min(50, Math.round(rawCount))) : 6;
      const rawImgCount = Number(body.imageQuestionCount ?? Math.min(3, questionCount));
      const imageQuestionCount = Number.isFinite(rawImgCount)
        ? Math.max(0, Math.min(questionCount, Math.round(rawImgCount)))
        : 0;

      const allowedDiffs = new Set(['mixed', 'mudah', 'sedang', 'sulit']);
      const difficultyMix = (allowedDiffs.has(String(body.difficultyMix)) ? String(body.difficultyMix) : 'mixed') as
        | 'mixed'
        | DifficultyLevel;

      const allowedVisuals = new Set([
        'auto',
        'diagram',
        'grafik',
        'tabel_visual',
        'bangun_datar',
        'peta',
        'ilustrasi',
        'peta_konsep',
      ]);
      const visualPreference = (allowedVisuals.has(String(body.visualPreference))
        ? String(body.visualPreference)
        : 'auto') as VisualStyle;
      const allowedAspects = new Set(['16:9', '4:3', '1:1']);
      const aspectRatio = (allowedAspects.has(String(body.aspectRatio))
        ? String(body.aspectRatio)
        : '16:9') as IllustrationAspect;

      const result = await generateQuestionAndImagePackage({
        subjectName: subjName,
        classLevel,
        chapter,
        subchapter,
        learningObjective,
        indicator,
        sourceText,
        deliveryMode,
        allowedTypes,
        difficultyMix,
        questionCount,
        imageQuestionCount,
        visualPreference,
        aspectRatio,
      });

      res.json({
        ...result,
        context: {
          subjectId,
          classId,
          materialId: mat?.id || '',
          competencyId: comp?.id || '',
          chapter,
          subchapter,
          learningObjective,
          indicator,
          deliveryMode,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat paket soal & gambar AI.' });
    }
  });

  app.post('/api/questions/regenerate-draft', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    try {
      const body = req.body || {};
      const dbSnap = readDb();
      const deliveryMode: DeliveryMode = body.deliveryMode === 'non_cbt' ? 'non_cbt' : 'cbt';
      const validQTypes = new Set<string>(NON_CBT_ALLOWED_QUESTION_TYPES);
      const questionType = validQTypes.has(String(body.type)) ? (String(body.type) as QuestionType) : 'pg';

      if (deliveryMode === 'cbt' && !isQuestionTypeAllowedInMode(questionType, 'cbt')) {
        res.status(400).json({
          error: 'Mode CBT hanya mendukung Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan.',
        });
        return;
      }

      const mat = body.materialId ? dbSnap.Materials.find((m) => m.id === String(body.materialId)) : undefined;
      const subjectId = sanitizeText(body.subjectId, 60) || mat?.subjectId || dbSnap.Subjects[0]?.id || '';
      const classId = sanitizeText(body.classId, 60) || mat?.classId || dbSnap.Classes[0]?.id || '';
      const chapter = sanitizeText(body.chapter, 140) || mat?.chapter || 'Umum';
      const subchapter = sanitizeText(body.subchapter, 140) || mat?.subchapter || 'Materi Pembelajaran';
      const learningObjective = sanitizeText(body.learningObjective, 300) || mat?.learningObjectives?.[0] || subchapter;
      const indicator = sanitizeText(body.indicator, 300) || mat?.title || learningObjective;
      const subjName = dbSnap.Subjects.find((s) => s.id === subjectId)?.name || 'Mata Pelajaran';
      const clsObj = dbSnap.Classes.find((c) => c.id === classId);
      const classLevel = clsObj ? `${clsObj.educationLevel || ''} ${clsObj.name}`.trim() : 'Umum';

      const sourceText = [
        mat ? mat.title : subchapter,
        learningObjective,
        indicator,
        ...(mat?.kidFriendlySections || []),
        ...(mat?.dailyLifeExamples || []),
        mat?.summary || '',
        sanitizeText(body.extraMaterialNotes, 6000),
      ]
        .filter(Boolean)
        .join('\n\n');

      const allowedDiffs = new Set(['mudah', 'sedang', 'sulit']);
      const difficulty = (allowedDiffs.has(String(body.difficulty)) ? String(body.difficulty) : 'sedang') as DifficultyLevel;
      const allowedVisuals = new Set([
        'auto',
        'diagram',
        'grafik',
        'tabel_visual',
        'bangun_datar',
        'peta',
        'ilustrasi',
        'peta_konsep',
      ]);
      const visualPreference = (allowedVisuals.has(String(body.visualPreference))
        ? String(body.visualPreference)
        : 'auto') as VisualStyle;
      const allowedAspects = new Set(['16:9', '4:3', '1:1']);
      const aspectRatio = (allowedAspects.has(String(body.aspectRatio))
        ? String(body.aspectRatio)
        : '16:9') as IllustrationAspect;

      const draft = await regenerateSingleDraftWithImage({
        subjectName: subjName,
        classLevel,
        chapter,
        subchapter,
        learningObjective,
        indicator,
        sourceText,
        deliveryMode,
        questionType,
        difficulty,
        includeImage: Boolean(body.includeImage),
        visualPreference,
        aspectRatio,
      });

      res.json({ draft });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat ulang draf soal AI.' });
    }
  });

  app.post('/api/questions/bulk', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? (body.items as GeneratedQuestionDraft[]) : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Tidak ada draf soal yang dipilih untuk disimpan.' });
      return;
    }

    const deliveryMode: DeliveryMode = body.deliveryMode === 'non_cbt' ? 'non_cbt' : 'cbt';
    const validQTypes = new Set<string>(NON_CBT_ALLOWED_QUESTION_TYPES);
    for (const item of items) {
      const qType = validQTypes.has(String(item.type)) ? (String(item.type) as QuestionType) : 'pg';
      if (deliveryMode === 'cbt' && !isQuestionTypeAllowedInMode(qType, 'cbt')) {
        res.status(400).json({
          error: 'Mode CBT hanya mengizinkan Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan. Hapus atau ubah tipe Isian/Uraian sebelum menyimpan dalam Mode CBT.',
        });
        return;
      }
      if (!sanitizeText(item.prompt, 2000)) {
        res.status(400).json({ error: 'Semua soal harus memiliki teks pertanyaan yang valid.' });
        return;
      }
    }

    const saved = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      const mat = body.materialId ? db.Materials.find((m) => m.id === String(body.materialId)) : undefined;
      const subjectId = sanitizeText(body.subjectId, 60) || mat?.subjectId || db.Subjects[0]?.id || '';
      const classId = sanitizeText(body.classId, 60) || mat?.classId || db.Classes[0]?.id || '';
      const competencyId = sanitizeText(body.competencyId, 60) || mat?.competencyIds[0] || '';
      const chapter = sanitizeText(body.chapter, 140) || mat?.chapter || 'Umum';
      const subchapter = sanitizeText(body.subchapter, 140) || mat?.subchapter || 'Umum';
      const indicator = sanitizeText(body.indicator, 300) || mat?.title || 'Pemahaman konsep';

      const createdIds: string[] = [];
      for (const item of items) {
        const qId = `q_${crypto.randomUUID().slice(0, 8)}`;
        const qType = validQTypes.has(String(item.type)) ? (String(item.type) as QuestionType) : 'pg';
        const resolvedTargetMode: 'all' | DeliveryMode =
          !isQuestionTypeAllowedInMode(qType, 'cbt') ? 'non_cbt' : deliveryMode;

        const qRec: QuestionBankRecord = {
          id: qId,
          materialId: mat?.id || sanitizeText(body.materialId, 60),
          competencyId,
          subjectId,
          classId,
          chapter,
          subchapter,
          indicator,
          type: qType,
          difficulty: item.difficulty || 'sedang',
          prompt: sanitizeText(item.prompt, 2000),
          imageUrl: sanitizeText(item.imageUrl, 400) || undefined,
          imageCaption: sanitizeText(item.imageCaption, 200) || undefined,
          matchColumns: Array.isArray(item.matchColumns)
            ? item.matchColumns.map((c) => sanitizeText(c, 80)).filter(Boolean)
            : undefined,
          essayConfig: qType === 'uraian' ? item.essayConfig : undefined,
          correctAnswer: sanitizeText(item.correctAnswer, 1200),
          explanation: {
            correctAnswerLabel: sanitizeText(item.explanation?.correctAnswerLabel || item.correctAnswer, 300),
            reasonCorrect: sanitizeText(item.explanation?.reasonCorrect, 1000),
            steps: Array.isArray(item.explanation?.steps) ? item.explanation.steps.map((s) => sanitizeText(s, 300)).filter(Boolean) : [],
            formulaUsed: sanitizeText(item.explanation?.formulaUsed, 200) || undefined,
            easyTip: sanitizeText(item.explanation?.easyTip, 400),
            wrongOptionsReason: sanitizeText(item.explanation?.wrongOptionsReason, 600) || undefined,
            similarExample: sanitizeText(item.explanation?.similarExample, 600) || undefined,
          },
          targetMode: resolvedTargetMode,
          isApproved: true,
          createdAt: now,
          updatedAt: now,
        };
        db.QuestionBank.push(qRec);
        createdIds.push(qId);

        const opts = Array.isArray(item.options) ? item.options : [];
        opts.forEach((o, idx) => {
          const targets = Array.isArray(o.matchTargets)
            ? o.matchTargets.map((t) => sanitizeText(t, 200)).filter(Boolean)
            : o.matchTarget
              ? [sanitizeText(o.matchTarget, 200)]
              : undefined;
          db.QuestionOptions.push({
            id: `opt_${qId}_${idx + 1}`,
            questionId: qId,
            label: sanitizeText(o.label, 20) || String(idx + 1),
            text: sanitizeText(o.text, 400),
            matchTarget: targets?.[0] || (o.matchTarget ? sanitizeText(o.matchTarget, 200) : undefined),
            matchTargets: targets,
            orderIndex: idx,
            isCorrect: Boolean(o.isCorrect),
          });
        });
      }

      logActivity(
        db,
        { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
        'BULK_CREATE_QUESTIONS',
        'QuestionBank',
        mat?.id || subjectId || 'bank',
        `Menyimpan paket ${createdIds.length} soal (${items.filter((i) => i.imageUrl).length} bergambar) ke Bank Soal`,
      );
      clearCache();
      writeDb(db);
      return createdIds;
    });

    res.json({
      ok: true,
      createdCount: saved.length,
      createdIds: saved,
    });
  });

  app.put('/api/questions/:id', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const body = req.body || {};
    const prompt = sanitizeText(body.prompt, 2000);
    if (!prompt) {
      res.status(400).json({ error: 'Teks soal wajib diisi.' });
      return;
    }
    const validQTypes = new Set<string>(NON_CBT_ALLOWED_QUESTION_TYPES);
    const requestedType = body.type !== undefined && validQTypes.has(String(body.type))
      ? (String(body.type) as QuestionType)
      : undefined;
    const requestedTargetMode: 'all' | DeliveryMode | undefined =
      body.targetMode === 'cbt' ? 'cbt' : body.targetMode === 'non_cbt' ? 'non_cbt' : body.targetMode === 'all' ? 'all' : undefined;

    if (requestedTargetMode === 'cbt' && requestedType && !isQuestionTypeAllowedInMode(requestedType, 'cbt')) {
      res.status(400).json({
        error: 'Mode CBT hanya mengizinkan Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
      });
      return;
    }

    const updated = await withDbLock(() => {
      const db = readDb();
      const idx = db.QuestionBank.findIndex((q) => q.id === req.params.id);
      if (idx < 0) return null;
      const prev = db.QuestionBank[idx]!;
      const nextType = requestedType || prev.type;
      if (requestedTargetMode === 'cbt' && !isQuestionTypeAllowedInMode(nextType, 'cbt')) {
        return { error: 'Mode CBT hanya mengizinkan Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan.' };
      }
      const now = new Date().toISOString();
      const mat = db.Materials.find((m) => m.id === sanitizeText(body.materialId, 60));

      const essayCfg =
        body.essayConfig && typeof body.essayConfig === 'object'
          ? {
              expectedRows: Math.max(2, Math.min(16, Number(body.essayConfig.expectedRows || 4))),
              maxLength: body.essayConfig.maxLength ? Math.max(50, Math.min(5000, Number(body.essayConfig.maxLength))) : undefined,
              answerFormat: (['teks', 'langkah', 'poin'].includes(String(body.essayConfig.answerFormat))
                ? String(body.essayConfig.answerFormat)
                : 'teks') as 'teks' | 'langkah' | 'poin',
              placeholder: sanitizeText(body.essayConfig.placeholder, 200) || undefined,
              rubricNotes: sanitizeText(body.essayConfig.rubricNotes, 500) || undefined,
            }
          : prev.essayConfig;

      const resolvedTargetMode: 'all' | DeliveryMode =
        !isQuestionTypeAllowedInMode(nextType, 'cbt')
          ? 'non_cbt'
          : (requestedTargetMode ?? prev.targetMode ?? 'all');

      const nextQ: QuestionBankRecord = {
        ...prev,
        materialId: body.materialId !== undefined ? sanitizeText(body.materialId, 60) : prev.materialId,
        competencyId: body.competencyId !== undefined ? sanitizeText(body.competencyId, 60) : (mat?.competencyIds[0] || prev.competencyId),
        subjectId: body.subjectId !== undefined ? sanitizeText(body.subjectId, 60) : (mat?.subjectId || prev.subjectId),
        classId: body.classId !== undefined ? sanitizeText(body.classId, 60) : (mat?.classId || prev.classId),
        chapter: body.chapter !== undefined ? sanitizeText(body.chapter, 140) : (mat?.chapter || prev.chapter),
        subchapter: body.subchapter !== undefined ? sanitizeText(body.subchapter, 140) : (mat?.subchapter || prev.subchapter),
        indicator: body.indicator !== undefined ? sanitizeText(body.indicator, 200) : (mat?.title || prev.indicator),
        type: nextType,
        difficulty: body.difficulty || prev.difficulty,
        prompt,
        imageUrl: body.imageUrl !== undefined ? sanitizeText(body.imageUrl, 400) || undefined : prev.imageUrl,
        imageCaption: body.imageCaption !== undefined ? sanitizeText(body.imageCaption, 200) || undefined : prev.imageCaption,
        matchColumns: Array.isArray(body.matchColumns)
          ? body.matchColumns.map((c: unknown) => sanitizeText(c, 80)).filter(Boolean)
          : prev.matchColumns,
        essayConfig: nextType === 'uraian' ? essayCfg : undefined,
        correctAnswer: sanitizeText(body.correctAnswer, 1200),
        explanation: {
          correctAnswerLabel: sanitizeText(body.explanation?.correctAnswerLabel || body.correctAnswer, 300),
          reasonCorrect: sanitizeText(body.explanation?.reasonCorrect, 1000),
          steps: Array.isArray(body.explanation?.steps) ? body.explanation.steps : prev.explanation.steps,
          formulaUsed: sanitizeText(body.explanation?.formulaUsed, 200) || prev.explanation.formulaUsed,
          easyTip: sanitizeText(body.explanation?.easyTip, 400),
          wrongOptionsReason: sanitizeText(body.explanation?.wrongOptionsReason, 600) || prev.explanation.wrongOptionsReason,
          similarExample: sanitizeText(body.explanation?.similarExample, 600) || prev.explanation.similarExample,
        },
        targetMode: resolvedTargetMode,
        isApproved: body.isApproved !== undefined ? Boolean(body.isApproved) : prev.isApproved,
        updatedAt: now,
      };
      db.QuestionBank[idx] = nextQ;

      if (Array.isArray(body.options)) {
        db.QuestionOptions = db.QuestionOptions.filter((o) => o.questionId !== prev.id);
        body.options.forEach((o: { label?: string; text?: string; matchTarget?: string; matchTargets?: string[]; isCorrect?: boolean }, oIdx: number) => {
          const targets = Array.isArray(o.matchTargets)
            ? o.matchTargets.map((t) => sanitizeText(t, 200)).filter(Boolean)
            : o.matchTarget
              ? [sanitizeText(o.matchTarget, 200)]
              : undefined;
          db.QuestionOptions.push({
            id: `opt_${prev.id}_${oIdx + 1}`,
            questionId: prev.id,
            label: sanitizeText(o.label, 20) || String(oIdx + 1),
            text: sanitizeText(o.text, 400),
            matchTarget: targets?.[0] || (o.matchTarget ? sanitizeText(o.matchTarget, 200) : undefined),
            matchTargets: targets,
            orderIndex: oIdx,
            isCorrect: Boolean(o.isCorrect),
          });
        });
      }

      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'UPDATE_QUESTION', 'QuestionBank', prev.id, `Memperbarui soal ${nextQ.type}`);
      clearCache();
      writeDb(db);
      return nextQ;
    });

    if (!updated) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }
    if ('error' in updated) {
      res.status(400).json({ error: updated.error });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/questions/:id', requireAuth, requireTeacher, async (req, res) => {
    await withDbLock(() => {
      const db = readDb();
      db.QuestionBank = db.QuestionBank.filter((q) => q.id !== req.params.id);
      db.QuestionOptions = db.QuestionOptions.filter((o) => o.questionId !== req.params.id);
      clearCache();
      writeDb(db);
    });
    res.json({ ok: true });
  });

  app.post('/api/practice/start', requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const mode = req.body?.mode || 'belajar';
    const deliveryMode: DeliveryMode = req.body?.deliveryMode === 'cbt' ? 'cbt' : 'non_cbt';
    const classId = sanitizeText(req.body?.classId, 60);
    const subjectId = sanitizeText(req.body?.subjectId, 60);
    const materialId = sanitizeText(req.body?.materialId, 60);
    const chapter = sanitizeText(req.body?.chapter, 140);
    const difficulty = sanitizeText(req.body?.difficulty, 20);
    const shuffleQuestions = Boolean(req.body?.shuffleQuestions);
    const shuffleOptions = Boolean(req.body?.shuffleOptions);
    const count = Math.min(40, Math.max(1, Number(req.body?.count || 10)));

    const requestedTypesRaw: unknown[] | undefined = Array.isArray(req.body?.allowedTypes)
      ? req.body.allowedTypes
      : undefined;

    if (deliveryMode === 'cbt' && requestedTypesRaw) {
      const invalidCbt = requestedTypesRaw.some((t) => !CBT_ALLOWED_QUESTION_TYPES.includes(String(t) as QuestionType));
      if (invalidCbt) {
        res.status(400).json({
          error: 'Mode CBT hanya mengizinkan Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
        });
        return;
      }
    }

    const qtSettings = db.Settings[0]?.questionTypesByMode;
    const allowedSet = new Set<QuestionType>(
      deliveryMode === 'cbt'
        ? (requestedTypesRaw && requestedTypesRaw.length > 0
            ? sanitizeCbtQuestionTypes(requestedTypesRaw)
            : sanitizeCbtQuestionTypes(qtSettings?.cbt))
        : (requestedTypesRaw && requestedTypesRaw.length > 0
            ? sanitizeNonCbtQuestionTypes(requestedTypesRaw)
            : sanitizeNonCbtQuestionTypes(qtSettings?.non_cbt)),
    );

    let pool = db.QuestionBank.filter((q) => {
      if (!q.isApproved) return false;
      if (deliveryMode === 'cbt' && !isQuestionTypeAllowedInMode(q.type, 'cbt')) return false;
      if (!allowedSet.has(q.type)) return false;
      return true;
    });
    if (classId) pool = pool.filter((q) => q.classId === classId);
    if (subjectId) pool = pool.filter((q) => q.subjectId === subjectId);
    if (materialId) pool = pool.filter((q) => q.materialId === materialId);
    if (chapter) pool = pool.filter((q) => q.chapter === chapter);
    if (difficulty) pool = pool.filter((q) => q.difficulty === difficulty);

    if (mode === 'remedial' && req.auth!.studentId) {
      const weakComps = new Set(
        db.Analytics.filter(
          (a) =>
            a.studentId === req.auth!.studentId &&
            (a.masteryCategory === 'Perlu Bimbingan' || a.masteryCategory === 'Cukup'),
        ).map((a) => a.competencyId),
      );
      if (weakComps.size > 0) {
        const remedialPool = pool.filter((q) => weakComps.has(q.competencyId));
        if (remedialPool.length > 0) pool = remedialPool;
      }
    }

    if (shuffleQuestions) {
      pool = [...pool].sort(() => Math.random() - 0.5);
    }
    const picked = pool.slice(0, count).map((q) => toSafeQuestion(q, db.QuestionOptions, shuffleOptions));
    res.json({
      practiceSessionId: `prac_${crypto.randomUUID().slice(0, 8)}`,
      mode,
      deliveryMode,
      allowedTypes: Array.from(allowedSet),
      questions: picked,
    });
  });

  app.post('/api/practice/check-item', requireAuth, async (req: AuthedRequest, res) => {
    const { practiceSessionId, questionId, studentAnswer, timeSpentSeconds } = req.body || {};
    const dbSnap = readDb();
    const q = dbSnap.QuestionBank.find((item) => item.id === questionId);
    if (!q) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }
    const evalRes = evaluateAnswer(q, dbSnap.QuestionOptions.filter((o) => o.questionId === q.id), String(studentAnswer || ''));

    if (req.auth!.studentId) {
      await withDbLock(() => {
        const db = readDb();
        const ansRec: AnswerRecord = {
          id: `ans_${crypto.randomUUID().slice(0, 8)}`,
          sessionId: sanitizeText(practiceSessionId, 60) || `prac_${Date.now()}`,
          mode: 'practice',
          studentId: req.auth!.studentId!,
          questionId: q.id,
          competencyId: q.competencyId,
          materialId: q.materialId,
          studentAnswer: sanitizeText(studentAnswer, 3000),
          isCorrect: evalRes.isCorrect,
          scoreAwarded: evalRes.scoreAwarded,
          maxScore: evalRes.maxScore,
          needsManualReview: evalRes.needsManualReview,
          timeSpentSeconds: Number(timeSpentSeconds || 0),
          answeredAt: new Date().toISOString(),
        };
        db.Answers.push(ansRec);
        recalculateAnalyticsForStudent(db, req.auth!.studentId!);
        writeDb(db);
      });
    }

    res.json({
      questionId: q.id,
      isCorrect: evalRes.isCorrect,
      needsManualReview: evalRes.needsManualReview,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
    });
  });

  app.post('/api/practice/finish', requireAuth, async (req: AuthedRequest, res) => {
    const { practiceSessionId, answers } = req.body || {};
    const answerList = Array.isArray(answers) ? answers : [];
    const results = await withDbLock(() => {
      const db = readDb();
      const details: Array<{
        questionId: string;
        studentAnswer: string;
        isCorrect: boolean | null;
        needsManualReview: boolean;
        correctAnswer: string;
        explanation: QuestionBankRecord['explanation'];
      }> = [];
      let totalEarned = 0;
      let totalMax = 0;

      for (const item of answerList) {
        const q = db.QuestionBank.find((qb) => qb.id === item.questionId);
        if (!q) continue;
        const evalRes = evaluateAnswer(q, db.QuestionOptions.filter((o) => o.questionId === q.id), String(item.studentAnswer || ''));
        if (!evalRes.needsManualReview) {
          totalEarned += evalRes.scoreAwarded;
          totalMax += evalRes.maxScore;
        }
        if (req.auth!.studentId) {
          db.Answers.push({
            id: `ans_${crypto.randomUUID().slice(0, 8)}`,
            sessionId: sanitizeText(practiceSessionId, 60) || `prac_${Date.now()}`,
            mode: 'practice',
            studentId: req.auth!.studentId,
            questionId: q.id,
            competencyId: q.competencyId,
            materialId: q.materialId,
            studentAnswer: sanitizeText(item.studentAnswer, 3000),
            isCorrect: evalRes.isCorrect,
            scoreAwarded: evalRes.scoreAwarded,
            maxScore: evalRes.maxScore,
            needsManualReview: evalRes.needsManualReview,
            timeSpentSeconds: Number(item.timeSpentSeconds || 0),
            answeredAt: new Date().toISOString(),
          });
        }
        details.push({
          questionId: q.id,
          studentAnswer: String(item.studentAnswer || ''),
          isCorrect: evalRes.isCorrect,
          needsManualReview: evalRes.needsManualReview,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
        });
      }

      if (req.auth!.studentId) {
        recalculateAnalyticsForStudent(db, req.auth!.studentId);
        writeDb(db);
      }

      const scorePercent = totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : 0;
      return { scorePercent, correctCount: details.filter((d) => d.isCorrect === true).length, totalCount: details.length, details };
    });

    res.json(results);
  });

  // 7. CBT Exam CRUD & Execution (Server-Verified Timer, Autosave, Anti-Double Submit, Key Protection)
  app.post('/api/exams', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const body = req.body || {};
    const title = sanitizeText(body.title, 180);
    if (!title) {
      res.status(400).json({ error: 'Nama ujian wajib diisi.' });
      return;
    }

    const examMode: DeliveryMode = body.examMode === 'non_cbt' ? 'non_cbt' : 'cbt';
    if (examMode === 'cbt' && Array.isArray(body.allowedQuestionTypes)) {
      const hasDisallowed = body.allowedQuestionTypes.some(
        (t: unknown) => !CBT_ALLOWED_QUESTION_TYPES.includes(String(t) as QuestionType),
      );
      if (hasDisallowed) {
        res.status(400).json({
          error: 'Mode CBT hanya mendukung soal Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan. Soal Isian dan Uraian hanya tersedia di luar Mode CBT.',
        });
        return;
      }
    }

    const outcome = await withDbLock(() => {
      const db = readDb();
      const now = new Date().toISOString();
      const examId = `exam_${crypto.randomUUID().slice(0, 8)}`;
      const qtSettings = db.Settings[0]?.questionTypesByMode;

      const allowedQuestionTypes: QuestionType[] =
        examMode === 'cbt'
          ? (Array.isArray(body.allowedQuestionTypes) && body.allowedQuestionTypes.length > 0
              ? sanitizeCbtQuestionTypes(body.allowedQuestionTypes)
              : sanitizeCbtQuestionTypes(qtSettings?.cbt))
          : (Array.isArray(body.allowedQuestionTypes) && body.allowedQuestionTypes.length > 0
              ? sanitizeNonCbtQuestionTypes(body.allowedQuestionTypes)
              : sanitizeNonCbtQuestionTypes(qtSettings?.non_cbt));
      const allowedSet = new Set<QuestionType>(allowedQuestionTypes);

      const explicitIds: string[] = Array.isArray(body.questionIds) ? body.questionIds.map(String) : [];
      if (examMode === 'cbt' && explicitIds.length > 0) {
        const invalidExplicit = explicitIds
          .map((qid) => db.QuestionBank.find((q) => q.id === qid))
          .some((q) => q && (!isQuestionTypeAllowedInMode(q.type, 'cbt') || !allowedSet.has(q.type)));
        if (invalidExplicit) {
          return {
            error: 'Ujian Mode CBT tidak dapat menyertakan soal Isian, Uraian, atau jenis soal di luar Mode CBT.',
          } as const;
        }
      }

      // Select questions from QuestionBank matching filters, mode restrictions, or explicit questionIds
      let pool = db.QuestionBank.filter((q) => {
        if (!q.isApproved) return false;
        if (examMode === 'cbt' && !isQuestionTypeAllowedInMode(q.type, 'cbt')) return false;
        if (!allowedSet.has(q.type)) return false;
        return true;
      });
      if (body.subjectId) pool = pool.filter((q) => q.subjectId === body.subjectId);
      if (body.chapterFilter) pool = pool.filter((q) => q.chapter === body.chapterFilter);
      if (body.competencyFilter) pool = pool.filter((q) => q.competencyId === body.competencyFilter);

      const selectedQs =
        explicitIds.length > 0
          ? pool.filter((q) => explicitIds.includes(q.id))
          : pool.slice(0, Math.max(1, Number(body.questionCount || 10)));

      if (selectedQs.length === 0) {
        return {
          error:
            examMode === 'cbt'
              ? 'Tidak ada soal Mode CBT (PG Biasa / PG Kompleks / Menjodohkan) yang sesuai filter mata pelajaran/bab. Tambahkan soal CBT terlebih dahulu.'
              : 'Tidak ada soal yang sesuai filter mata pelajaran/bab/jenis soal untuk ujian ini.',
        } as const;
      }

      const rawTargets = Array.isArray(body.targetClassIds)
        ? body.targetClassIds.map((id: unknown) => sanitizeText(id, 60)).filter(Boolean)
        : [];
      const resolvedClassId = rawTargets.length === 1 ? rawTargets[0]! : rawTargets.length > 1 ? '' : sanitizeText(body.classId, 60);

      const examRec: ExamRecord = {
        id: examId,
        title,
        subjectId: sanitizeText(body.subjectId, 60),
        classId: resolvedClassId,
        targetClassIds: rawTargets.length > 0 ? rawTargets : undefined,
        chapterFilter: sanitizeText(body.chapterFilter, 140),
        competencyFilter: sanitizeText(body.competencyFilter, 60),
        examMode,
        allowedQuestionTypes,
        questionCount: selectedQs.length,
        scheduledStart: body.scheduledStart || now,
        scheduledEnd: body.scheduledEnd || new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
        durationMinutes: Math.max(0, Number(body.durationMinutes ?? 45)),
        passingGrade: Math.min(100, Math.max(0, Number(body.passingGrade ?? 75))),
        maxAttempts: Math.max(1, Number(body.maxAttempts ?? 1)),
        shuffleQuestions: Boolean(body.shuffleQuestions),
        shuffleOptions: Boolean(body.shuffleOptions),
        showResultToStudent: body.showResultToStudent !== false,
        isActive: body.isActive !== false,
        accessCode: sanitizeText(body.accessCode, 20).toUpperCase(),
        createdBy: req.auth!.uid,
        createdAt: now,
        updatedAt: now,
      };
      db.Exams.push(examRec);

      const formula = db.Settings[0]?.scoringFormula || 'standard_100';
      selectedQs.forEach((q, idx) => {
        const eq: ExamQuestionRecord = {
          id: `eq_${examId}_${idx + 1}`,
          examId,
          questionId: q.id,
          orderIndex: idx,
          weight: computeDifficultyWeight(q, formula),
        };
        db.ExamQuestions.push(eq);
      });

      logActivity(
        db,
        { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role },
        'CREATE_EXAM',
        'Exams',
        examId,
        `Membuat ujian ${examMode === 'cbt' ? 'Mode CBT' : 'Mode Non-CBT'} ${title} (${selectedQs.length} soal)`,
      );
      clearCache();
      writeDb(db);
      return examRec;
    });

    if ('error' in outcome) {
      res.status(400).json({ error: outcome.error });
      return;
    }
    res.json(outcome);
  });

  app.put('/api/exams/:id', requireAuth, requireTeacher, async (req, res) => {
    const body = req.body || {};
    const outcome = await withDbLock(() => {
      const db = readDb();
      const idx = db.Exams.findIndex((e) => e.id === req.params.id);
      if (idx < 0) return null;
      const prev = db.Exams[idx]!;
      const nextMode: DeliveryMode =
        body.examMode !== undefined
          ? (body.examMode === 'non_cbt' ? 'non_cbt' : 'cbt')
          : (prev.examMode === 'non_cbt' ? 'non_cbt' : 'cbt');

      if (nextMode === 'cbt' && Array.isArray(body.allowedQuestionTypes)) {
        const hasDisallowed = body.allowedQuestionTypes.some(
          (t: unknown) => !CBT_ALLOWED_QUESTION_TYPES.includes(String(t) as QuestionType),
        );
        if (hasDisallowed) {
          return {
            error: 'Mode CBT hanya mendukung soal Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan.',
          } as const;
        }
      }

      const nextAllowed =
        nextMode === 'cbt'
          ? sanitizeCbtQuestionTypes(body.allowedQuestionTypes ?? prev.allowedQuestionTypes)
          : sanitizeNonCbtQuestionTypes(body.allowedQuestionTypes ?? prev.allowedQuestionTypes);

      const allowedSet = new Set<QuestionType>(nextAllowed);
      if (nextMode === 'cbt') {
        db.ExamQuestions = db.ExamQuestions.filter((eq) => {
          if (eq.examId !== prev.id) return true;
          const q = db.QuestionBank.find((item) => item.id === eq.questionId);
          return q ? isQuestionTypeAllowedInMode(q.type, 'cbt') && allowedSet.has(q.type) : false;
        });
      }

      const remainingLinks = db.ExamQuestions.filter((eq) => eq.examId === prev.id);
      if (remainingLinks.length === 0) {
        return {
          error: 'Ujian tidak memiliki butir soal yang kompatibel untuk mode yang dipilih.',
        } as const;
      }

      const nextTargets =
        body.targetClassIds !== undefined
          ? (Array.isArray(body.targetClassIds)
              ? body.targetClassIds.map((c: unknown) => sanitizeText(c, 60)).filter(Boolean)
              : [])
          : prev.targetClassIds;
      const nextClassId =
        body.targetClassIds !== undefined
          ? (nextTargets && nextTargets.length === 1 ? nextTargets[0]! : '')
          : body.classId !== undefined
            ? sanitizeText(body.classId, 60)
            : prev.classId;

      db.Exams[idx] = {
        ...prev,
        id: req.params.id,
        title: body.title !== undefined ? sanitizeText(body.title, 180) || prev.title : prev.title,
        subjectId: body.subjectId !== undefined ? sanitizeText(body.subjectId, 60) : prev.subjectId,
        classId: nextClassId,
        targetClassIds: nextTargets && nextTargets.length > 0 ? nextTargets : undefined,
        durationMinutes:
          body.durationMinutes !== undefined ? Math.max(0, Number(body.durationMinutes)) : prev.durationMinutes,
        passingGrade:
          body.passingGrade !== undefined ? Math.min(100, Math.max(0, Number(body.passingGrade))) : prev.passingGrade,
        maxAttempts:
          body.maxAttempts !== undefined ? Math.max(1, Number(body.maxAttempts)) : prev.maxAttempts,
        shuffleQuestions:
          body.shuffleQuestions !== undefined ? Boolean(body.shuffleQuestions) : prev.shuffleQuestions,
        shuffleOptions:
          body.shuffleOptions !== undefined ? Boolean(body.shuffleOptions) : prev.shuffleOptions,
        showResultToStudent:
          body.showResultToStudent !== undefined ? Boolean(body.showResultToStudent) : prev.showResultToStudent,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : prev.isActive,
        accessCode:
          body.accessCode !== undefined ? sanitizeText(body.accessCode, 20).toUpperCase() : prev.accessCode,
        examMode: nextMode,
        allowedQuestionTypes: nextAllowed,
        questionCount: remainingLinks.length,
        updatedAt: new Date().toISOString(),
      };
      clearCache();
      writeDb(db);
      return db.Exams[idx]!;
    });
    if (!outcome) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if ('error' in outcome) {
      res.status(400).json({ error: outcome.error });
      return;
    }
    res.json(outcome);
  });

  app.delete('/api/exams/:id', requireAuth, requireTeacher, async (req, res) => {
    await withDbLock(() => {
      const db = readDb();
      db.Exams = db.Exams.filter((e) => e.id !== req.params.id);
      db.ExamQuestions = db.ExamQuestions.filter((eq) => eq.examId !== req.params.id);
      clearCache();
      writeDb(db);
    });
    res.json({ ok: true });
  });

  app.post('/api/exams/:id/start', requireAuth, async (req: AuthedRequest, res) => {
    const studentId = req.auth!.studentId;
    if (!studentId) {
      res.status(403).json({ error: 'Hanya peserta didik yang dapat mengerjakan ujian.' });
      return;
    }

    try {
      const data = await withDbLock(() => {
        const db = readDb();
        const exam = db.Exams.find((e) => e.id === req.params.id);
        if (!exam || !exam.isActive) throw new Error('Ujian tidak tersedia atau belum diaktifkan guru.');

        const examMode: DeliveryMode = exam.examMode === 'non_cbt' ? 'non_cbt' : 'cbt';
        const allowedExamTypes = new Set<QuestionType>(
          examMode === 'cbt'
            ? sanitizeCbtQuestionTypes(exam.allowedQuestionTypes)
            : sanitizeNonCbtQuestionTypes(exam.allowedQuestionTypes),
        );

        const student = db.Students.find((s) => s.id === studentId);
        if (student && !examAppliesToClass(exam, student.classId)) {
          throw new Error('Ujian ini bukan untuk kelas Anda.');
        }

        const existingSessions = db.ExamSessions.filter((s) => s.examId === exam.id && s.studentId === studentId);
        let session = existingSessions.find((s) => s.status === 'in_progress');

        if (!session) {
          if (exam.accessCode && String(req.body?.accessCode || '').trim().toUpperCase() !== exam.accessCode) {
            throw new Error('Kode akses ujian tidak sesuai.');
          }
          if (existingSessions.length >= exam.maxAttempts) {
            throw new Error(`Batas percobaan ujian (${exam.maxAttempts}x) telah terpenuhi.`);
          }
          const linkedQs = db.ExamQuestions.filter((eq) => {
            if (eq.examId !== exam.id) return false;
            const q = db.QuestionBank.find((item) => item.id === eq.questionId);
            if (!q) return false;
            if (examMode === 'cbt' && !isQuestionTypeAllowedInMode(q.type, 'cbt')) return false;
            return allowedExamTypes.has(q.type);
          }).sort((a, b) => a.orderIndex - b.orderIndex);
          let qOrder = linkedQs.map((eq) => eq.questionId);
          if (qOrder.length === 0) {
            throw new Error('Soal ujian tidak tersedia untuk mode ujian ini. Hubungi guru.');
          }
          if (exam.shuffleQuestions) {
            qOrder = [...qOrder].sort(() => Math.random() - 0.5);
          }
          const now = new Date();
          const deadline =
            exam.durationMinutes > 0 ? new Date(now.getTime() + exam.durationMinutes * 60 * 1000).toISOString() : null;

          session = {
            id: `sess_${crypto.randomUUID().slice(0, 8)}`,
            examId: exam.id,
            studentId,
            attemptNumber: existingSessions.length + 1,
            status: 'in_progress',
            startedAt: now.toISOString(),
            serverDeadlineAt: deadline,
            submittedAt: null,
            lastHeartbeatAt: now.toISOString(),
            questionOrder: qOrder,
            flaggedQuestionIds: [],
            answeredCount: 0,
            submissionToken: crypto.randomUUID(),
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          };
          db.ExamSessions.push(session);
          logActivity(db, { userId: req.auth!.uid, actorName: student?.fullName || studentId, role: 'student' }, 'START_EXAM', 'ExamSessions', session.id, `Memulai ujian ${exam.title}`);
          writeDb(db);
        }

        // Check if server deadline already passed before returning
        if (session.serverDeadlineAt && Date.now() > new Date(session.serverDeadlineAt).getTime()) {
          session.status = 'timed_out';
          session.submittedAt = new Date().toISOString();
          finalizeExamResult(db, session);
          recalculateAnalyticsForStudent(db, studentId);
          writeDb(db);
          throw new Error('Waktu ujian Anda telah habis dan jawaban telah dikumpulkan otomatis.');
        }

        const safeQuestions = session.questionOrder
          .map((qid) => db.QuestionBank.find((q) => q.id === qid))
          .filter((q): q is QuestionBankRecord => {
            if (!q) return false;
            if (examMode === 'cbt' && !isQuestionTypeAllowedInMode(q.type, 'cbt')) return false;
            return allowedExamTypes.has(q.type);
          })
          .map((q) => toSafeQuestion(q, db.QuestionOptions, exam.shuffleOptions));

        const savedAnswers: Record<string, string> = {};
        for (const ans of db.Answers.filter((a) => a.sessionId === session!.id && a.mode === 'exam')) {
          savedAnswers[ans.questionId] = ans.studentAnswer;
        }

        return {
          exam: {
            id: exam.id,
            title: exam.title,
            examMode,
            allowedQuestionTypes: Array.from(allowedExamTypes),
            durationMinutes: exam.durationMinutes,
            passingGrade: exam.passingGrade,
            showResultToStudent: exam.showResultToStudent,
          },
          session: {
            id: session.id,
            startedAt: session.startedAt,
            serverDeadlineAt: session.serverDeadlineAt,
            flaggedQuestionIds: session.flaggedQuestionIds,
            submissionToken: session.submissionToken,
          },
          serverNow: new Date().toISOString(),
          questions: safeQuestions,
          savedAnswers,
        };
      });

      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memulai ujian.' });
    }
  });

  app.post('/api/exam-sessions/:sessionId/autosave', requireAuth, async (req: AuthedRequest, res) => {
    const studentId = req.auth!.studentId;
    if (!studentId) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    try {
      const outcome = await withDbLock(() => {
        const db = readDb();
        const session = db.ExamSessions.find((s) => s.id === req.params.sessionId);
        if (!session || session.studentId !== studentId) {
          throw new Error('Sesi ujian tidak sah.');
        }
        if (session.status !== 'in_progress') {
          throw new Error('Sesi ujian sudah ditutup.');
        }
        if (session.serverDeadlineAt && Date.now() > new Date(session.serverDeadlineAt).getTime() + 10000) {
          session.status = 'timed_out';
          session.submittedAt = new Date().toISOString();
          finalizeExamResult(db, session);
          recalculateAnalyticsForStudent(db, studentId);
          writeDb(db);
          return { timedOut: true as const };
        }

        const now = new Date().toISOString();
        session.lastHeartbeatAt = now;
        if (Array.isArray(req.body?.flaggedQuestionIds)) {
          session.flaggedQuestionIds = req.body.flaggedQuestionIds.map(String);
        }

        const updates: Array<{ questionId: string; studentAnswer: string; timeSpentSeconds?: number }> = Array.isArray(req.body?.answers)
          ? req.body.answers
          : req.body?.questionId
            ? [{ questionId: req.body.questionId, studentAnswer: String(req.body.studentAnswer ?? ''), timeSpentSeconds: req.body.timeSpentSeconds }]
            : [];

        for (const item of updates) {
          const q = db.QuestionBank.find((qb) => qb.id === item.questionId);
          if (!q) continue;
          const eq = db.ExamQuestions.find((x) => x.examId === session.examId && x.questionId === q.id);
          const formula = db.Settings[0]?.scoringFormula || 'standard_100';
          const weight = eq?.weight ?? computeDifficultyWeight(q, formula);
          const evalRes = evaluateAnswer(q, db.QuestionOptions.filter((o) => o.questionId === q.id), String(item.studentAnswer || ''), weight);

          const existingIdx = db.Answers.findIndex((a) => a.sessionId === session.id && a.questionId === q.id && a.mode === 'exam');
          const rec: AnswerRecord = {
            id: existingIdx >= 0 ? db.Answers[existingIdx]!.id : `ans_${crypto.randomUUID().slice(0, 8)}`,
            sessionId: session.id,
            mode: 'exam',
            examId: session.examId,
            studentId,
            questionId: q.id,
            competencyId: q.competencyId,
            materialId: q.materialId,
            studentAnswer: sanitizeText(item.studentAnswer, 3000),
            isCorrect: evalRes.isCorrect,
            scoreAwarded: evalRes.scoreAwarded,
            maxScore: evalRes.maxScore,
            needsManualReview: evalRes.needsManualReview,
            timeSpentSeconds: Number(item.timeSpentSeconds || 0),
            answeredAt: now,
          };
          if (existingIdx >= 0) db.Answers[existingIdx] = rec;
          else db.Answers.push(rec);
        }

        session.answeredCount = db.Answers.filter((a) => a.sessionId === session.id && a.mode === 'exam' && a.studentAnswer.trim().length > 0).length;
        session.updatedAt = now;
        writeDb(db);
        return { timedOut: false as const, savedAt: now, answeredCount: session.answeredCount, serverNow: now };
      });

      res.json(outcome);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan jawaban.' });
    }
  });

  app.post('/api/exam-sessions/:sessionId/submit', requireAuth, async (req: AuthedRequest, res) => {
    const studentId = req.auth!.studentId;
    if (!studentId) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    try {
      const outcome = await withDbLock(() => {
        const db = readDb();
        const session = db.ExamSessions.find((s) => s.id === req.params.sessionId);
        if (!session || session.studentId !== studentId) {
          throw new Error('Sesi ujian tidak ditemukan.');
        }
        if (session.status !== 'in_progress') {
          const existingRes = db.Results.find((r) => r.sessionId === session.id);
          const exam = db.Exams.find((e) => e.id === session.examId);
          return {
            alreadySubmitted: true,
            result: exam?.showResultToStudent ? existingRes : null,
          };
        }
        if (req.body?.submissionToken && req.body.submissionToken !== session.submissionToken) {
          throw new Error('Token pengiriman tidak valid.');
        }

        const isExpired = session.serverDeadlineAt && Date.now() > new Date(session.serverDeadlineAt).getTime() + 10000;
        session.status = isExpired ? 'timed_out' : 'submitted';
        session.submittedAt = new Date().toISOString();
        session.updatedAt = session.submittedAt;

        const result = finalizeExamResult(db, session);
        recalculateAnalyticsForStudent(db, studentId);
        const exam = db.Exams.find((e) => e.id === session.examId);
        logActivity(db, { userId: req.auth!.uid, actorName: studentId, role: 'student' }, 'SUBMIT_EXAM', 'Results', result.id, `Mengumpulkan ujian ${exam?.title || session.examId} (Nilai: ${result.finalScore})`);
        writeDb(db);

        return {
          alreadySubmitted: false,
          showResultToStudent: exam?.showResultToStudent ?? true,
          result: exam?.showResultToStudent !== false ? result : null,
        };
      });

      res.json(outcome);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengumpulkan ujian.' });
    }
  });

  // 8. Live Monitoring (Polling with clear last-updated timestamp)
  app.get('/api/monitoring', requireAuth, requireTeacher, (req, res) => {
    const db = readDb();
    const examId = typeof req.query.examId === 'string' ? req.query.examId : '';
    const classId = typeof req.query.classId === 'string' ? req.query.classId : '';
    const exam = examId ? db.Exams.find((e) => e.id === examId) : db.Exams.find((e) => e.isActive);

    const students = db.Students.filter((s) => (!classId || s.classId === classId) && (!exam?.classId || classId || s.classId === exam.classId));
    const nowMs = Date.now();

    const participants = students.map((stu) => {
      const cls = db.Classes.find((c) => c.id === stu.classId);
      const sessions = db.ExamSessions.filter((s) => s.studentId === stu.id && (!exam || s.examId === exam.id));
      const latest = sessions[sessions.length - 1];
      const totalQuestions = latest?.questionOrder.length || exam?.questionCount || 0;
      const remainingSeconds =
        latest?.status === 'in_progress' && latest.serverDeadlineAt
          ? Math.max(0, Math.round((new Date(latest.serverDeadlineAt).getTime() - nowMs) / 1000))
          : null;
      const heartbeatAgeSec = latest?.lastHeartbeatAt
        ? Math.round((nowMs - new Date(latest.lastHeartbeatAt).getTime()) / 1000)
        : null;

      return {
        studentId: stu.id,
        studentCode: stu.studentCode,
        fullName: stu.fullName,
        className: cls?.name || '-',
        classId: stu.classId,
        examStatus: latest ? latest.status : 'not_started',
        answeredCount: latest?.answeredCount || 0,
        totalQuestions,
        remainingSeconds,
        lastHeartbeatAt: latest?.lastHeartbeatAt || null,
        connectionState:
          !latest
            ? 'Belum memulai'
            : latest.status === 'submitted' || latest.status === 'timed_out'
              ? 'Selesai'
              : heartbeatAgeSec !== null && heartbeatAgeSec <= 45
                ? 'Aktif tersambung'
                : 'Koneksi tertunda',
      };
    });

    res.json({
      polledAt: new Date().toISOString(),
      examId: exam?.id || '',
      examTitle: exam?.title || 'Semua Ujian',
      summary: {
        registered: participants.length,
        inProgress: participants.filter((p) => p.examStatus === 'in_progress').length,
        submitted: participants.filter((p) => p.examStatus === 'submitted' || p.examStatus === 'timed_out').length,
        notStarted: participants.filter((p) => p.examStatus === 'not_started').length,
      },
      participants,
    });
  });

  // 9. Essay Grading & Results Recalculation
  app.post('/api/results/grade-essay', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const { answerId, scoreAwarded, teacherComment } = req.body || {};
    const updated = await withDbLock(() => {
      const db = readDb();
      const ans = db.Answers.find((a) => a.id === answerId);
      if (!ans) return null;
      const numericScore = Math.min(ans.maxScore, Math.max(0, Number(scoreAwarded || 0)));
      ans.scoreAwarded = numericScore;
      ans.isCorrect = numericScore >= ans.maxScore * 0.6;
      ans.needsManualReview = false;
      ans.teacherComment = sanitizeText(teacherComment, 400);

      const session = db.ExamSessions.find((s) => s.id === ans.sessionId);
      let newResult = null;
      if (session) {
        newResult = finalizeExamResult(db, session);
        newResult.gradedBy = req.auth!.uid;
      }
      recalculateAnalyticsForStudent(db, ans.studentId);
      writeDb(db);
      return { answer: ans, result: newResult };
    });

    if (!updated) {
      res.status(404).json({ error: 'Jawaban uraian tidak ditemukan.' });
      return;
    }
    res.json(updated);
  });

  // 10. Diagnostic Analytics & Teacher Notes
  app.get('/api/analytics/overview', requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    if (req.auth!.role === 'student') {
      const stuAnalytics = db.Analytics.filter((a) => a.studentId === req.auth!.studentId);
      res.json({ studentAnalytics: stuAnalytics });
      return;
    }
    const classId = typeof req.query.classId === 'string' ? req.query.classId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    res.json(buildDiagnosticOverview(db, classId, subjectId));
  });

  app.post('/api/analytics/:id/note', requireAuth, requireTeacher, async (req, res) => {
    const note = sanitizeText(req.body?.note, 500);
    const updated = await withDbLock(() => {
      const db = readDb();
      const rec = db.Analytics.find((a) => a.id === req.params.id);
      if (!rec) return null;
      rec.teacherFollowUpNote = note;
      rec.updatedAt = new Date().toISOString();
      writeDb(db);
      return rec;
    });
    if (!updated) {
      res.status(404).json({ error: 'Data analisis tidak ditemukan.' });
      return;
    }
    res.json(updated);
  });

  // 11. Card Generator with Real QR Codes
  app.post('/api/cards/generate', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const { classId, examId, templateStyle, cardSize, studentIds } = req.body || {};
    const dbSnap = readDb();
    let targets = dbSnap.Students;
    if (Array.isArray(studentIds) && studentIds.length > 0) {
      const set = new Set(studentIds.map(String));
      targets = targets.filter((s) => set.has(s.id));
    } else if (classId) {
      targets = targets.filter((s) => s.classId === classId);
    }

    const generated = await withDbLock(async () => {
      const db = readDb();
      const now = new Date().toISOString();
      const out: Array<CardRecord & { qrDataUrl: string; student: Omit<StudentRecord, 'pinHash'>; className: string; examTitle: string; examSchedule: string }> = [];
      const exam = examId ? db.Exams.find((e) => e.id === examId) : undefined;

      for (let i = 0; i < targets.length; i++) {
        const s = targets[i]!;
        const cls = db.Classes.find((c) => c.id === s.classId);
        const participantNumber = `MAD-${new Date().getFullYear()}-${String(i + 1).padStart(4, '0')}`;
        const qrPayload = JSON.stringify({
          code: s.studentCode,
          nisn: s.nisn,
          no: participantNumber,
          exam: exam?.id || 'GENERAL',
        });
        const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 160, margin: 1 });
        const cardRec: CardRecord = {
          id: `card_${crypto.randomUUID().slice(0, 8)}`,
          studentId: s.id,
          examId: exam?.id || '',
          participantNumber,
          templateStyle: templateStyle || 'modern',
          cardSize: cardSize || 'standard',
          qrPayload,
          issuedAt: now,
        };
        db.Cards = db.Cards.filter((c) => !(c.studentId === s.id && c.examId === (exam?.id || '')));
        db.Cards.push(cardRec);
        out.push({
          ...cardRec,
          qrDataUrl,
          student: {
            id: s.id,
            userId: s.userId,
            studentCode: s.studentCode,
            displayPin: s.displayPin || '',
            nis: s.nis,
            nisn: s.nisn,
            fullName: s.fullName,
            classId: s.classId,
            gender: s.gender,
            avatarUrl: s.avatarUrl,
            photoUrl: s.photoUrl,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          },
          className: cls?.name || '-',
          examTitle: exam?.title || 'Kartu Peserta Didik MAD CBT',
          examSchedule: exam ? new Date(exam.scheduledStart).toLocaleDateString('id-ID') : 'Tahun Ajaran ' + (db.Settings[0]?.academicYear || '2026/2027'),
        });
      }
      logActivity(db, { userId: req.auth!.uid, actorName: 'Guru', role: req.auth!.role }, 'GENERATE_CARDS', 'Cards', classId || 'ALL', `Mencetak ${out.length} kartu peserta`);
      writeDb(db);
      return out;
    });

    res.json({ cards: generated });
  });

  // 12. CSV / Excel Export Reports
  app.get('/api/reports/export', requireAuth, requireTeacher, (req, res) => {
    const db = readDb();
    const type = String(req.query.type || 'results');
    const examId = typeof req.query.examId === 'string' ? req.query.examId : '';
    const classId = typeof req.query.classId === 'string' ? req.query.classId : '';
    const settings = db.Settings[0];

    const lines: string[] = [];
    lines.push(`"Sekolah","${settings?.schoolName || '-'}"`);
    lines.push(`"Tahun Pelajaran","${settings?.academicYear || '-'} - Semester ${settings?.semester || '-'}"`);
    lines.push('');

    if (type === 'remedial') {
      lines.push('"Kode Peserta","Nama Peserta","Kelas","Kompetensi","Ketepatan (%)","Jumlah Bukti","Kategori","Rekomendasi"');
      for (const a of db.Analytics) {
        if (a.masteryCategory !== 'Perlu Bimbingan' && a.masteryCategory !== 'Cukup') continue;
        const stu = db.Students.find((s) => s.id === a.studentId);
        if (!stu || (classId && stu.classId !== classId)) continue;
        const cls = db.Classes.find((c) => c.id === stu.classId);
        const comp = db.Competencies.find((c) => c.id === a.competencyId);
        lines.push(
          [
            stu.studentCode,
            `"${stu.fullName}"`,
            `"${cls?.name || '-'}"`,
            `"${comp?.title || a.competencyId}"`,
            a.accuracyPercent,
            a.totalAttempts,
            `"${a.masteryCategory}"`,
            `"${a.recommendationText.replace(/"/g, '""')}"`,
          ].join(','),
        );
      }
    } else if (type === 'competency') {
      const overview = buildDiagnosticOverview(db, classId || undefined);
      lines.push('"Kode Kompetensi","Kompetensi","Bab","Total Jawaban","Benar","Salah","Kosong","Ketepatan (%)","Status Bukti"');
      for (const c of overview.competencyStats) {
        lines.push(
          [
            `"${c.code}"`,
            `"${c.title}"`,
            `"${c.chapter}"`,
            c.total,
            c.correct,
            c.wrong,
            c.blank,
            c.accuracyPercent,
            c.hasEnoughEvidence ? '"Cukup Bukti"' : '"Belum Cukup Bukti"',
          ].join(','),
        );
      }
    } else {
      lines.push('"Kode Peserta","Nama Peserta","Kelas","Ujian","Benar","Salah","Kosong","Nilai Akhir","Persentase (%)","Ketuntasan","Durasi (detik)"');
      for (const r of db.Results) {
        if (examId && r.examId !== examId) continue;
        if (classId && r.classId !== classId) continue;
        const stu = db.Students.find((s) => s.id === r.studentId);
        const cls = db.Classes.find((c) => c.id === r.classId);
        const ex = db.Exams.find((e) => e.id === r.examId);
        lines.push(
          [
            stu?.studentCode || r.studentId,
            `"${stu?.fullName || '-'}"`,
            `"${cls?.name || '-'}"`,
            `"${ex?.title || r.examId}"`,
            r.correctCount,
            r.wrongCount,
            r.blankCount,
            r.finalScore,
            r.percentage,
            r.passed ? '"Tuntas"' : '"Belum Tuntas"',
            r.durationSeconds,
          ].join(','),
        );
      }
    }

    const csvWithBom = '\uFEFF' + lines.join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mad_cbt_${type}_${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csvWithBom);
  });

  // 13. GAS Files Export, Database Admin Tools & Self-Test Suite
  app.get('/api/gas/files', requireAuth, requireTeacher, (_req, res) => {
    res.json({ files: listGasAndDocFiles() });
  });

  app.get('/api/admin/database/validate', requireAuth, requireTeacher, (_req, res) => {
    res.json(validateDatabase());
  });

  app.post('/api/admin/database/backup', requireAuth, requireTeacher, (_req, res) => {
    res.json(backupDatabase());
  });

  app.get('/api/admin/database/backups', requireAuth, requireTeacher, (_req, res) => {
    res.json({ backups: listBackups() });
  });

  app.post('/api/admin/database/restore', requireAuth, requireTeacher, async (req, res) => {
    const fileName = String(req.body?.fileName || '');
    const out = await withDbLock(() => restoreDatabase(fileName));
    if (!out.restored) {
      res.status(400).json({ error: out.error });
      return;
    }
    res.json(out);
  });

  app.post('/api/admin/database/clear-cache', requireAuth, requireTeacher, (_req, res) => {
    clearCache();
    res.json({ cleared: true });
  });

  app.post('/api/admin/database/seed-demo', requireAuth, requireTeacher, async (req: AuthedRequest, res) => {
    const out = await withDbLock(() => {
      const db = readDb();
      const actor = db.Users.find((u) => u.id === req.auth!.uid)?.fullName || 'Guru';
      return seedDemoData(db, actor);
    });
    res.json(out);
  });

  app.post('/api/admin/test-ai', requireAuth, requireTeacher, async (_req, res) => {
    const status = await testGeminiConnection();
    res.json({
      ranAt: new Date().toISOString(),
      ...status,
    });
  });

  app.post('/api/admin/self-test', requireAuth, requireTeacher, async (_req, res) => {
    const checks: Array<{ name: string; passed: boolean; detail: string }> = [];

    // 1. Database integrity & 19 sheets check
    const dbValidation = validateDatabase();
    checks.push({
      name: 'Struktur 19 Tabel Database & Anti-Duplikasi ID',
      passed: dbValidation.valid && dbValidation.tables.length === 19,
      detail: `${dbValidation.tables.length}/19 tabel terverifikasi (${dbValidation.issues.length} isu).`,
    });

    // 2. Password scrypt hashing check
    const sampleHash = hashSecret('UjianSD2026!');
    const hashOk = sampleHash.includes(':') && verifySecret('UjianSD2026!', sampleHash) && !verifySecret('Salah123', sampleHash);
    checks.push({
      name: 'Enkripsi Password Scrypt + Salt Per-Pengguna',
      passed: hashOk,
      detail: hashOk ? 'Verifikasi hash valid dan menolak sandi salah.' : 'Gagal verifikasi hash.',
    });

    // 3. Session token HMAC verification
    const tok = issueSessionToken({ uid: 'test_u', role: 'student', studentId: 'test_s' });
    const claims = verifySessionToken(tok);
    checks.push({
      name: 'Token Sesi HMAC-SHA256 & Kontrol Peran',
      passed: Boolean(claims && claims.uid === 'test_u' && claims.role === 'student'),
      detail: 'Token terverifikasi tanda tangan server dan memuat klaim role.',
    });

    // 4. 6-Type Question Evaluation
    const dummyBase = {
      id: 'q_t', materialId: 'm', competencyId: 'c', subjectId: 's', classId: 'cl',
      chapter: '', subchapter: '', indicator: '', difficulty: 'sedang' as const,
      prompt: '', explanation: { correctAnswerLabel: '', reasonCorrect: '', steps: [], easyTip: '' },
      isApproved: true, createdAt: '', updatedAt: '',
    };
    const e1 = evaluateAnswer({ ...dummyBase, type: 'pg', correctAnswer: 'B' }, [], 'B').isCorrect === true;
    const e2 = evaluateAnswer({ ...dummyBase, type: 'pg_kompleks', correctAnswer: 'A,C' }, [], 'A,C').isCorrect === true;
    const e3 = evaluateAnswer({ ...dummyBase, type: 'benar_salah', correctAnswer: 'Benar' }, [], 'Benar').isCorrect === true;
    const e4 = evaluateAnswer({ ...dummyBase, type: 'menjodohkan', correctAnswer: 'A:Panas|B:Gerak' }, [], 'A:Panas|B:Gerak').isCorrect === true;
    const e5 = evaluateAnswer({ ...dummyBase, type: 'isian_singkat', correctAnswer: '5/7|5 per 7' }, [], '5/7').isCorrect === true;
    const e6 = evaluateAnswer({ ...dummyBase, type: 'uraian', correctAnswer: 'bebas' }, [], 'jawaban siswa').needsManualReview === true;
    checks.push({
      name: 'Penilaian Otomatis 6 Tipe Soal + Antrean Uraian',
      passed: e1 && e2 && e3 && e4 && e5 && e6,
      detail: 'PG, PG Kompleks, Benar/Salah, Menjodohkan, Isian Singkat, dan Uraian teruji.',
    });

    // 5. Safe Question Sanitizer (No Answer Key Leak)
    const safeQ = toSafeQuestion({ ...dummyBase, type: 'pg', correctAnswer: 'RAHASIA' }, []);
    const noKeyLeak = !('correctAnswer' in safeQ) && !('explanation' in safeQ);
    checks.push({
      name: 'Proteksi Kunci Jawaban Saat Ujian Berlangsung',
      passed: noKeyLeak,
      detail: 'Payload soal ujian siswa bersih dari correctAnswer dan explanation.',
    });

    // 6. Diagnostic Evidence Threshold Check
    const db = readDb();
    const minEv = db.Settings[0]?.masteryThresholds.minEvidenceCount ?? 2;
    checks.push({
      name: 'Validasi Ambang Bukti Analisis Kesulitan Belajar',
      passed: minEv >= 1,
      detail: `Ambang bukti minimal aktif: ${minEv} soal sebelum menyimpulkan penguasaan kompetensi.`,
    });

    // 7. Live Gemini AI API Check
    const aiCheck = await testGeminiConnection();
    checks.push({
      name: 'Koneksi & Respons API Gemini AI',
      passed: aiCheck.connected,
      detail: aiCheck.detail,
    });

    res.json({
      ranAt: new Date().toISOString(),
      allPassed: checks.every((c) => c.passed),
      checks,
    });
  });

  // Vite middleware in dev / static files in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MAD CBT server running on http://localhost:${PORT}`);
  });
}

startServer();
