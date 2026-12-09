export type UserRole = 'admin' | 'teacher' | 'student';

export type QuestionType =
  | 'pg'
  | 'pg_kompleks'
  | 'benar_salah'
  | 'menjodohkan'
  | 'isian_singkat'
  | 'uraian';

export type DeliveryMode = 'cbt' | 'non_cbt';

export const CBT_ALLOWED_QUESTION_TYPES: QuestionType[] = [
  'pg',
  'pg_kompleks',
  'menjodohkan',
];

export const NON_CBT_ALLOWED_QUESTION_TYPES: QuestionType[] = [
  'pg',
  'pg_kompleks',
  'menjodohkan',
  'benar_salah',
  'isian_singkat',
  'uraian',
];

export interface QuestionTypesByMode {
  cbt: QuestionType[];
  non_cbt: QuestionType[];
}

export function sanitizeCbtQuestionTypes(types?: unknown): QuestionType[] {
  const allowed = new Set<QuestionType>(CBT_ALLOWED_QUESTION_TYPES);
  const list = Array.isArray(types)
    ? types.filter((t): t is QuestionType => typeof t === 'string' && allowed.has(t as QuestionType))
    : [];
  return list.length > 0 ? Array.from(new Set(list)) : [...CBT_ALLOWED_QUESTION_TYPES];
}

export function sanitizeNonCbtQuestionTypes(types?: unknown): QuestionType[] {
  const allowed = new Set<QuestionType>(NON_CBT_ALLOWED_QUESTION_TYPES);
  const list = Array.isArray(types)
    ? types.filter((t): t is QuestionType => typeof t === 'string' && allowed.has(t as QuestionType))
    : [];
  return list.length > 0 ? Array.from(new Set(list)) : [...NON_CBT_ALLOWED_QUESTION_TYPES];
}

export function isQuestionTypeAllowedInMode(type: QuestionType, mode: DeliveryMode): boolean {
  if (mode === 'cbt') {
    return CBT_ALLOWED_QUESTION_TYPES.includes(type);
  }
  return NON_CBT_ALLOWED_QUESTION_TYPES.includes(type);
}

export type DifficultyLevel = 'mudah' | 'sedang' | 'sulit';

export type PracticeMode = 'belajar' | 'simulasi' | 'remedial';

