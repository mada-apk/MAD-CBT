/**
 * RealtimeService.gs - Polling status peserta ujian secara berkala (menampilkan timestamp pembaruan terakhir)
 */
function getLiveMonitoringGas(examId, classId) {
  var students = readTable('Students');
  if (classId) students = students.filter(function(s) { return s.classId === classId; });
  var sessions = readTable('ExamSessions').filter(function(s) { return !examId || s.examId === examId; });
  var rows = students.map(function(stu) {
    var sess = sessions.filter(function(s) { return s.studentId === stu.id; }).slice(-1)[0];
    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      fullName: stu.fullName,
      classId: stu.classId,
      status: sess ? sess.status : 'not_started',
      answeredCount: sess ? Number(sess.answeredCount || 0) : 0,
      lastHeartbeatAt: sess ? sess.lastHeartbeatAt : ''
    };
  });
  return {
    success: true,
    polledAt: nowIso(),
    note: 'Pembaruan melalui polling berkala Google Apps Script.',
    participants: rows
  };
}
