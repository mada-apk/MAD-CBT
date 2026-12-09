/**
 * Config.gs - Konfigurasi global MAD CBT (Google Apps Script)
 * Menyimpan nama seluruh 19 sheet database, kunci PropertiesService, dan default sistem.
 */
var MAD_CONFIG = {
  APP_NAME: 'MAD CBT – Smart Learning & Examination System',
  CACHE_TTL_SECONDS: 120,
  SESSION_TTL_HOURS: 12,
  MIN_EVIDENCE_COUNT: 2,
  SHEETS: {
    USERS: 'Users',
    STUDENTS: 'Students',
    CLASSES: 'Classes',
    SUBJECTS: 'Subjects',
    DOCUMENTS: 'Documents',
    MATERIALS: 'Materials',
    COMPETENCIES: 'Competencies',
    QUESTION_BANK: 'QuestionBank',
    QUESTION_OPTIONS: 'QuestionOptions',
    EXAMS: 'Exams',
    EXAM_QUESTIONS: 'ExamQuestions',
    EXAM_SESSIONS: 'ExamSessions',
    ANSWERS: 'Answers',
    RESULTS: 'Results',
    LEARNING_PROGRESS: 'LearningProgress',
    ANALYTICS: 'Analytics',
    CARDS: 'Cards',
    ACTIVITY_LOGS: 'ActivityLogs',
    SETTINGS: 'Settings'
  }
};

function getAppProperty(key, fallback) {
  var props = PropertiesService.getScriptProperties();
  var val = props.getProperty(key);
  return val !== null && val !== '' ? val : (fallback || '');
}

function setAppProperty(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, String(value));
}

function getSpreadsheet() {
  var ssId = getAppProperty('SPREADSHEET_ID', '');
  if (ssId) {
    return SpreadsheetApp.openById(ssId);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    setAppProperty('SPREADSHEET_ID', active.getId());
    return active;
  }
  var created = SpreadsheetApp.create('MAD_CBT_Database');
  setAppProperty('SPREADSHEET_ID', created.getId());
  return created;
}

function getDriveFolder() {
  var folderId = getAppProperty('DRIVE_FOLDER_ID', '');
  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (e) {}
  }
  var folder = DriveApp.createFolder('MAD_CBT_Documents');
  setAppProperty('DRIVE_FOLDER_ID', folder.getId());
  return folder;
}
