/**
 * Auth.gs - Autentikasi guru & peserta didik, hashing SHA-256 + salt, dan manajemen token sesi
 */
function claimFirstTeacherAccount(fullName, email, password) {
  var users = readTable('Users');
  var hasAdmin = users.some(function(u) { return u.role === 'admin' || u.role === 'teacher'; });
  if (hasAdmin) {
    return { success: false, error: 'Akun administrator sudah diaktifkan.' };
  }
  if (!password || password.length < 6) {
    return { success: false, error: 'Password minimal 6 karakter.' };
  }
  var now = nowIso();
  var userObj = {
    id: generateId('usr'),
    username: sanitizeInput(email, 100),
    email: sanitizeInput(email, 100),
    fullName: sanitizeInput(fullName, 120),
    role: 'admin',
    passwordHash: hashWithSalt(password),
    avatarUrl: '',
    isActive: true,
    createdAt: now,
    updatedAt: now
  };
  appendRowObject('Users', userObj);
  return createSessionForUser(userObj);
}

function loginUser(identifier, secret, loginMode) {
  var idClean = sanitizeInput(identifier, 120).toLowerCase();
  if (loginMode === 'student') {
    var students = readTable('Students');
    var stu = students.filter(function(s) { return String(s.studentCode).toLowerCase() === idClean; })[0];
    if (!stu) return { success: false, error: 'Kode peserta tidak ditemukan.' };
    if (!verifyHashedSecret(secret, stu.pinHash)) return { success: false, error: 'PIN peserta tidak cocok.' };
    var users = readTable('Users');
    var u = users.filter(function(usr) { return usr.id === stu.userId; })[0];
    return createSessionForUser(u || { id: stu.userId, fullName: stu.fullName, role: 'student' }, stu.id);
  }
  var allUsers = readTable('Users');
  var teacher = allUsers.filter(function(u) {
    return (u.role === 'admin' || u.role === 'teacher') &&
      (String(u.email).toLowerCase() === idClean || String(u.username).toLowerCase() === idClean);
  })[0];
  if (!teacher || !verifyHashedSecret(secret, teacher.passwordHash)) {
    return { success: false, error: 'Email/username atau password tidak valid.' };
  }
  return createSessionForUser(teacher);
}

function createSessionForUser(user, studentId) {
  var token = Utilities.getUuid() + '.' + Utilities.getUuid();
  var cache = CacheService.getScriptCache();
  var session = {
    userId: user.id,
    fullName: user.fullName,
    role: user.role,
    studentId: studentId || ''
  };
  cache.put('sess_' + token, JSON.stringify(session), MAD_CONFIG.SESSION_TTL_HOURS * 3600);
  return { success: true, token: token, user: session };
}

function requireAuthSession(token, allowedRoles) {
  if (!token) throw new Error('Akses ditolak: token sesi kosong.');
  var raw = CacheService.getScriptCache().get('sess_' + token);
  var session = safeJsonParse(raw, null);
  if (!session) throw new Error('Sesi berakhir atau tidak valid.');
  if (allowedRoles && allowedRoles.indexOf(session.role) === -1) {
    throw new Error('Hak akses tidak mencukupi untuk aksi ini.');
  }
  return session;
}
