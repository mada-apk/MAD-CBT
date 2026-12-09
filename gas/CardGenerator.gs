/**
 * CardGenerator.gs - Generator kartu peserta & kartu ujian massal dengan QR payload
 */
function generateCardsGas(payload) {
  var students = readTable('Students');
  if (payload.classId) {
    students = students.filter(function(s) { return s.classId === payload.classId; });
  }
  var cards = students.map(function(s, idx) {
    var card = {
      id: generateId('card'),
      studentId: s.id,
      examId: payload.examId || '',
      participantNumber: 'MAD-' + String(idx + 1).padStart(4, '0'),
      templateStyle: payload.templateStyle || 'modern',
      cardSize: payload.cardSize || 'standard',
      qrPayload: JSON.stringify({ code: s.studentCode, nisn: s.nisn, examId: payload.examId || '' }),
      issuedAt: nowIso()
    };
    upsertRowObject('Cards', 'id', card);
    return card;
  });
  return { success: true, cards: cards };
}
