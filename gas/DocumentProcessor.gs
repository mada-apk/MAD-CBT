/**
 * DocumentProcessor.gs - Upload dokumen ke Google Drive & ekstraksi terstruktur
 * Menggunakan Drive API + Gemini API (opsional via ScriptProperties GEMINI_API_KEY) tanpa mengarang isi.
 */
function processDocumentUploadGas(session, payload) {
  var folder = getDriveFolder();
  var bytes = Utilities.base64Decode(payload.base64Data);
  var blob = Utilities.newBlob(bytes, payload.mimeType, sanitizeInput(payload.fileName, 160));
  var driveFile = folder.createFile(blob);

  var extractedText = '';
  if (payload.mimeType === 'text/plain') {
    extractedText = blob.getDataAsString();
  } else if (typeof Drive !== 'undefined' && Drive.Files) {
    // Konversi sementara ke Google Docs untuk ekstraksi OCR/teks jika Advanced Drive Service diaktifkan
    var tempDoc = Drive.Files.copy({ title: 'TMP_' + payload.fileName }, driveFile.getId(), { ocr: true });
    var doc = DocumentApp.openById(tempDoc.id);
    extractedText = doc.getBody().getText();
    DriveApp.getFileById(tempDoc.id).setTrashed(true);
  }

  var apiKey = getAppProperty('GEMINI_API_KEY', '');
  var report = {
    foundParts: extractedText ? ['Teks dokumen berhasil dibaca (' + extractedText.length + ' karakter)'] : [],
    missingParts: extractedText ? [] : ['Teks belum terbaca otomatis — aktifkan Drive OCR atau Gemini API'],
    needsTeacherVerification: true
  };
  var extractedObj = { rawExcerpt: extractedText.slice(0, 3000), chapter: '', subchapter: '', learningObjectives: [] };

  if (apiKey && extractedText) {
    var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(apiKey);
    var prompt = 'Ekstrak HANYA informasi yang benar-benar ada di dokumen berikut (jangan mengarang). Kembalikan JSON {chapter, subchapter, learningObjectives, summary, missingParts}.\n\n' + extractedText.slice(0, 20000);
    var res = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      }),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() === 200) {
      var body = JSON.parse(res.getContentText());
      var textOut = body.candidates && body.candidates[0] && body.candidates[0].content.parts[0].text;
      if (textOut) extractedObj = safeJsonParse(textOut, extractedObj);
    }
  }

  var now = nowIso();
  var docRecord = {
    id: generateId('doc'),
    fileName: sanitizeInput(payload.fileName, 160),
    fileType: payload.mimeType,
    fileSize: bytes.length,
    driveFileId: driveFile.getId(),
    subjectId: payload.subjectId || '',
    classId: payload.classId || '',
    uploadedBy: session.userId,
    rawTextPreview: extractedText.slice(0, 1500),
    extractedJson: JSON.stringify(extractedObj),
    reportJson: JSON.stringify(report),
    status: 'pending_review',
    createdAt: now,
    updatedAt: now
  };
  appendRowObject('Documents', docRecord);
  return { success: true, document: docRecord };
}
