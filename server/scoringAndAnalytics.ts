import crypto from 'node:crypto';
import type {
  AnalyticsRecord,
  AnswerRecord,
  ExamSessionRecord,
  MadCbtDatabase,
  MasteryCategory,
  QuestionBankRecord,
  QuestionOptionRecord,
  ResultRecord,
} from '../src/types/cbt.ts';

export function evaluateAnswer(
  question: QuestionBankRecord,
  _options: QuestionOptionRecord[],
  rawStudentAnswer: string,
  weight = 1,
): { isCorrect: boolean | null; scoreAwarded: number; maxScore: number; needsManualReview: boolean } {
  const ans = (rawStudentAnswer || '').trim();
  if (!ans) {
    return {
      isCorrect: false,
      scoreAwarded: 0,
      maxScore: weight,
      needsManualReview: false,
    };
  }

  if (question.type === 'uraian') {
    return {
      isCorrect: null,
      scoreAwarded: 0,
      maxScore: weight,
      needsManualReview: true,
    };
  }

  const expected = (question.correctAnswer || '').trim();

  if (question.type === 'pg' || question.type === 'benar_salah') {
    const isCorrect = ans.toLowerCase() === expected.toLowerCase();
    return {
      isCorrect,
      scoreAwarded: isCorrect ? weight : 0,
      maxScore: weight,
      needsManualReview: false,
    };
  }

  if (question.type === 'isian_singkat') {
    const accepted = expected
      .split('|')
      .map((s) => s.trim().toLowerCase().replace(/\s+/g, ' '))
      .filter(Boolean);
    const normalizedAns = ans.toLowerCase().replace(/\s+/g, ' ');
    const isCorrect = accepted.includes(normalizedAns);
    return {
      isCorrect,
      scoreAwarded: isCorrect ? weight : 0,
      maxScore: weight,
      needsManualReview: false,
    };
  }

  if (question.type === 'pg_kompleks') {
    const expSet = new Set(expected.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    const ansSet = new Set(ans.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    if (expSet.size === 0) {
      return { isCorrect: false, scoreAwarded: 0, maxScore: weight, needsManualReview: false };
    }
    let correctPicked = 0;
    let wrongPicked = 0;
    for (const a of ansSet) {
      if (expSet.has(a)) correctPicked++;
      else wrongPicked++;
    }
    const exactMatch = correctPicked === expSet.size && wrongPicked === 0;
    const partialRatio = Math.max(0, (correctPicked - wrongPicked * 0.5) / expSet.size);
    return {
      isCorrect: exactMatch,
      scoreAwarded: exactMatch ? weight : Number((weight * partialRatio).toFixed(2)),
      maxScore: weight,
      needsManualReview: false,
    };
  }

  if (question.type === 'menjodohkan') {
    // Supports 2 columns (A:target1|B:target2) and 3+ columns (A:t1::t2|B:t3::t4)
    const parsePairs = (str: string) => {
      const map = new Map<string, string[]>();
      for (const part of str.split('|')) {
        const idx = part.indexOf(':');
        if (idx > 0) {
          const key = part.slice(0, idx).trim().toUpperCase();
          const cols = part
            .slice(idx + 1)
            .split('::')
            .map((c) => c.trim().toLowerCase());
          map.set(key, cols);
        }
      }
      return map;
    };
    const expMap = parsePairs(expected);
    const ansMap = parsePairs(ans);
    if (expMap.size === 0) {
      return { isCorrect: false, scoreAwarded: 0, maxScore: weight, needsManualReview: false };
    }
    let totalSlots = 0;
    let matchedSlots = 0;
    for (const [k, expCols] of expMap.entries()) {
      const ansCols = ansMap.get(k) || [];
      for (let cIdx = 0; cIdx < expCols.length; cIdx++) {
        totalSlots++;
        if ((ansCols[cIdx] || '') === (expCols[cIdx] || '')) {
          matchedSlots++;
        }
      }
    }
    const exact = totalSlots > 0 && matchedSlots === totalSlots;
    return {
      isCorrect: exact,
      scoreAwarded: totalSlots > 0 ? Number(((matchedSlots / totalSlots) * weight).toFixed(2)) : 0,
      maxScore: weight,
      needsManualReview: false,
    };
  }

  return { isCorrect: false, scoreAwarded: 0, maxScore: weight, needsManualReview: false };
}

export function computeDifficultyWeight(q: QuestionBankRecord, formula: 'standard_100' | 'weighted_difficulty'): number {
  if (formula !== 'weighted_difficulty') return 1;
  if (q.difficulty === 'sulit') return 1.5;
  if (q.difficulty === 'sedang') return 1.2;
  return 1;
}

export function finalizeExamResult(db: MadCbtDatabase, session: ExamSessionRecord): ResultRecord {
  const exam = db.Exams.find((e) => e.id === session.examId);
  const student = db.Students.find((s) => s.id === session.studentId);
  const settings = db.Settings[0];
  const formula = settings?.scoringFormula || 'standard_100';
  const passingGrade = exam?.passingGrade ?? settings?.defaultPassingGrade ?? 75;

  const sessionAnswers = db.Answers.filter((a) => a.sessionId === session.id && a.mode === 'exam');
  const answerMap = new Map<string, AnswerRecord>();
  for (const a of sessionAnswers) answerMap.set(a.questionId, a);

  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  let pendingEssayCount = 0;
  let rawScore = 0;
  let maxScore = 0;

  for (const qid of session.questionOrder) {
    const q = db.QuestionBank.find((item) => item.id === qid);
    if (!q) continue;
    const eq = db.ExamQuestions.find((x) => x.examId === session.examId && x.questionId === qid);
    const weight = eq?.weight ?? computeDifficultyWeight(q, formula);
    const ans = answerMap.get(qid);
    maxScore += weight;

    if (!ans || !ans.studentAnswer.trim()) {
      blankCount++;
      continue;
    }

    if (ans.needsManualReview) {
      pendingEssayCount++;
      rawScore += ans.scoreAwarded;
    } else if (ans.isCorrect) {
      correctCount++;
      rawScore += ans.scoreAwarded;
    } else {
      wrongCount++;
      rawScore += ans.scoreAwarded;
    }
  }

  const percentage = maxScore > 0 ? Math.round((rawScore / maxScore) * 100) : 0;
  const startedMs = new Date(session.startedAt).getTime();
  const endedMs = session.submittedAt ? new Date(session.submittedAt).getTime() : Date.now();
  const durationSeconds = Math.max(1, Math.round((endedMs - startedMs) / 1000));

  const existingIdx = db.Results.findIndex((r) => r.sessionId === session.id);
  const now = new Date().toISOString();
  const result: ResultRecord = {
    id: existingIdx >= 0 ? db.Results[existingIdx]!.id : `res_${crypto.randomUUID().slice(0, 8)}`,
    sessionId: session.id,
    examId: session.examId,
    studentId: session.studentId,
    classId: student?.classId || exam?.classId || '',
    subjectId: exam?.subjectId || '',
    correctCount,
    wrongCount,
    blankCount,
    pendingEssayCount,
    rawScore: Number(rawScore.toFixed(2)),
    maxScore: Number(maxScore.toFixed(2)),
    finalScore: percentage,
    percentage,
    passed: percentage >= passingGrade,
    durationSeconds,
    submittedAt: session.submittedAt || now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    db.Results[existingIdx] = result;
  } else {
    db.Results.push(result);
  }
  return result;
}

export function classifyMastery(
  accuracyPercent: number,
  totalAttempts: number,
  thresholds: { sangatBaik: number; baik: number; cukup: number; minEvidenceCount: number },
): MasteryCategory {
  if (totalAttempts < thresholds.minEvidenceCount) {
    return 'Belum Cukup Bukti';
  }
  if (accuracyPercent >= thresholds.sangatBaik) return 'Sangat Baik';
  if (accuracyPercent >= thresholds.baik) return 'Baik';
  if (accuracyPercent >= thresholds.cukup) return 'Cukup';
  return 'Perlu Bimbingan';
}

export function recalculateAnalyticsForStudent(db: MadCbtDatabase, studentId: string): AnalyticsRecord[] {
  const settings = db.Settings[0];
  const thresholds = settings?.masteryThresholds ?? {
    sangatBaik: 85,
    baik: 75,
    cukup: 60,
    minEvidenceCount: 2,
  };

  const studentAnswers = db.Answers.filter((a) => a.studentId === studentId && !a.needsManualReview);
  const grouped = new Map<string, AnswerRecord[]>();
  for (const ans of studentAnswers) {
    const key = `${ans.competencyId}::${ans.materialId}`;
    const list = grouped.get(key) || [];
    list.push(ans);
    grouped.set(key, list);
  }

  // Keep existing teacher notes if any
  const oldNotes = new Map<string, string>();
  for (const rec of db.Analytics) {
    if (rec.studentId === studentId && rec.teacherFollowUpNote) {
      oldNotes.set(`${rec.competencyId}::${rec.materialId}`, rec.teacherFollowUpNote);
    }
  }

  db.Analytics = db.Analytics.filter((a) => a.studentId !== studentId);
  const updated: AnalyticsRecord[] = [];
  const now = new Date().toISOString();

  for (const [key, list] of grouped.entries()) {
    const [competencyId, materialId] = key.split('::');
    const totalAttempts = list.length;
    const correctCount = list.filter((a) => a.isCorrect === true).length;
    const blankCount = list.filter((a) => !a.studentAnswer.trim()).length;
    const wrongCount = totalAttempts - correctCount - blankCount;
    const accuracyPercent = totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : 0;
    const masteryCategory = classifyMastery(accuracyPercent, totalAttempts, thresholds);

    const comp = db.Competencies.find((c) => c.id === competencyId);
    const mat = db.Materials.find((m) => m.id === materialId);
    const matName = mat ? `"${mat.title}" (Subbab: ${mat.subchapter})` : 'materi terkait';

    let recommendationText = '';
    if (masteryCategory === 'Belum Cukup Bukti') {
      recommendationText = `Baru tersedia ${totalAttempts} bukti jawaban pada kompetensi ${comp?.title || competencyId}. Peserta didik perlu mengerjakan minimal ${thresholds.minEvidenceCount} soal latihan sebelum diagnosis penguasaan dapat disimpulkan.`;
    } else if (masteryCategory === 'Perlu Bimbingan' || masteryCategory === 'Cukup') {
      recommendationText = `Peserta didik masih memerlukan penguatan pada ${matName} (ketepatan ${accuracyPercent}% dari ${totalAttempts} soal). Disarankan membaca ulang rangkuman materi dan mengerjakan latihan mode Remedial secara bertahap.`;
    } else if (masteryCategory === 'Baik') {
      recommendationText = `Penguasaan pada ${matName} sudah baik (${accuracyPercent}%). Dapat ditingkatkan melalui soal tingkat sedang hingga sulit.`;
    } else {
      recommendationText = `Penguasaan sangat baik pada ${matName} (${accuracyPercent}%). Siap melanjutkan ke bab berikutnya.`;
    }

    const record: AnalyticsRecord = {
      id: `an_${crypto.randomUUID().slice(0, 8)}`,
      studentId,
      competencyId: competencyId || '',
      materialId: materialId || '',
      totalAttempts,
      correctCount,
      wrongCount,
      blankCount,
      accuracyPercent,
      masteryCategory,
      recommendationText,
      teacherFollowUpNote: oldNotes.get(key),
      updatedAt: now,
    };
    db.Analytics.push(record);
    updated.push(record);
  }

  return updated;
}

export function buildDiagnosticOverview(db: MadCbtDatabase, classId?: string, subjectId?: string) {
  const filteredStudents = classId ? db.Students.filter((s) => s.classId === classId) : db.Students;
  const studentIds = new Set(filteredStudents.map((s) => s.id));

  const filteredAnswers = db.Answers.filter((a) => {
    if (!studentIds.has(a.studentId)) return false;
    if (a.needsManualReview) return false;
    if (subjectId) {
      const q = db.QuestionBank.find((qb) => qb.id === a.questionId);
      if (q && q.subjectId !== subjectId) return false;
    }
    return true;
  });

  // Competency breakdown
  const compMap = new Map<
    string,
    { competencyId: string; code: string; title: string; chapter: string; subchapter: string; total: number; correct: number; wrong: number; blank: number }
  >();
  for (const ans of filteredAnswers) {
    const comp = db.Competencies.find((c) => c.id === ans.competencyId);
    const key = ans.competencyId || 'unknown';
    const cur = compMap.get(key) || {
      competencyId: key,
      code: comp?.code || 'UMUM',
      title: comp?.title || 'Kompetensi Umum',
      chapter: comp?.chapter || '-',
      subchapter: comp?.subchapter || '-',
      total: 0,
      correct: 0,
      wrong: 0,
      blank: 0,
    };
    cur.total++;
    if (!ans.studentAnswer.trim()) cur.blank++;
    else if (ans.isCorrect) cur.correct++;
    else cur.wrong++;
    compMap.set(key, cur);
  }

  const competencyStats = Array.from(compMap.values())
    .map((c) => ({
      ...c,
      accuracyPercent: c.total > 0 ? Math.round((c.correct / c.total) * 100) : 0,
      hasEnoughEvidence: c.total >= (db.Settings[0]?.masteryThresholds.minEvidenceCount ?? 2),
    }))
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent);

  // Question error breakdown
  const qMap = new Map<string, { questionId: string; prompt: string; type: string; difficulty: string; total: number; wrong: number; blank: number }>();
  for (const ans of filteredAnswers) {
    const q = db.QuestionBank.find((qb) => qb.id === ans.questionId);
    if (!q) continue;
    const cur = qMap.get(q.id) || {
      questionId: q.id,
      prompt: q.prompt,
      type: q.type,
      difficulty: q.difficulty,
      total: 0,
      wrong: 0,
      blank: 0,
    };
    cur.total++;
    if (!ans.studentAnswer.trim()) cur.blank++;
    else if (!ans.isCorrect) cur.wrong++;
    qMap.set(q.id, cur);
  }

  const questionStats = Array.from(qMap.values()).sort((a, b) => b.wrong + b.blank - (a.wrong + a.blank));

  // Question type error pattern
  const typeMap = new Map<string, { type: string; total: number; wrong: number }>();
  for (const ans of filteredAnswers) {
    const q = db.QuestionBank.find((qb) => qb.id === ans.questionId);
    if (!q) continue;
    const cur = typeMap.get(q.type) || { type: q.type, total: 0, wrong: 0 };
    cur.total++;
    if (!ans.isCorrect) cur.wrong++;
    typeMap.set(q.type, cur);
  }

  // Class comparison
  const classComparison = db.Classes.map((cls) => {
    const clsResults = db.Results.filter((r) => r.classId === cls.id);
    const avg = clsResults.length > 0 ? Math.round(clsResults.reduce((acc, r) => acc + r.finalScore, 0) / clsResults.length) : null;
    const passCount = clsResults.filter((r) => r.passed).length;
    return {
      classId: cls.id,
      className: cls.name,
      attempts: clsResults.length,
      averageScore: avg,
      passRate: clsResults.length > 0 ? Math.round((passCount / clsResults.length) * 100) : null,
    };
  });

  // Student grouping based on real Analytics records
  const studentGroups = filteredStudents.map((stu) => {
    const recs = db.Analytics.filter((a) => a.studentId === stu.id);
    const evaluated = recs.filter((r) => r.masteryCategory !== 'Belum Cukup Bukti');
    const needsGuidance = evaluated.filter((r) => r.masteryCategory === 'Perlu Bimbingan' || r.masteryCategory === 'Cukup');
    const insufficient = recs.filter((r) => r.masteryCategory === 'Belum Cukup Bukti');
    const avgMastery =
      evaluated.length > 0
        ? Math.round(evaluated.reduce((acc, r) => acc + r.accuracyPercent, 0) / evaluated.length)
        : null;

    let groupLabel = 'Belum Cukup Bukti';
    if (evaluated.length > 0) {
      if (needsGuidance.length > 0 || (avgMastery !== null && avgMastery < 75)) {
        groupLabel = 'Kelompok Remedial & Penguatan';
      } else {
        groupLabel = 'Kelompok Pengayaan';
      }
    }

    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      fullName: stu.fullName,
      classId: stu.classId,
      groupLabel,
      averageAccuracy: avgMastery,
      weakCompetenciesCount: needsGuidance.length,
      insufficientEvidenceCount: insufficient.length,
      recommendations: recs.map((r) => ({
        analyticsId: r.id,
        competencyId: r.competencyId,
        materialId: r.materialId,
        masteryCategory: r.masteryCategory,
        accuracyPercent: r.accuracyPercent,
        totalAttempts: r.totalAttempts,
        recommendationText: r.recommendationText,
        teacherFollowUpNote: r.teacherFollowUpNote || '',
      })),
    };
  });

  return {
    totalEvaluatedAnswers: filteredAnswers.length,
    competencyStats,
    hardestCompetencies: competencyStats.filter((c) => c.hasEnoughEvidence).slice(0, 5),
    insufficientEvidenceCompetencies: competencyStats.filter((c) => !c.hasEnoughEvidence),
    questionStats: questionStats.slice(0, 10),
    questionTypeErrors: Array.from(typeMap.values()),
    classComparison,
    studentGroups,
  };
}
