/**
 * AnalyticsService.gs - Analisis kesulitan belajar berbasis bukti jawaban nyata
 * Membedakan "Belum Cukup Bukti" vs "Perlu Bimbingan" agar tidak mendiagnosis berdasarkan dugaan.
 */
function recalculateStudentAnalyticsGas(studentId) {
  var answers = readTable('Answers').filter(function(a) {
    return a.studentId === studentId && String(a.needsManualReview) !== 'true';
  });
  var groups = {};
  answers.forEach(function(a) {
    var k = a.competencyId + '::' + a.materialId;
    if (!groups[k]) groups[k] = [];
    groups[k].push(a);
  });
  Object.keys(groups).forEach(function(k) {
    var parts = k.split('::');
    var list = groups[k];
    var total = list.length;
    var correct = list.filter(function(x) { return String(x.isCorrect) === 'true'; }).length;
    var acc = total > 0 ? Math.round((correct / total) * 100) : 0;
    var cat = total < MAD_CONFIG.MIN_EVIDENCE_COUNT ? 'Belum Cukup Bukti'
      : acc >= 85 ? 'Sangat Baik'
      : acc >= 75 ? 'Baik'
      : acc >= 60 ? 'Cukup'
      : 'Perlu Bimbingan';
    upsertRowObject('Analytics', 'id', {
      id: studentId + '_' + parts[0],
      studentId: studentId,
      competencyId: parts[0],
      materialId: parts[1],
      totalAttempts: total,
      correctCount: correct,
      wrongCount: total - correct,
      blankCount: 0,
      accuracyPercent: acc,
      masteryCategory: cat,
      recommendationText: cat === 'Belum Cukup Bukti'
        ? 'Bukti jawaban belum mencukupi (' + total + ' soal). Kerjakan latihan minimal ' + MAD_CONFIG.MIN_EVIDENCE_COUNT + ' soal.'
        : 'Ketepatan ' + acc + '% (' + cat + ').',
      teacherFollowUpNote: '',
      updatedAt: nowIso()
    });
  });
}

function getStudentAnalyticsGas(studentId) {
  return { success: true, analytics: readTable('Analytics').filter(function(a) { return a.studentId === studentId; }) };
}

function getClassDiagnosticGas(classId, subjectId) {
  var analytics = readTable('Analytics');
  return { success: true, classId: classId || 'all', subjectId: subjectId || 'all', records: analytics };
}