export type MasteryCategory =
  | 'Sangat Baik'
  | 'Baik'
  | 'Cukup'
  | 'Perlu Bimbingan'
  | 'Belum Cukup Bukti';

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  passwordHash: string;
  avatarUrl: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudentRecord {
  id: string;
  userId: string;
  studentCode: string;
  nis: string;
  nisn: string;
  fullName: string;
  classId: string;
  gender: 'L' | 'P';
  avatarUrl: string;
  pinHash: string;
  displayPin?: string;
  photoUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export type EducationLevel = 'PAUD/TK' | 'SD/MI' | 'SMP/MTs' | 'SMA/MA/SMK' | 'Umum';

export interface ClassRecord {
  id: string;
  name: string;
  educationLevel?: EducationLevel;
  gradeLevel: number;
  homeroomTeacher: string;
  academicYear: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  colorHex: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentExtractionReport {
  foundParts: string[];
  missingParts: string[];
  needsInfo: string[];
  unreadablePages: string[];
  needsTeacherVerification: boolean;
  extractionMethod: 'gemini-ai' | 'local-parser';
  confidenceNote: string;
}

export interface DocumentRecord {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  storagePath: string;
  subjectId: string;
  classId: string;
  uploadedBy: string;
  rawTextPreview: string;
  extractedPayload: {
    subjectName: string;
    classLevel: string;
    chapter: string;
    subchapter: string;
    learningObjectives: string[];
    competencies: Array<{ code: string; title: string; indicator: string }>;
    keyConcepts: string[];
    formulas: Array<{ formula: string; usage: string }>;
    simpleExplanation: string[];
    dailyExamples: string[];
    stepByStepExamples: Array<{ problem: string; steps: string[]; answer: string }>;
    commonMistakes: string[];
    summary: string;
    candidateQuestions: Array<{
      type: QuestionType;
      difficulty: DifficultyLevel;
      prompt: string;
      imageUrl?: string;
      imageCaption?: string;
      options: string[];
      correctAnswer: string;
      explanation: string;
      reasonCorrect: string;
      steps: string[];
      formulaUsed?: string;
      easyTip: string;
      wrongOptionsReason?: string;
      similarExample?: string;
      competencyCode?: string;
    }>;
  };
  extractionReport: DocumentExtractionReport;
  status: 'pending_review' | 'approved' | 'needs_revision';
  createdAt: string;
  updatedAt: string;
}

export interface MaterialRecord {
  id: string;
  documentId: string;
  subjectId: string;
  classId: string;
  chapter: string;
  subchapter: string;
  orderIndex: number;
  title: string;
  learningObjectives: string[];
  competencyIds: string[];
  kidFriendlySections: string[];
  dailyLifeExamples: string[];
  illustrationUrl?: string;
  illustrationCaption?: string;
  comparisonTable?: { headers: string[]; rows: string[][] };
  formulas: Array<{ formula: string; usage: string }>;
  workedExamples: Array<{ problem: string; steps: string[]; answer: string }>;
  commonMistakes: string[];
  summary: string;
  isApproved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompetencyRecord {
  id: string;
  code: string;
  subjectId: string;
  classId: string;
  chapter: string;
  subchapter: string;
  title: string;
  learningObjective: string;
  indicator: string;
  createdAt: string;
  updatedAt: string;
}

export interface EssayBoxConfig {
  expectedRows: number;
  maxLength?: number;
  answerFormat?: 'teks' | 'langkah' | 'poin';
  placeholder?: string;
  rubricNotes?: string;
}

export interface QuestionOptionRecord {
  id: string;
  questionId: string;
  label: string;
  text: string;
  matchTarget?: string;
  matchTargets?: string[];
  orderIndex: number;
  isCorrect: boolean;
}

export interface QuestionBankRecord {
  id: string;
  materialId: string;
  competencyId: string;
  subjectId: string;
  classId: string;
  chapter: string;
  subchapter: string;
  indicator: string;
  type: QuestionType;
  difficulty: DifficultyLevel;
  prompt: string;
  imageUrl?: string;
  imageCaption?: string;
  matchColumns?: string[];
  essayConfig?: EssayBoxConfig;
  correctAnswer: string; // Never sent to student before completion/reveal
  explanation: {
    correctAnswerLabel: string;
    reasonCorrect: string;
    steps: string[];
    formulaUsed?: string;
    easyTip: string;
    wrongOptionsReason?: string;
    similarExample?: string;
  };
  sourceDocumentId?: string;
  targetMode?: 'all' | DeliveryMode;
  isApproved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExamRecord {
  id: string;
  title: string;
  subjectId: string;
  classId: string;
  targetClassIds?: string[];
  chapterFilter: string;
  competencyFilter: string;
  examMode?: DeliveryMode;
  allowedQuestionTypes?: QuestionType[];
  questionCount: number;
  scheduledStart: string;
  scheduledEnd: string;
  durationMinutes: number; // 0 = no timer
  passingGrade: number;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showResultToStudent: boolean;
  isActive: boolean;
  accessCode?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export function examAppliesToClass(
  exam: { classId?: string; targetClassIds?: string[] },
  studentClassId?: string,
): boolean {
  const multi = Array.isArray(exam.targetClassIds)
    ? exam.targetClassIds.map((c) => String(c).trim()).filter(Boolean)
    : [];
  if (multi.length > 0) {
    if (multi.some((c) => c.toLowerCase() === 'all')) return true;
    return Boolean(studentClassId && multi.includes(studentClassId));
  }
  const single = String(exam.classId || '').trim();
  if (!single || single.toLowerCase() === 'all') return true;
  return Boolean(studentClassId && single === studentClassId);
}

export interface ExamQuestionRecord {
  id: string;
  examId: string;
  questionId: string;
  orderIndex: number;
  weight: number;
}

export interface ExamSessionRecord {
  id: string;
  examId: string;
  studentId: string;
  attemptNumber: number;
  status: 'not_started' | 'in_progress' | 'submitted' | 'timed_out';
  startedAt: string;
  serverDeadlineAt: string | null;
  submittedAt: string | null;
  lastHeartbeatAt: string;
  questionOrder: string[];
  flaggedQuestionIds: string[];
  answeredCount: number;
  submissionToken: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnswerRecord {
  id: string;
  sessionId: string; // ExamSession id or PracticeSession id
  mode: 'exam' | 'practice';
  examId?: string;
  studentId: string;
  questionId: string;
  competencyId: string;
  materialId: string;
  studentAnswer: string;
  isCorrect: boolean | null; // null if uraian pending review
  scoreAwarded: number;
  maxScore: number;
  needsManualReview: boolean;
  teacherComment?: string;
  timeSpentSeconds: number;
  answeredAt: string;
}

export interface ResultRecord {
  id: string;
  sessionId: string;
  examId: string;
  studentId: string;
  classId: string;
  subjectId: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  pendingEssayCount: number;
  rawScore: number;
  maxScore: number;
  finalScore: number; // 0-100
  percentage: number;
  passed: boolean;
  durationSeconds: number;
  gradedBy?: string;
  submittedAt: string;
  updatedAt: string;
}

export interface LearningProgressRecord {
  id: string;
  studentId: string;
  materialId: string;
  status: 'not_started' | 'in_progress' | 'completed';
  isBookmarked: boolean;
  repeatCount: number;
  lastAccessedAt: string;
  completedAt: string | null;
}

export interface AnalyticsRecord {
  id: string;
  studentId: string;
  competencyId: string;
  materialId: string;
  totalAttempts: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  accuracyPercent: number;
  masteryCategory: MasteryCategory;
  recommendationText: string;
  teacherFollowUpNote?: string;
  updatedAt: string;
}

export interface CardRecord {
  id: string;
  studentId: string;
  examId?: string;
  participantNumber: string;
  templateStyle: 'modern' | 'minimalis' | 'colorful' | 'formal';
  cardSize: 'standard' | 'compact';
  qrPayload: string;
  issuedAt: string;
}

export interface ActivityLogRecord {
  id: string;
  userId: string;
  actorName: string;
  role: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export type WallpaperPreset =
  | 'none'
  | 'ocean-breeze'
  | 'emerald-meadow'
  | 'sunset-warm'
  | 'midnight-aurora'
  | 'dot-grid'
  | 'classroom-photo'
  | 'custom';

export type LandingHeroPreset =
  | 'classroom-default'
  | 'digital-library'
  | 'science-exploration'
  | 'campus-bright'
  | 'gradient-minimal'
  | 'custom';

export type LandingHeroFit = 'cover' | 'contain';
export type LandingHeroPosition = 'center' | 'top' | 'bottom' | 'left' | 'right';
export type LandingHeroHeight = 'compact' | 'normal' | 'tall';

export interface AppSettingsRecord {
  id: 'default';
  schoolName: string;
  educationLevel?: EducationLevel | 'Semua Jenjang';
  schoolLogoUrl: string;
  principalName: string;
  teacherName: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  defaultPassingGrade: number;
  defaultDurationMinutes: number;
  showExamResultsDefault: boolean;
  themeAccent: 'blue' | 'indigo' | 'cyan';
  appTitle: string;
  wallpaperPreset?: WallpaperPreset;
  wallpaperImageUrl?: string;
  wallpaperOpacity?: number;
  landingHeroPreset?: LandingHeroPreset;
  landingHeroImageUrl?: string;
  landingHeroFit?: LandingHeroFit;
  landingHeroPosition?: LandingHeroPosition;
  landingHeroHeight?: LandingHeroHeight;
  landingHeroOverlay?: number;
  landingHeroShowText?: boolean;
  scoringFormula: 'standard_100' | 'weighted_difficulty';
  questionTypesByMode?: QuestionTypesByMode;
  masteryThresholds: {
    sangatBaik: number;
    baik: number;
    cukup: number;
    minEvidenceCount: number;
  };
  updatedAt: string;
}

export interface MadCbtDatabase {
  Users: UserRecord[];
  Students: StudentRecord[];
  Classes: ClassRecord[];
  Subjects: SubjectRecord[];
  Documents: DocumentRecord[];
  Materials: MaterialRecord[];
  Competencies: CompetencyRecord[];
  QuestionBank: QuestionBankRecord[];
  QuestionOptions: QuestionOptionRecord[];
  Exams: ExamRecord[];
  ExamQuestions: ExamQuestionRecord[];
  ExamSessions: ExamSessionRecord[];
  Answers: AnswerRecord[];
  Results: ResultRecord[];
  LearningProgress: LearningProgressRecord[];
  Analytics: AnalyticsRecord[];
  Cards: CardRecord[];
  ActivityLogs: ActivityLogRecord[];
  Settings: AppSettingsRecord[];
}

export interface SafeQuestionForStudent {
  id: string;
  materialId: string;
  competencyId: string;
  subjectId: string;
  classId: string;
  chapter: string;
  subchapter: string;
  indicator: string;
  type: QuestionType;
  difficulty: DifficultyLevel;
  prompt: string;
  imageUrl?: string;
  imageCaption?: string;
  matchColumns?: string[];
  essayConfig?: EssayBoxConfig;
  options: Array<{
    id: string;
    label: string;
    text: string;
    matchTarget?: string;
    matchTargets?: string[];
    orderIndex: number;
  }>;
}

export type QuestionVisualStyle =
  | 'ilustrasi'
  | 'diagram'
  | 'grafik'
  | 'peta_konsep'
  | 'tabel_visual'
  | 'bangun_datar'
  | 'peta';

export type VisualStyle = 'auto' | QuestionVisualStyle;

export interface GeneratedQuestionDraft {
  draftId: string;
  type: QuestionType;
  difficulty: DifficultyLevel;
  targetMode: DeliveryMode;
  prompt: string;
  hasImage: boolean;
  visualType?: QuestionVisualStyle;
  imagePrompt?: string;
  visualFacts?: string[];
  aspectRatio?: '16:9' | '4:3' | '1:1';
  imageUrl?: string;
  imageCaption?: string;
  imageMethod?: 'gemini-ai' | 'local-diagram' | 'material' | 'uploaded';
  options: Array<{
    label: string;
    text: string;
    matchTarget?: string;
    matchTargets?: string[];
    isCorrect: boolean;
  }>;
  matchColumns?: string[];
  essayConfig?: EssayBoxConfig;
  correctAnswer: string;
  explanation: {
    correctAnswerLabel: string;
    reasonCorrect: string;
    steps: string[];
    formulaUsed?: string;
    easyTip: string;
    wrongOptionsReason?: string;
    similarExample?: string;
  };
  validation: {
    valid: boolean;
    checks: string[];
    issues: string[];
  };
}

