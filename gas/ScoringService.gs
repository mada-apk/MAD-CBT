/**
 * ScoringService.gs - Penilaian otomatis seluruh tipe soal & rekap hasil ujian
 */
function evaluateQuestionGas(q, rawAnswer) {
  var ans = String(rawAnswer || '').trim();
  if (!ans) return { isCorrect: false, scoreAwarded: 0, maxScore: 1, needsManualReview: false };
  if (q.type === 'uraian') return { isCorrect: null, scoreAwarded: 0, maxScore: 1, needsManualReview: true };
  var expected = String(q.correctAnswer || '').trim();
  if (q.type === 'pg' || q.type === 'benar_salah') {
    var ok = ans.toLowerCase() === expected.toLowerCase();
    return { isCorrect: ok, scoreAwarded: ok ? 1 : 0, maxScore: 1, needsManualReview: false };
  }
  if (q.type === 'isian_singkat') {
    var accepted = expected.split('|').map(function(s) { return s.trim().toLowerCase(); });
    var match = accepted.indexOf(ans.toLowerCase()) >= 0;
    return { isCorrect: match, scoreAwarded: match ? 1 : 0, maxScore: 1, needsManualReview: false };
  }
  return { isCorrect: ans === expected, scoreAwarded: ans === expected ? 1 : 0, maxScore: 1, needsManualReview: false };
}

function computeExamResultGas(sess) {
  var exam = readTable('Exams').filter(function(e) { return e.id === sess.examId; })[0];
  var qOrder = safeJsonParse(sess.questionOrderJson, []);
  var answers = readTable('Answers').filter(function(a) { return a.sessionId === sess.id; });
  var correct = 0; var wrong = 0; var blank = 0; var score = 0;
  qOrder.forEach(function(qid) {
    var ans = answers.filter(function(a) { return a.questionId === qid; })[0];
    if (!ans || !String(ans.studentAnswer).trim()) { blank++; return; }
    score += Number(ans.scoreAwarded || 0);
    if (String(ans.isCorrect) === 'true') correct++;
    else if (!ans.needsManualReview) wrong++;
  });
  var maxScore = qOrder.length || 1;
  var pct = Math.round((score / maxScore) * 100);
  var passing = Number((exam && exam.passingGrade) || 75);
  var resObj = {
    id: generateId('res'),
    sessionId: sess.id,
    examId: sess.examId,
    studentId: sess.studentId,
    classId: exam ? exam.classId : '',
    subjectId: exam ? exam.subjectId : '',
    correctCount: correct,
    wrongCount: wrong,
    blankCount: blank,
    pendingEssayCount: answers.filter(function(a) { return String(a.needsManualReview) === 'true'; }).length,
    rawScore: score,
    maxScore: maxScore,
    finalScore: pct,
    percentage: pct,
    passed: pct >= passing,
    durationSeconds: 0,
    gradedBy: 'Sistem Otomatis',
    submittedAt: sess.submittedAt || nowIso(),
    updatedAt: nowIso()
  };
  upsertRowObject('Results', 'id', resObj);
  return resObj;
}
