/**
 * Database.gs - Manajemen 19 sheet database, CacheService, LockService, Backup & Validasi
 */
var SHEET_SCHEMAS = {
  Users: ['id', 'username', 'email', 'fullName', 'role', 'passwordHash', 'avatarUrl', 'isActive', 'createdAt', 'updatedAt'],
  Students: ['id', 'userId', 'studentCode', 'nis', 'nisn', 'fullName', 'classId', 'gender', 'avatarUrl', 'pinHash', 'createdAt', 'updatedAt'],
  Classes: ['id', 'name', 'gradeLevel', 'homeroomTeacher', 'academicYear', 'createdAt', 'updatedAt'],
  Subjects: ['id', 'code', 'name', 'description', 'colorHex', 'createdAt', 'updatedAt'],
  Documents: ['id', 'fileName', 'fileType', 'fileSize', 'driveFileId', 'subjectId', 'classId', 'uploadedBy', 'rawTextPreview', 'extractedJson', 'reportJson', 'status', 'createdAt', 'updatedAt'],
  Materials: ['id', 'documentId', 'subjectId', 'classId', 'chapter', 'subchapter', 'orderIndex', 'title', 'contentJson', 'isApproved', 'createdAt', 'updatedAt'],
  Competencies: ['id', 'code', 'subjectId', 'classId', 'chapter', 'subchapter', 'title', 'learningObjective', 'indicator', 'createdAt', 'updatedAt'],
  QuestionBank: ['id', 'materialId', 'competencyId', 'subjectId', 'classId', 'chapter', 'subchapter', 'indicator', 'type', 'difficulty', 'prompt', 'correctAnswer', 'explanationJson', 'isApproved', 'createdAt', 'updatedAt'],
  QuestionOptions: ['id', 'questionId', 'label', 'text', 'matchTarget', 'orderIndex', 'isCorrect'],
  Exams: ['id', 'title', 'subjectId', 'classId', 'chapterFilter', 'competencyFilter', 'questionCount', 'scheduledStart', 'scheduledEnd', 'durationMinutes', 'passingGrade', 'maxAttempts', 'shuffleQuestions', 'shuffleOptions', 'showResultToStudent', 'isActive', 'accessCode', 'createdBy', 'createdAt', 'updatedAt'],
  ExamQuestions: ['id', 'examId', 'questionId', 'orderIndex', 'weight'],
  ExamSessions: ['id', 'examId', 'studentId', 'attemptNumber', 'status', 'startedAt', 'serverDeadlineAt', 'submittedAt', 'lastHeartbeatAt', 'questionOrderJson', 'flaggedJson', 'answeredCount', 'submissionToken', 'createdAt', 'updatedAt'],
  Answers: ['id', 'sessionId', 'mode', 'examId', 'studentId', 'questionId', 'competencyId', 'materialId', 'studentAnswer', 'isCorrect', 'scoreAwarded', 'maxScore', 'needsManualReview', 'teacherComment', 'timeSpentSeconds', 'answeredAt'],
  Results: ['id', 'sessionId', 'examId', 'studentId', 'classId', 'subjectId', 'correctCount', 'wrongCount', 'blankCount', 'pendingEssayCount', 'rawScore', 'maxScore', 'finalScore', 'percentage', 'passed', 'durationSeconds', 'gradedBy', 'submittedAt', 'updatedAt'],
  LearningProgress: ['id', 'studentId', 'materialId', 'status', 'isBookmarked', 'repeatCount', 'lastAccessedAt', 'completedAt'],
  Analytics: ['id', 'studentId', 'competencyId', 'materialId', 'totalAttempts', 'correctCount', 'wrongCount', 'blankCount', 'accuracyPercent', 'masteryCategory', 'recommendationText', 'teacherFollowUpNote', 'updatedAt'],
  Cards: ['id', 'studentId', 'examId', 'participantNumber', 'templateStyle', 'cardSize', 'qrPayload', 'issuedAt'],
  ActivityLogs: ['id', 'userId', 'actorName', 'role', 'action', 'targetType', 'targetId', 'details', 'createdAt'],
  Settings: ['id', 'schoolName', 'schoolLogoUrl', 'principalName', 'teacherName', 'academicYear', 'semester', 'defaultPassingGrade', 'defaultDurationMinutes', 'showExamResultsDefault', 'themeAccent', 'appTitle', 'scoringFormula', 'thresholdsJson', 'updatedAt']
};

function initializeDatabase() {
  return createAllSheets();
}

function createAllSheets() {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();
    Object.keys(SHEET_SCHEMAS).forEach(function(name) {
      var sheet = ss.getSheetByName(name);
      var headers = SHEET_SCHEMAS[name];
      if (!sheet) {
        sheet = ss.insertSheet(name);
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.setFrozenRows(1);
      } else if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.setFrozenRows(1);
      }
    });
    clearCache();
    return { success: true, spreadsheetId: ss.getId(), sheetCount: Object.keys(SHEET_SCHEMAS).length };
  } finally {
    lock.releaseLock();
  }
}

