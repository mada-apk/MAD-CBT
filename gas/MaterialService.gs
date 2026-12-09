/**
 * MaterialService.gs - Manajemen materi pembelajaran & progres belajar peserta didik
 */
function listMaterialsGas(session, filter) {
  var rows = readTable('Materials');
  if (session.role === 'student') {
    rows = rows.filter(function(m) { return m.isApproved === true || String(m.isApproved) === 'true'; });
  }
  if (filter && filter.subjectId) {
    rows = rows.filter(function(m) { return m.subjectId === filter.subjectId; });
  }
  if (filter && filter.classId) {
    rows = rows.filter(function(m) { return m.classId === filter.classId; });
  }
  return { success: true, materials: rows };
}

function getStudentDashboardData(studentId) {
  var materials = readTable('Materials').filter(function(m) { return String(m.isApproved) === 'true'; });
  var progress = readTable('LearningProgress').filter(function(p) { return p.studentId === studentId; });
  var results = readTable('Results').filter(function(r) { return r.studentId === studentId; });
  var analytics = readTable('Analytics').filter(function(a) { return a.studentId === studentId; });
  return {
    success: true,
    materialsCount: materials.length,
    completedMaterials: progress.filter(function(p) { return p.status === 'completed'; }).length,
    recentResults: results.slice(-5),
    analytics: analytics
  };
}

function getTeacherDashboardData() {
  return {
    success: true,
    totalStudents: readTable('Students').length,
    totalClasses: readTable('Classes').length,
    totalSubjects: readTable('Subjects').length,
    totalMaterials: readTable('Materials').length,
    totalQuestions: readTable('QuestionBank').length,
    activeExams: readTable('Exams').filter(function(e) { return String(e.isActive) === 'true'; }).length
  };
}
