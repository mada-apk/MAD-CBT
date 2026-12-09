/**
 * QuestionService.gs - Bank soal 6 tipe & mode latihan (Belajar, Simulasi, Remedial)
 */
function saveQuestionGas(session, payload) {
  var now = nowIso();
  var qId = payload.id || generateId('q');
  var row = {
    id: qId,
    materialId: payload.materialId || '',
    competencyId: payload.competencyId || '',
    subjectId: payload.subjectId || '',
    classId: payload.classId || '',
    chapter: sanitizeInput(payload.chapter, 150),
    subchapter: sanitizeInput(payload.subchapter, 150),
    indicator: sanitizeInput(payload.indicator, 200),
    type: payload.type || 'pg',
    difficulty: payload.difficulty || 'sedang',
    prompt: sanitizeInput(payload.prompt, 2000),
    correctAnswer: sanitizeInput(payload.correctAnswer, 500),
    explanationJson: JSON.stringify(payload.explanation || {}),
    isApproved: payload.isApproved !== false,
    createdAt: payload.createdAt || now,
    updatedAt: now
  };
  upsertRowObject('QuestionBank', 'id', row);
  return { success: true, questionId: qId };
}

function startPracticeGas(session, payload) {
  var all = readTable('QuestionBank').filter(function(q) { return String(q.isApproved) === 'true'; });
  if (payload.materialId) {
    all = all.filter(function(q) { return q.materialId === payload.materialId; });
  }
  if (payload.difficulty) {
    all = all.filter(function(q) { return q.difficulty === payload.difficulty; });
  }
  if (payload.mode === 'remedial' && session.studentId) {
    var weak = readTable('Analytics').filter(function(a) {
      return a.studentId === session.studentId && (a.masteryCategory === 'Perlu Bimbingan' || a.masteryCategory === 'Cukup');
    }).map(function(a) { return a.competencyId; });
    if (weak.length > 0) {
      all = all.filter(function(q) { return weak.indexOf(q.competencyId) >= 0; });
    }
  }
  var limit = Number(payload.count) || 10;
  var picked = all.slice(0, limit);
  var options = readTable('QuestionOptions');
  // Kunci jawaban tidak dikirim saat Simulasi sebelum selesai
  var safe = picked.map(function(q) {
    return {
      id: q.id,
      type: q.type,
      difficulty: q.difficulty,
      prompt: q.prompt,
      options: options.filter(function(o) { return o.questionId === q.id; }).map(function(o) {
        return { id: o.id, label: o.label, text: o.text, matchTarget: o.matchTarget };
      })
    };
  });
  return { success: true, questions: safe };
}
