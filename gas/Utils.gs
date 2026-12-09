/**
 * Utils.gs - Utilitas umum, sanitasi input, UUID, JSON helper, dan hashing SHA-256 + salt
 */
function generateId(prefix) {
  return (prefix || 'id') + '_' + Utilities.getUuid().slice(0, 8);
}

function nowIso() {
  return new Date().toISOString();
}

function sanitizeInput(str, maxLen) {
  if (str === null || str === undefined) return '';
  var cleaned = String(str).replace(/[<>]/g, '').trim();
  return maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function hashWithSalt(secret, salt) {
  var actualSalt = salt || Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    actualSalt + ':' + String(secret),
    Utilities.Charset.UTF_8
  );
  var hex = raw.map(function(b) {
    var v = b < 0 ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
  return actualSalt + ':' + hex;
}

function verifyHashedSecret(secret, stored) {
  if (!stored || stored.indexOf(':') === -1) return false;
  var salt = stored.split(':')[0];
  return hashWithSalt(secret, salt) === stored;
}

function safeJsonParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch (e) {
    return fallback;
  }
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
