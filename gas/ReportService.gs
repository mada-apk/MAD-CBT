/**
 * ReportService.gs - Ekspor rekap nilai & laporan CSV/Excel ke Google Drive
 */
function generateReportCsvGas(payload) {
  var results = readTable('Results');
  var students = readTable('Students');
  var header = ['Nama Peserta', 'Kode Peserta', 'Kelas', 'Benar', 'Salah', 'Kosong', 'Nilai Akhir', 'Status'];
  var lines = [header.join(',')];
  results.forEach(function(r) {
    if (payload.examId && r.examId !== payload.examId) return;
    var stu = students.filter(function(s) { return s.id === r.studentId; })[0] || {};
    lines.push([
      '"' + (stu.fullName || r.studentId) + '"',
      stu.studentCode || '',
      r.classId,
      r.correctCount,
      r.wrongCount,
      r.blankCount,
      r.finalScore,
      String(r.passed) === 'true' ? 'Tuntas' : 'Belum Tuntas'
    ].join(','));
  });
  return { success: true, csv: lines.join('\n'), generatedAt: nowIso() };
}