function readTable(sheetName) {
  var cache = CacheService.getScriptCache();
  var cacheKey = 'tbl_' + sheetName;
  var cached = cache.get(cacheKey);
  if (cached) {
    return safeJsonParse(cached, []);
  }
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[i][c];
    }
    rows.push(obj);
  }
  try {
    var serialized = JSON.stringify(rows);
    if (serialized.length < 95000) {
      cache.put(cacheKey, serialized, MAD_CONFIG.CACHE_TTL_SECONDS);
    }
  } catch (e) {}
  return rows;
}

function appendRowObject(sheetName, obj) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName(sheetName);
    var headers = SHEET_SCHEMAS[sheetName];
    var row = headers.map(function(h) { return obj[h] !== undefined ? obj[h] : ''; });
    sheet.appendRow(row);
    CacheService.getScriptCache().remove('tbl_' + sheetName);
    return obj;
  } finally {
    lock.releaseLock();
  }
}

function upsertRowObject(sheetName, idField, obj) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName(sheetName);
    var headers = SHEET_SCHEMAS[sheetName];
    var values = sheet.getDataRange().getValues();
    var idIdx = headers.indexOf(idField || 'id');
    var rowValues = headers.map(function(h) { return obj[h] !== undefined ? obj[h] : ''; });
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][idIdx]) === String(obj[idField || 'id'])) {
        sheet.getRange(i + 1, 1, 1, headers.length).setValues([rowValues]);
        CacheService.getScriptCache().remove('tbl_' + sheetName);
        return obj;
      }
    }
    sheet.appendRow(rowValues);
    CacheService.getScriptCache().remove('tbl_' + sheetName);
    return obj;
  } finally {
    lock.releaseLock();
  }
}

function validateDatabase() {
  var ss = getSpreadsheet();
  var issues = [];
  var summary = [];
  Object.keys(SHEET_SCHEMAS).forEach(function(name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      issues.push('Sheet hilang: ' + name);
      summary.push({ name: name, count: 0, valid: false });
      return;
    }
    var rows = readTable(name);
    var seen = {};
    var dup = false;
    rows.forEach(function(r) {
      if (!r.id) issues.push('Baris tanpa ID pada ' + name);
      else if (seen[r.id]) { dup = true; issues.push('Duplikasi ID ' + r.id + ' pada ' + name); }
      seen[r.id] = true;
    });
    summary.push({ name: name, count: rows.length, valid: !dup });
  });
  return { valid: issues.length === 0, issues: issues, tables: summary };
}

function backupDatabase() {
  var snapshot = {};
  Object.keys(SHEET_SCHEMAS).forEach(function(name) {
    snapshot[name] = readTable(name);
  });
  var folder = getDriveFolder();
  var fileName = 'MAD_CBT_Backup_' + nowIso().replace(/[:.]/g, '-') + '.json';
  var file = folder.createFile(fileName, JSON.stringify(snapshot, null, 2), MimeType.PLAIN_TEXT);
  return { fileId: file.getId(), fileName: fileName, createdAt: nowIso() };
}

function restoreDatabase(driveFileId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var file = DriveApp.getFileById(driveFileId);
    var snapshot = JSON.parse(file.getBlob().getDataAsString());
    var ss = getSpreadsheet();
    Object.keys(SHEET_SCHEMAS).forEach(function(name) {
      var sheet = ss.getSheetByName(name);
      if (!sheet || !Array.isArray(snapshot[name])) return;
      var headers = SHEET_SCHEMAS[name];
      sheet.clearContents();
      var matrix = [headers];
      snapshot[name].forEach(function(rowObj) {
        matrix.push(headers.map(function(h) { return rowObj[h] !== undefined ? rowObj[h] : ''; }));
      });
      sheet.getRange(1, 1, matrix.length, headers.length).setValues(matrix);
    });
    clearCache();
    return { restored: true };
  } finally {
    lock.releaseLock();
  }
}

function clearCache() {
  var cache = CacheService.getScriptCache();
  var keys = Object.keys(SHEET_SCHEMAS).map(function(name) { return 'tbl_' + name; });
  cache.removeAll(keys);
  return { cleared: true };
}

function seedDemoData() {
  createAllSheets();
  var now = nowIso();
  if (readTable('Classes').length === 0) {
    upsertRowObject('Classes', 'id', { id: 'cls_4a', name: 'Kelas 4A (SD/MI)', gradeLevel: 4, homeroomTeacher: 'Ibu Hartati, S.Pd.', academicYear: '2026/2027', createdAt: now, updatedAt: now });
    upsertRowObject('Classes', 'id', { id: 'cls_7a', name: 'Kelas 7A (SMP/MTs)', gradeLevel: 7, homeroomTeacher: 'Bapak Ahmad, S.Pd.', academicYear: '2026/2027', createdAt: now, updatedAt: now });
    upsertRowObject('Classes', 'id', { id: 'cls_10a', name: 'Kelas 10A (SMA/MA/SMK)', gradeLevel: 10, homeroomTeacher: 'Ibu Rina, M.Pd.', academicYear: '2026/2027', createdAt: now, updatedAt: now });
  }
  if (readTable('Subjects').length === 0) {
    upsertRowObject('Subjects', 'id', { id: 'subj_mat', code: 'MAT', name: 'Matematika', description: 'Materi dan evaluasi Matematika terstruktur lintas jenjang', colorHex: '#2563EB', createdAt: now, updatedAt: now });
  }
  return { seeded: true };
}
