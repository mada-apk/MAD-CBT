/**
 * ExamService.gs - Manajemen ujian CBT, verifikasi waktu server, autosave, dan anti-submit ganda
 */
function startExamSessionGas(session, examId) {
  if (!session.studentId) throw new Error('Hanya peserta didik yang dapat memulai sesi ujian.');
  var exams = readTable('Exams');
  var exam = exams.filter(function(e) { return e.id === examId; })[0];
  if (!exam || String(exam.isActive) !== 'true') throw new Error('Ujian tidak ditemukan atau belum aktif.');

  var existing = readTable('ExamSessions').filter(function(s) {
    return s.examId === examId && s.studentId === session.studentId;
  });
  var active = existing.filter(function(s) { return s.status === 'in_progress'; })[0];
  if (active) {
    return buildSafeExamPayload(exam, active);
  }
  if (existing.length >= Number(exam.maxAttempts || 1)) {
    throw new Error('Batas percobaan ujian sudah habis.');
  }

  var examQs = readTable('ExamQuestions').filter(function(eq) { return eq.examId === examId; });
  var qOrder = examQs.map(function(eq) { return eq.questionId; });
  var now = new Date();
  var dur = Number(exam.durationMinutes || 0);
  var deadline = dur > 0 ? new Date(now.getTime() + dur * 60000).toISOString() : '';

  var newSession = {
    id: generateId('sess'),
    examId: examId,
    studentId: session.studentId,
    attemptNumber: existing.length + 1,
    status: 'in_progress',
    startedAt: now.toISOString(),
    serverDeadlineAt: deadline,
    submittedAt: '',
    lastHeartbeatAt: now.toISOString(),
    questionOrderJson: JSON.stringify(qOrder),
    flaggedJson: '[]',
    answeredCount: 0,
    submissionToken: Utilities.getUuid(),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString()
  };
  appendRowObject('ExamSessions', newSession);
  return buildSafeExamPayload(exam, newSession);
}

function buildSafeExamPayload(exam, examSession) {
  var qIds = safeJsonParse(examSession.questionOrderJson, []);
  var allQ = readTable('QuestionBank');
  var allOpts = readTable('QuestionOptions');
  // PENTING: Kunci jawaban dan pembahasan TIDAK dikirim ke browser selama ujian berlangsung
  var safeQuestions = qIds.map(function(qid) {
    var q = allQ.filter(function(item) { return item.id === qid; })[0];
    if (!q) return null;
    return {
      id: q.id,
      type: q.type,
      difficulty: q.difficulty,
      prompt: q.prompt,
      options: allOpts.filter(function(o) { return o.questionId === q.id; }).map(function(o) {
        return { id: o.id, label: o.label, text: o.text, matchTarget: o.matchTarget };
      })
    };
  }).filter(Boolean);

  return {
    success: true,
    session: {
      id: examSession.id,
      startedAt: examSession.startedAt,
      serverDeadlineAt: examSession.serverDeadlineAt,
      submissionToken: examSession.submissionToken
    },
    questions: safeQuestions
  };
}

function saveExamAnswerGas(session, payload) {
  var sess = readTable('ExamSessions').filter(function(s) { return s.id === payload.sessionId; })[0];
  if (!sess || sess.studentId !== session.studentId) throw new Error('Sesi ujian tidak sah.');
  if (sess.status !== 'in_progress') throw new Error('Ujian sudah selesai.');
  if (sess.serverDeadlineAt && new Date().getTime() > new Date(sess.serverDeadlineAt).getTime() + 15000) {
    throw new Error('Waktu ujian dari server telah habis.');
  }
  var q = readTable('QuestionBank').filter(function(item) { return item.id === payload.questionId; })[0];
  if (!q) throw new Error('Soal tidak ditemukan.');
  var evalRes = evaluateQuestionGas(q, payload.studentAnswer);
  var ansId = sess.id + '_' + q.id;
  upsertRowObject('Answers', 'id', {
    id: ansId,
    sessionId: sess.id,
    mode: 'exam',
    examId: sess.examId,
    studentId: session.studentId,
    questionId: q.id,
    competencyId: q.competencyId,
    materialId: q.materialId,
    studentAnswer: sanitizeInput(payload.studentAnswer, 3000),
    isCorrect: evalRes.isCorrect === null ? '' : evalRes.isCorrect,
    scoreAwarded: evalRes.scoreAwarded,
    maxScore: evalRes.maxScore,
    needsManualReview: evalRes.needsManualReview,
    teacherComment: '',
    timeSpentSeconds: Number(payload.timeSpentSeconds || 0),
    answeredAt: nowIso()
  });
  return { success: true, savedAt: nowIso() };
}

function submitExamGas(session, sessionId, submissionToken) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sess = readTable('ExamSessions').filter(function(s) { return s.id === sessionId; })[0];
    if (!sess || sess.studentId !== session.studentId) throw new Error('Sesi tidak sah.');
    if (sess.status !== 'in_progress') {
      return { success: true, alreadySubmitted: true };
    }
    if (sess.submissionToken !== submissionToken) {
      throw new Error('Token pengiriman tidak cocok (mencegah pengiriman ganda).');
    }
    sess.status = 'submitted';
    sess.submittedAt = nowIso();
    sess.updatedAt = nowIso();
    upsertRowObject('ExamSessions', 'id', sess);
    var result = computeExamResultGas(sess);
    recalculateStudentAnalyticsGas(session.studentId);
    return { success: true, result: result };
  } finally {
    lock.releaseLock();
  }
}
