/**
 * Code.gs - Entry point Google Apps Script Web App (doGet & API Router)
 */
function doGet(e) {
  createAllSheets();
  var page = (e && e.parameter && e.parameter.page) ? e.parameter.page : 'Index';
  var allowed = ['Index', 'Login', 'DashboardGuru', 'DashboardSiswa', 'Materi', 'Latihan', 'Ujian', 'Hasil'];
  var target = allowed.indexOf(page) >= 0 ? page : 'Index';
  var tmpl = HtmlService.createTemplateFromFile(target);
  tmpl.appName = MAD_CONFIG.APP_NAME;
  return tmpl.evaluate()
    .setTitle(MAD_CONFIG.APP_NAME)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function apiDispatch(token, action, payload) {
  try {
    if (action === 'getBootstrapStatus') {
      var users = readTable('Users');
      var hasAdmin = users.some(function(u) { return u.role === 'admin' || u.role === 'teacher'; });
      return { success: true, needsAdminSetup: !hasAdmin };
    }
    if (action === 'claimAdmin') {
      return claimFirstTeacherAccount(payload.fullName, payload.email, payload.password);
    }
    if (action === 'login') {
      return loginUser(payload.identifier, payload.secret, payload.loginMode);
    }

    var session = requireAuthSession(token);
    switch (action) {
      case 'getDashboardSummary':
        return session.role === 'student'
          ? getStudentDashboardData(session.studentId)
          : getTeacherDashboardData(session);
      case 'uploadDocument':
        requireAuthSession(token, ['admin', 'teacher']);
        return processDocumentUploadGas(session, payload);
      case 'getMaterials':
        return listMaterialsGas(session, payload);
      case 'saveQuestion':
        requireAuthSession(token, ['admin', 'teacher']);
        return saveQuestionGas(session, payload);
      case 'startPractice':
        return startPracticeGas(session, payload);
      case 'startExam':
        return startExamSessionGas(session, payload.examId);
      case 'saveExamAnswer':
        return saveExamAnswerGas(session, payload);
      case 'submitExam':
        return submitExamGas(session, payload.sessionId, payload.submissionToken);
      case 'getLiveMonitoring':
        requireAuthSession(token, ['admin', 'teacher']);
        return getLiveMonitoringGas(payload.examId, payload.classId);
      case 'getAnalytics':
        return session.role === 'student'
          ? getStudentAnalyticsGas(session.studentId)
          : getClassDiagnosticGas(payload.classId, payload.subjectId);
      case 'generateCards':
        requireAuthSession(token, ['admin', 'teacher']);
        return generateCardsGas(payload);
      case 'exportReport':
        requireAuthSession(token, ['admin', 'teacher']);
        return generateReportCsvGas(payload);
      default:
        return { success: false, error: 'Action tidak dikenal: ' + action };
    }
  } catch (err) {
    return { success: false, error: err.message || String(err) };
  }
}

/**
 * Fungsi pembantu untuk membuat akun Guru / Admin pertama dari editor Apps Script.
 * Atur ADMIN_NAME, ADMIN_EMAIL, dan ADMIN_PASSWORD di Project Settings -> Script Properties,
 * atau isi parameternya saat memanggil fungsi ini.
 */
function buatAdminAwal(fullName, email, password) {
  createAllSheets();
  var nameVal = fullName || getAppProperty('ADMIN_NAME', 'Administrator MAD CBT');
  var emailVal = email || getAppProperty('ADMIN_EMAIL', '');
  var passVal = password || getAppProperty('ADMIN_PASSWORD', '');
  if (!emailVal || !passVal || String(passVal).length < 6) {
    var msg = 'Isi Script Properties ADMIN_EMAIL dan ADMIN_PASSWORD (min. 6 karakter), atau gunakan formulir Aktivasi Awal di halaman Web App.';
    Logger.log(msg);
    return { success: false, error: msg };
  }
  var result = claimFirstTeacherAccount(nameVal, emailVal, passVal);
  Logger.log(JSON.stringify(result));
  return result;
}
