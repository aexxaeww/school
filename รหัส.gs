// --- GLOBAL CONFIGURATION ---
const SPREADSHEET_ID = '1PFFyb53pRZt28vIynSqx1s2J05iAjPpQGPzyjjjJzP4'; // ระบุ ID ของ Google Sheet ของคุณที่นี่
const PDF_DESTINATION_FOLDER_ID = '1Nrzn-sjqrXN0YXPWXLbgfYhPATX50Xy0'; // ID ของ Google Drive Folder ที่จะเก็บไฟล์ PDF


const SHEET_CONFIG = {
  users: { name: 'Users', headers: ['id', 'username', 'password', 'role', 'teacherId', 'displayName', 'email', 'gradeLevels', 'shopDutyDays', 'photoUrl'] },
  teachers: { name: 'Teachers', headers: ['id', 'code', 'name', 'primaryLearningAreaId', 'gradeLevels', 'shopDutyDays'] },
  learningAreas: { name: 'LearningAreas', headers: ['id', 'name'] },
  subjects: { name: 'Subjects', headers: ['id', 'code', 'name', 'learningAreaId', 'level'] },
  classrooms: { name: 'Classrooms', headers: ['id', 'code', 'name', 'homeroomTeacherId'] },
  schedules: { name: 'Schedules', headers: ['id', 'teacherId', 'day', 'period', 'subjectId', 'classroomId'] },
  substitutions: { name: 'Substitutions', headers: ['id', 'absentTeacherId', 'substituteTeacherId', 'date', 'period', 'subjectId', 'classroomId', 'reason', 'timestamp'] },
  leaves: { name: 'Leaves', headers: ['id', 'teacherId', 'leaveDate', 'reason', 'status', 'timestamp', 'leaveType', 'contactPhone', 'contactAddress', 'leavePeriod'] },
  notifications: { name: 'Notifications', headers: ['id', 'userId', 'message', 'timestamp', 'isRead'] },
  lineMessages: { name: 'LineMessages', headers: ['id', 'lineUserId', 'lineDisplayName', 'message', 'timestamp'] },
  lineBindings: { name: 'LineBindings', headers: ['id', 'lineUserId', 'lineDisplayName', 'teacherId', 'linkedAt'] },
  swapRequests: { name: 'SwapRequests', headers: ['id', 'requesterTeacherId', 'requesterDay', 'requesterPeriod', 'requesterSubjectId', 'requesterClassroomId', 'targetTeacherId', 'targetDay', 'targetPeriod', 'targetSubjectId', 'targetClassroomId', 'status', 'timestamp', 'respondedAt'] },
  settings: { name: 'Settings', headers: ['key', 'value'] }
};

// --- SECURITY, SESSION, HASHING & LOCKING HELPERS ---
const SESSION_TTL_SECONDS = 21600; // 6 ชั่วโมง

function getPasswordSalt_() {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty('PASSWORD_SALT');
  if (!salt) {
    salt = Utilities.getUuid();
    props.setProperty('PASSWORD_SALT', salt);
  }
  return salt;
}

function hashPassword_(plainPassword) {
  const raw = getPasswordSalt_() + String(plainPassword || '');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  const hex = digest.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
  return 'sha256$' + hex;
}

function verifyPassword_(inputPassword, storedPassword) {
  const input = String(inputPassword || '').trim();
  const stored = String(storedPassword !== undefined && storedPassword !== null ? storedPassword : '').trim();
  if (!stored) return { valid: false, needsUpgrade: false };
  if (stored.indexOf('sha256$') === 0) {
    return { valid: hashPassword_(input) === stored, needsUpgrade: false };
  }
  // รองรับรหัสผ่านเดิมที่ยังไม่ได้เข้ารหัส และอัปเกรดเป็น SHA-256 อัตโนมัติเมื่อเข้าสู่ระบบสำเร็จ
  return { valid: stored === input, needsUpgrade: stored === input };
}

function sanitizeUser_(user) {
  if (!user) return null;
  const clean = Object.assign({}, user);
  delete clean.password;
  return clean;
}

function createSession_(user) {
  const token = Utilities.getUuid();
  const sessionData = {
    id: user.id,
    username: user.username,
    role: user.role,
    teacherId: user.teacherId || '',
    displayName: user.displayName || user.username
  };
  CacheService.getScriptCache().put('sess_' + token, JSON.stringify(sessionData), SESSION_TTL_SECONDS);
  return token;
}

function getSession_(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const raw = cache.get('sess_' + token);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    cache.put('sess_' + token, raw, SESSION_TTL_SECONDS);
    return session;
  } catch (e) {
    return null;
  }
}

function requireAuth_(token, allowedRoles) {
  const session = getSession_(token);
  if (!session) {
    return {
      ok: false,
      response: { status: 'error', authError: true, message: 'เซสชันหมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่' }
    };
  }
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(session.role)) {
    return {
      ok: false,
      response: { status: 'error', message: 'คุณไม่มีสิทธิ์ดำเนินการในส่วนนี้' }
    };
  }
  return { ok: true, session: session };
}

function logoutSession(token) {
  if (token) {
    CacheService.getScriptCache().remove('sess_' + token);
  }
  return { status: 'success' };
}

function withScriptLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function getSpreadsheet_() {
  const propId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  const targetId = propId || SPREADSHEET_ID;
  try {
    return targetId ? SpreadsheetApp.openById(targetId) : SpreadsheetApp.getActiveSpreadsheet();
  } catch (err) {
    return SpreadsheetApp.getActiveSpreadsheet();
  }
}

function escapeEmailHtml_(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStyledEmailHtml_(opts) {
  const headerColor = opts.headerColor || '#0f4c5c';
  const badgeHtml = opts.badgeText
    ? `<div style="margin-bottom:16px;"><span style="display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:bold;background:${opts.badgeBg || '#e0f2fe'};color:${opts.badgeColor || '#0369a1'};">${escapeEmailHtml_(opts.badgeText)}</span></div>`
    : '';
  const rowsHtml = (opts.rows || []).map((r, i) => `
    <tr>
      <td style="padding:10px 12px;font-size:13px;color:#64748b;width:36%;border-bottom:1px solid #f1f5f9;vertical-align:top;">${escapeEmailHtml_(r.label)}</td>
      <td style="padding:10px 12px;font-size:14px;color:#1e293b;font-weight:600;border-bottom:1px solid #f1f5f9;vertical-align:top;">${escapeEmailHtml_(r.value)}</td>
    </tr>
  `).join('');
  const ctaHtml = opts.ctaUrl
    ? `<div style="margin-top:22px;text-align:center;"><a href="${escapeEmailHtml_(opts.ctaUrl)}" style="display:inline-block;padding:11px 24px;background:${headerColor};color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:bold;">${escapeEmailHtml_(opts.ctaText || 'เปิดระบบจัดครูสอนแทน')}</a></div>`
    : '';

  return `
    <div style="background:#f1f5f9;padding:24px 12px;font-family:'Sarabun',Tahoma,Arial,sans-serif;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(15,23,42,0.06);">
        <div style="background:${headerColor};padding:20px 24px;color:#ffffff;">
          <div style="font-size:18px;font-weight:bold;margin:0;">${escapeEmailHtml_(opts.title || 'ระบบจัดครูสอนแทน')}</div>
          ${opts.subtitle ? `<div style="font-size:13px;color:#e2e8f0;margin-top:4px;">${escapeEmailHtml_(opts.subtitle)}</div>` : ''}
        </div>
        <div style="padding:22px 24px;">
          ${badgeHtml}
          ${opts.intro ? `<p style="margin:0 0 16px;font-size:14px;color:#334155;line-height:1.6;">${escapeEmailHtml_(opts.intro)}</p>` : ''}
          <table style="width:100%;border-collapse:collapse;background:#f8fafc;border-radius:8px;overflow:hidden;">
            ${rowsHtml}
          </table>
          ${ctaHtml}
        </div>
        <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;color:#94a3b8;">
          ระบบจัดครูสอนแทนอัตโนมัติ • อีเมลนี้ส่งโดยระบบ กรุณาอย่าตอบกลับ
        </div>
      </div>
    </div>
  `;
}

// --- LINE MESSAGING API CONFIGURATION ---
// ต้องตั้งค่า 2 ค่านี้ใน Project Settings > Script Properties (ห้ามฝังเป็นข้อความตรงๆ ในโค้ดเพื่อความปลอดภัย):
//   LINE_CHANNEL_ACCESS_TOKEN = Channel access token จาก LINE Developers Console (Messaging API channel)
//   LINE_CHANNEL_SECRET       = Channel secret ของ channel เดียวกัน (ใช้ตรวจสอบ webhook ว่ามาจาก LINE จริง)
function getLineChannelAccessToken() {
  return PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN') || '';
}
function getLineChannelSecret() {
  return PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_SECRET') || '';
}


// --- WEB APP ENTRY POINT ---
function doGet(e) {
  // เข้าถึงผ่านลิงก์ปุ่มจากข้อความ LINE เพื่อกรอกรายละเอียดเพิ่มเติม (เหตุผล/เบอร์โทร) ของรายการลานั้นๆ
  if (e && e.parameter && e.parameter.editLeave) {
    Logger.log('doGet ได้รับ editLeave = "' + e.parameter.editLeave + '"');
    const template = HtmlService.createTemplateFromFile('QuickEditLeave');
    template.leaveId = e.parameter.editLeave;
    return template.evaluate()
      .setTitle('กรอกรายละเอียดเพิ่มเติมการลา')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return HtmlService.createTemplateFromFile('index').evaluate()
    .setTitle('ระบบจัดครูสอนแทน')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ตอบกลับข้อความใน LINE โดยตรง (ใช้ replyToken จาก event ที่รับเข้ามา - ไม่กินโควต้าการส่งเหมือน push/broadcast)
function replyLineMessage(replyToken, text) {
  replyLineMessages(replyToken, [{ type: 'text', text: text }]);
}

// เวอร์ชันรับข้อความหลายก้อนพร้อมกัน (เช่น ข้อความตัวหนังสือ + Template ปุ่ม) สูงสุด 5 ก้อนต่อการตอบกลับ 1 ครั้งตามข้อจำกัดของ LINE
function replyLineMessages(replyToken, messages) {
  if (!replyToken || !messages || messages.length === 0) return;
  try {
    const token = getLineChannelAccessToken();
    if (!token) return;
    const response = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + token },
      payload: JSON.stringify({ replyToken: replyToken, messages: messages.slice(0, 5) }),
      muteHttpExceptions: true
    });
    const code = response.getResponseCode();
    if (code !== 200) {
      Logger.log('replyLineMessages ส่งไม่สำเร็จ (' + code + '): ' + response.getContentText());
    }
  } catch (error) {
    Logger.log('replyLineMessages error: ' + error.toString());
  }
}

// สร้างข้อความ Template แบบมีปุ่ม ลิงก์ไปหน้ากรอกรายละเอียดเพิ่มเติมของรายการลานั้นๆ
function buildLeaveDetailsButtonMessage(leaveId) {
  const webAppUrl = ScriptApp.getService().getUrl();
  const editUrl = `${webAppUrl}?editLeave=${leaveId}`;
  Logger.log('สร้างปุ่มด้วย leaveId = "' + leaveId + '" URL = ' + editUrl);
  return {
    type: 'template',
    altText: 'กดเพื่อกรอกรายละเอียดเพิ่มเติม (เหตุผล/เบอร์โทรติดต่อ)',
    template: {
      type: 'buttons',
      text: 'ต้องการระบุเหตุผลหรือเบอร์โทรติดต่อระหว่างลาเพิ่มเติมไหม?',
      actions: [
        { type: 'uri', label: 'กรอกเพิ่มเติม', uri: editUrl }
      ]
    }
  };
}

// ดึงข้อมูลการลา 1 รายการตาม ID (ใช้สำหรับหน้ากรอกรายละเอียดเพิ่มเติมที่เปิดจากปุ่มใน LINE)
// ทำความสะอาด leaveId ที่รับมาจาก URL (ตัด %22/เครื่องหมายคำพูดที่อาจติดมา โดยไม่กระทบตัวเลขในไอดี)
function cleanLeaveIdParam(rawId) {
  let cleanId = (rawId || '').toString().trim();
  try { cleanId = decodeURIComponent(cleanId); } catch (decodeErr) { /* ถ้า decode ไม่ได้ ใช้ค่าเดิม */ }
  return cleanId.replace(/%22/g, '').replace(/["']/g, '').trim();
}

function getLeaveById(leaveId) {
  try {
    let cleanId = cleanLeaveIdParam(leaveId);
    Logger.log('getLeaveById เรียกด้วย leaveId (หลังทำความสะอาด) = "' + cleanId + '"');
    let ss;
    try {
      ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    } catch (err) {
      ss = SpreadsheetApp.getActiveSpreadsheet();
    }
    const sheet = getSheet(ss, SHEET_CONFIG.leaves.name);
    const allLeaves = sheetDataToObjectArray(sheet, SHEET_CONFIG.leaves.headers);
    Logger.log('จำนวนรายการลาทั้งหมดในชีต: ' + allLeaves.length + ' | รายการ id ทั้งหมด: ' + allLeaves.map(l => l.id).join(', '));
    const leave = allLeaves.find(l => (l.id || '').toString().trim().toLowerCase() === cleanId.toLowerCase());
    if (!leave) return { status: 'error', message: 'ไม่พบรายการลานี้ในระบบ (ค้นหาด้วย: ' + cleanId + ')' };
    const teacherName = getTeacherName(ss, leave.teacherId) || '-';
    return { status: 'success', data: { ...leave, teacherName: teacherName } };
  } catch (error) {
    return { status: 'error', message: error.toString() };
  }
}

// อัปเดตรายละเอียดเพิ่มเติม (เหตุผล/เบอร์โทร/ที่อยู่ติดต่อ) ของรายการลาที่มีอยู่แล้ว
// ใช้สำหรับกรณีที่ระบบสร้างรายการลาแบบเร่งด่วนจากข้อความ LINE ไปก่อน แล้วผู้ลามากรอกรายละเอียดเพิ่มทีหลัง
function updateLeaveDetails(leaveId, updates) {
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const cleanId = cleanLeaveIdParam(leaveId);
      const sheet = getSheet(ss, SHEET_CONFIG.leaves.name);
      const headers = SHEET_CONFIG.leaves.headers;
      const data = sheet.getDataRange().getValues();
      const idIndex = headers.indexOf('id');

      for (let i = 1; i < data.length; i++) {
        if ((data[i][idIndex] || '').toString().trim().toLowerCase() === cleanId.toLowerCase()) {
          if (updates.reason !== undefined) sheet.getRange(i + 1, headers.indexOf('reason') + 1).setValue(updates.reason);
          if (updates.contactPhone !== undefined) sheet.getRange(i + 1, headers.indexOf('contactPhone') + 1).setValue(updates.contactPhone);
          if (updates.contactAddress !== undefined) sheet.getRange(i + 1, headers.indexOf('contactAddress') + 1).setValue(updates.contactAddress);
          return { status: 'success', message: 'บันทึกรายละเอียดเพิ่มเติมเรียบร้อยแล้ว' };
        }
      }
      return { status: 'error', message: 'ไม่พบรายการลานี้ในระบบ' };
    });
  } catch (error) {
    return { status: 'error', message: error.toString() };
  }
}

// วันที่ปัจจุบันตามเขตเวลากรุงเทพฯ ในรูปแบบ YYYY-MM-DD
function getTodayDateStringBangkok() {
  return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
}

// ตีความข้อความ LINE ว่าเป็นการแจ้งลาหรือไม่ - ถ้าใช่ คืนค่า {teacherId, teacherName, leaveType, leavePeriod}
// ถ้าไม่ใช่ข้อความแจ้งลา หรือไม่พบชื่อครูที่ตรงกับข้อความ จะคืนค่า null (ปล่อยให้เป็นแค่ข้อความธรรมดา)
function tryParseLeaveFromLineMessage(text, boundTeacher) {
  const cleaned = (text || '').trim();
  if (!cleaned) return null;

  // ต้องมีคำที่บ่งชี้ว่าเป็นการแจ้งลาก่อน ถึงจะลองประมวลผลต่อ (กันไม่ให้ข้อความทั่วไปถูกตีความผิด)
  const hasLeaveKeyword = /ลา\s*(ป่วย|กิจ|คลอด)|ขอลา|ขออนุญาตลา|ไปราชการ/.test(cleaned);
  if (!hasLeaveKeyword) return null;

  // หาประเภทการลา (เช็คคำเฉพาะเจาะจงก่อนเสมอ กันจับคำว่า "กิจ" ผิดจาก "ป่วย" ที่มีคำว่า "กิจ" ปนอยู่ในประโยคอื่น)
  let leaveType = '';
  if (/ลาป่วย|ป่วย/.test(cleaned)) leaveType = 'ป่วย';
  else if (/ลากิจส่วนตัว|ลากิจ|กิจส่วนตัว/.test(cleaned)) leaveType = 'กิจส่วนตัว';
  else if (/ลาคลอดบุตร|ลาคลอด|คลอดบุตร/.test(cleaned)) leaveType = 'คลอดบุตร';
  else if (/ไปราชการ/.test(cleaned)) leaveType = 'ไปราชการ';
  if (!leaveType) return null;

  // หาช่วงเวลาที่ลา (ค่าเริ่มต้นคือเต็มวัน ถ้าไม่ได้ระบุครึ่งวัน)
  let leavePeriod = 'full';
  if (/ครึ่งวันเช้า|ครึ่งเช้า/.test(cleaned)) leavePeriod = 'morning';
  else if (/ครึ่งวันบ่าย|ครึ่งบ่าย/.test(cleaned)) leavePeriod = 'afternoon';

  // หาช่วงวันที่ลา (รองรับ วว/ดด/ปปปป-วว/ดด/ปปปป, วว/ดด/ปปปป, หรือคำว่า "พรุ่งนี้" / "วันนี้")
  const toGregorian = (d, m, buddhistYear) => {
    const year = parseInt(buddhistYear, 10) - 543;
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  };
  let startDateStr, endDateStr;
  const rangeMatch = cleaned.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(?:-|–|ถึง|to)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (rangeMatch) {
    startDateStr = toGregorian(rangeMatch[1], rangeMatch[2], rangeMatch[3]);
    endDateStr = toGregorian(rangeMatch[4], rangeMatch[5], rangeMatch[6]);
  } else {
    const singleMatch = cleaned.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (singleMatch) {
      startDateStr = endDateStr = toGregorian(singleMatch[1], singleMatch[2], singleMatch[3]);
    } else if (/พรุ่งนี้/.test(cleaned)) {
      const tomorrow = new Date(Date.now() + 86400000);
      startDateStr = endDateStr = Utilities.formatDate(tomorrow, 'Asia/Bangkok', 'yyyy-MM-dd');
    } else {
      startDateStr = endDateStr = getTodayDateStringBangkok();
    }
  }

  // ถ้าผูกบัญชี LINE OA แล้ว ใช้ตัวตนครูที่ผูกไว้ได้ทันทีโดยไม่ต้องพิมพ์ชื่อกำกับ
  if (boundTeacher && boundTeacher.id) {
    return {
      teacherId: boundTeacher.id,
      teacherName: boundTeacher.name || 'ครู',
      leaveType: leaveType,
      leavePeriod: leavePeriod,
      startDate: startDateStr,
      endDate: endDateStr
    };
  }

  // หาชื่อครูที่ปรากฏอยู่ในข้อความ โดยเทียบกับชื่อครูทุกคนในระบบ
  const ss = getSpreadsheet_();
  const teacherSheet = getSheet(ss, SHEET_CONFIG.teachers.name);
  const allTeachers = sheetDataToObjectArray(teacherSheet, SHEET_CONFIG.teachers.headers);

  // เรียงชื่อที่ยาวที่สุดก่อน กันกรณีชื่อสั้นบางคนไปพ้องกับส่วนหนึ่งของชื่อคนอื่นที่ยาวกว่า
  const sortedTeachers = allTeachers.slice().sort((a, b) => (b.name || '').length - (a.name || '').length);

  let matchedTeacher = null;
  for (const t of sortedTeachers) {
    if (t.name && cleaned.includes(t.name.trim())) {
      matchedTeacher = t;
      break;
    }
  }
  if (!matchedTeacher) {
    for (const t of sortedTeachers) {
      const shortName = (t.name || '').replace(/^(นางสาว|นาง|นาย)/, '').trim();
      if (shortName && cleaned.includes(shortName)) {
        matchedTeacher = t;
        break;
      }
    }
  }
  if (!matchedTeacher) return null;

  return {
    teacherId: matchedTeacher.id,
    teacherName: matchedTeacher.name,
    leaveType: leaveType,
    leavePeriod: leavePeriod,
    startDate: startDateStr,
    endDate: endDateStr
  };
}

// --- SWAP CLASS REQUEST FUNCTIONS (หาคู่แลกคาบสอน) ---
function createSwapRequest(data, token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth.response;

  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.swapRequests.name);
      ensureHeaders(sheet, SHEET_CONFIG.swapRequests.headers);

      const requesterTeacherId = auth.session.role === 'teacher'
        ? (auth.session.teacherId || data.requesterTeacherId)
        : data.requesterTeacherId;

      const requestData = {
        id: generateUniqueId('SW'),
        requesterTeacherId: requesterTeacherId,
        requesterDay: data.requesterDay,
        requesterPeriod: data.requesterPeriod,
        requesterSubjectId: data.requesterSubjectId,
        requesterClassroomId: data.requesterClassroomId,
        targetTeacherId: data.targetTeacherId,
        targetDay: data.targetDay,
        targetPeriod: data.targetPeriod,
        targetSubjectId: data.targetSubjectId,
        targetClassroomId: data.targetClassroomId,
        status: 'pending',
        timestamp: new Date().toISOString(),
        respondedAt: ''
      };
      sheet.appendRow(objectToSheetRow(requestData, SHEET_CONFIG.swapRequests.headers));

      // แจ้งเตือนในระบบ + LINE ไปยังครูปลายทาง
      const usersSheet = getSheet(ss, SHEET_CONFIG.users.name);
      const allUsers = sheetDataToObjectArray(usersSheet, SHEET_CONFIG.users.headers);
      const targetUser = allUsers.find(u => u.teacherId === data.targetTeacherId);
      const requesterName = getTeacherName(ss, requesterTeacherId) || 'ครู';
      const targetName = getTeacherName(ss, data.targetTeacherId) || 'ครู';

      if (targetUser) {
        const notifSheet = getSheet(ss, SHEET_CONFIG.notifications.name);
        ensureHeaders(notifSheet, SHEET_CONFIG.notifications.headers);
        const message = `${requesterName} ขอแลกคาบกับคุณ (วัน${getThaiDayName(data.requesterDay)} คาบ ${data.requesterPeriod} แลกกับ วัน${getThaiDayName(data.targetDay)} คาบ ${data.targetPeriod})`;
        notifSheet.appendRow([generateUniqueId('N'), targetUser.id, message, new Date().toISOString(), false]);

        if (targetUser.email) {
          try {
            const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
            const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);
            const reqSubj = subjects.find(s => s.id === data.requesterSubjectId);
            const tgtSubj = subjects.find(s => s.id === data.targetSubjectId);
            const reqCls = classrooms.find(c => c.id === data.requesterClassroomId);
            const tgtCls = classrooms.find(c => c.id === data.targetClassroomId);
            const webUrl = getSettings().webAppUrl || ScriptApp.getService().getUrl() || '';

            MailApp.sendEmail({
              to: targetUser.email,
              subject: `คำขอแลกคาบสอนจาก ครู${requesterName}`,
              htmlBody: buildStyledEmailHtml_({
                title: '🔄 คำขอแลกคาบสอนใหม่',
                subtitle: `เรียน ครู${targetName}`,
                headerColor: '#0f4c5c',
                badgeText: 'รอการยืนยันจากคุณ',
                badgeBg: '#fef3c7',
                badgeColor: '#b45309',
                intro: `ครู${requesterName} ได้ส่งคำขอแลกคาบสอนกับคุณ กรุณาเข้าสู่ระบบเพื่อกดยืนยันหรือปฏิเสธคำขอ`,
                rows: [
                  { label: 'ผู้ขอแลก', value: `ครู${requesterName}` },
                  { label: `คาบของครู${requesterName}`, value: `วัน${getThaiDayName(data.requesterDay)} คาบ ${data.requesterPeriod} • ${reqSubj ? reqSubj.name : '-'} (${reqCls ? reqCls.name : '-'})` },
                  { label: 'คาบของคุณที่ขอแลก', value: `วัน${getThaiDayName(data.targetDay)} คาบ ${data.targetPeriod} • ${tgtSubj ? tgtSubj.name : '-'} (${tgtCls ? tgtCls.name : '-'})` }
                ],
                ctaText: 'เปิดระบบเพื่อตอบรับคำขอ',
                ctaUrl: webUrl
              })
            });
          } catch (mailErr) {
            Logger.log('Swap request email error: ' + mailErr.message);
          }
        }
      }

      return { status: 'success', message: 'ส่งคำขอแลกคาบเรียบร้อยแล้ว', data: requestData };
    });
  } catch (error) {
    Logger.log('createSwapRequest error: ' + error.toString());
    return { status: 'error', message: 'ไม่สามารถส่งคำขอแลกคาบได้: ' + error.message };
  }
}

function respondToSwapRequest(requestId, accept, token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth.response;

  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.swapRequests.name);
      const headers = SHEET_CONFIG.swapRequests.headers;
      const allRequests = sheetDataToObjectArray(sheet, headers);
      const rowIndex = allRequests.findIndex(r => r.id === requestId);
      if (rowIndex === -1) {
        return { status: 'error', message: 'ไม่พบคำขอแลกคาบนี้' };
      }
      const requestData = allRequests[rowIndex];
      if (auth.session.role === 'teacher' && requestData.targetTeacherId !== auth.session.teacherId) {
        return { status: 'error', message: 'คุณไม่มีสิทธิ์ตอบกลับคำขอแลกคาบของผู้อื่น' };
      }
      requestData.status = accept ? 'accepted' : 'rejected';
      requestData.respondedAt = new Date().toISOString();
      sheet.getRange(rowIndex + 2, 1, 1, headers.length).setValues([objectToSheetRow(requestData, headers)]);

      // แจ้งเตือนกลับไปยังผู้ขอ
      const usersSheet = getSheet(ss, SHEET_CONFIG.users.name);
      const allUsers = sheetDataToObjectArray(usersSheet, SHEET_CONFIG.users.headers);
      const requesterUser = allUsers.find(u => u.teacherId === requestData.requesterTeacherId);
      const requesterName = getTeacherName(ss, requestData.requesterTeacherId) || 'ครู';
      const targetName = getTeacherName(ss, requestData.targetTeacherId) || 'ครู';

      const resultText = accept ? 'ยินยอมแลกคาบกับคุณแล้ว ✅' : 'ปฏิเสธคำขอแลกคาบของคุณ ❌';
      if (requesterUser) {
        const notifSheet = getSheet(ss, SHEET_CONFIG.notifications.name);
        ensureHeaders(notifSheet, SHEET_CONFIG.notifications.headers);
        notifSheet.appendRow([generateUniqueId('N'), requesterUser.id, `${targetName} ${resultText}`, new Date().toISOString(), false]);

        if (requesterUser.email) {
          try {
            const webUrl = getSettings().webAppUrl || ScriptApp.getService().getUrl() || '';
            MailApp.sendEmail({
              to: requesterUser.email,
              subject: `${accept ? '✅ ยืนยัน' : '❌ ปฏิเสธ'}คำขอแลกคาบสอนจาก ครู${targetName}`,
              htmlBody: buildStyledEmailHtml_({
                title: accept ? '✅ ยืนยันการแลกคาบสอนแล้ว' : '❌ คำขอแลกคาบสอนถูกปฏิเสธ',
                subtitle: `เรียน ครู${requesterName}`,
                headerColor: accept ? '#15803d' : '#dc2626',
                badgeText: accept ? 'อนุมัติการแลกคาบ' : 'ปฏิเสธคำขอ',
                badgeBg: accept ? '#dcfce7' : '#fee2e2',
                badgeColor: accept ? '#15803d' : '#b91c1c',
                intro: `ครู${targetName} ได้${accept ? 'ยินยอมแลกคาบสอนกับคุณเรียบร้อยแล้ว' : 'ปฏิเสธคำขอแลกคาบสอนของคุณ'}`,
                rows: [
                  { label: `คาบของครู${requesterName}`, value: `วัน${getThaiDayName(requestData.requesterDay)} คาบ ${requestData.requesterPeriod}` },
                  { label: `คาบของครู${targetName}`, value: `วัน${getThaiDayName(requestData.targetDay)} คาบ ${requestData.targetPeriod}` }
                ],
                ctaText: 'ดูรายละเอียดในระบบ',
                ctaUrl: webUrl
              })
            });
          } catch (mailErr) {
            Logger.log('Swap response email error: ' + mailErr.message);
          }
        }
      }

      return { status: 'success', message: accept ? 'ยืนยันการแลกคาบเรียบร้อยแล้ว' : 'ปฏิเสธคำขอแลกคาบเรียบร้อยแล้ว', data: requestData };
    });
  } catch (error) {
    Logger.log('respondToSwapRequest error: ' + error.toString());
    return { status: 'error', message: 'ไม่สามารถดำเนินการได้: ' + error.message };
  }
}

function getThaiDayName(dayKey) {
  const days = { 'MON': 'จันทร์', 'TUE': 'อังคาร', 'WED': 'พุธ', 'THU': 'พฤหัสบดี', 'FRI': 'ศุกร์' };
  return days[dayKey] || dayKey;
}

// --- LINE HYBRID OA HELPERS (1-ON-1 TEACHER CHAT + GROUP BROADCAST) ---
function getWebhookSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('LINE_WEBHOOK_SECRET');
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    props.setProperty('LINE_WEBHOOK_SECRET', secret);
  }
  return secret;
}

function getLineQuickReply_(roleOrExec) {
  const role = roleOrExec === true ? 'executive' : (roleOrExec || 'teacher');
  if (role === 'executive') {
    return {
      items: [
        { type: 'action', action: { type: 'message', label: '📊 ใครลาวันนี้', text: 'สรุปการลาวันนี้' } },
        { type: 'action', action: { type: 'message', label: '📅 สรุปการลาเดือนนี้', text: 'สรุปการลาเดือนนี้' } },
        { type: 'action', action: { type: 'message', label: '🔍 เช็คการลาครู', text: 'วิธีเช็คข้อมูลผู้บริหาร' } },
        { type: 'action', action: { type: 'message', label: '✉️ แจ้งลา', text: 'แจ้งลา' } },
        { type: 'action', action: { type: 'message', label: '📋 เมนูหลัก', text: 'เมนู' } }
      ]
    };
  }
  if (role === 'academic_head' || role === 'admin') {
    return {
      items: [
        { type: 'action', action: { type: 'message', label: '👥 จัดสอนแทนวันนี้', text: 'จัดสอนแทน' } },
        { type: 'action', action: { type: 'message', label: '✉️ แจ้งลา', text: 'แจ้งลา' } },
        { type: 'action', action: { type: 'message', label: '📅 ตารางสอนวันนี้', text: 'ตารางสอนวันนี้' } },
        { type: 'action', action: { type: 'message', label: '🔄 สอนแทนของฉัน', text: 'รายการสอนแทนของฉัน' } },
        { type: 'action', action: { type: 'message', label: '📋 เมนูหลัก', text: 'เมนู' } }
      ]
    };
  }
  return {
    items: [
      { type: 'action', action: { type: 'message', label: '✉️ แจ้งลา', text: 'แจ้งลา' } },
      { type: 'action', action: { type: 'message', label: '📅 ตารางสอนวันนี้', text: 'ตารางสอนวันนี้' } },
      { type: 'action', action: { type: 'message', label: '🗓️ ตารางสอนทั้งหมด', text: 'ตารางสอนทั้งหมด' } },
      { type: 'action', action: { type: 'message', label: '🔄 สอนแทนของฉัน', text: 'รายการสอนแทนของฉัน' } },
      { type: 'action', action: { type: 'message', label: '📝 สถานะการลา', text: 'ประวัติการลาของฉัน' } },
      { type: 'action', action: { type: 'message', label: '📋 เมนูหลัก', text: 'เมนู' } }
    ]
  };
}

function buildTeacherMainMenuMessage_(teacherName, webAppUrl, roleOrExec) {
  const role = roleOrExec === true ? 'executive' : (roleOrExec || 'teacher');
  let actions;
  if (role === 'executive') {
    actions = [
      { type: 'message', label: '📊 สรุปครูที่ลาวันนี้', text: 'สรุปการลาวันนี้' },
      { type: 'message', label: '📅 สรุปการลาเดือนนี้', text: 'สรุปการลาเดือนนี้' },
      { type: 'message', label: '🔍 วิธีเช็คข้อมูลรายบุคคล', text: 'วิธีเช็คข้อมูลผู้บริหาร' },
      { type: 'message', label: '✉️ แจ้งลางาน', text: 'แจ้งลา' },
      { type: 'message', label: '🗓️ ตารางสอนของฉัน', text: 'ตารางสอนทั้งหมด' }
    ];
  } else if (role === 'academic_head' || role === 'admin') {
    actions = [
      { type: 'message', label: '👥 จัดสอนแทนวันนี้ (วิชาการ)', text: 'จัดสอนแทน' },
      { type: 'message', label: '✉️ แจ้งลา (เลือกทีละขั้น)', text: 'แจ้งลา' },
      { type: 'message', label: '📅 ตารางสอนวันนี้', text: 'ตารางสอนวันนี้' },
      { type: 'message', label: '🔄 รายการสอนแทนของฉัน', text: 'รายการสอนแทนของฉัน' },
      { type: 'message', label: '📝 ประวัติ/สถานะการลา', text: 'ประวัติการลาของฉัน' }
    ];
  } else {
    actions = [
      { type: 'message', label: '✉️ แจ้งลา (เลือกทีละขั้น)', text: 'แจ้งลา' },
      { type: 'message', label: '📅 ตารางสอนวันนี้', text: 'ตารางสอนวันนี้' },
      { type: 'message', label: '🗓️ ตารางสอนทั้งหมด', text: 'ตารางสอนทั้งหมด' },
      { type: 'message', label: '🔄 รายการสอนแทนของฉัน', text: 'รายการสอนแทนของฉัน' },
      { type: 'message', label: '📝 ประวัติ/สถานะการลา', text: 'ประวัติการลาของฉัน' }
    ];
  }
  const bodyContents = [
    { type: 'text', text: 'ระบบจัดครูสอนแทน', weight: 'bold', size: 'lg', color: '#0ea5e9' },
    { type: 'text', text: 'ครู: ' + (teacherName || '-'), size: 'sm', color: '#334155', margin: 'xs' },
    { type: 'separator', margin: 'md' }
  ];
  actions.forEach(act => {
    bodyContents.push({
      type: 'button',
      style: 'secondary',
      height: 'sm',
      margin: 'sm',
      action: act
    });
  });
  if (webAppUrl) {
    bodyContents.push({
      type: 'button',
      style: 'primary',
      height: 'sm',
      margin: 'sm',
      color: '#2563eb',
      action: { type: 'uri', label: '🌐 เปิดระบบบนเว็บ', uri: webAppUrl }
    });
  }
  return {
    type: 'flex',
    altText: 'เมนูบริการครู LINE OA',
    contents: {
      type: 'bubble',
      body: { type: 'box', layout: 'vertical', contents: bodyContents }
    },
    quickReply: getLineQuickReply_(role)
  };
}

function getCachedSheetRows_(ss, key) {
  const cacheKey = 'sheet_cache_' + key;
  const cache = CacheService.getScriptCache();
  try {
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}
  const cfg = SHEET_CONFIG[key];
  const rows = sheetDataToObjectArray(getSheet(ss, cfg.name), cfg.headers);
  try {
    const json = JSON.stringify(rows);
    if (json.length < 95000) cache.put(cacheKey, json, 180);
  } catch (e) {}
  return rows;
}

function invalidateSheetCache_(keys) {
  const cache = CacheService.getScriptCache();
  (keys || []).forEach(k => {
    try { cache.remove('sheet_cache_' + k); } catch (e) {}
  });
}

function getCachedLineUser_(ss, lineUserId) {
  if (!lineUserId) return { teacher: null, role: 'teacher' };
  const cache = CacheService.getScriptCache();
  const cacheKey = 'line_user_' + lineUserId;
  try {
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}
  const teacher = findBoundTeacherByLineUser_(ss, lineUserId);
  const role = teacher ? getLineUserRole_(ss, teacher) : 'teacher';
  const result = { teacher: teacher, role: role };
  if (teacher) {
    try { cache.put(cacheKey, JSON.stringify(result), 600); } catch (e) {}
  }
  return result;
}

function invalidateLineUserCache_(lineUserId) {
  if (lineUserId) {
    try { CacheService.getScriptCache().remove('line_user_' + lineUserId); } catch (e) {}
  }
}

function findBoundTeacherByLineUser_(ss, lineUserId) {
  if (!lineUserId) return null;
  const bindSheet = getSheet(ss, SHEET_CONFIG.lineBindings.name);
  const bindings = sheetDataToObjectArray(bindSheet, SHEET_CONFIG.lineBindings.headers);
  const binding = bindings.find(b => b.lineUserId === lineUserId);
  if (!binding || !binding.teacherId) return null;
  const teachers = getCachedSheetRows_(ss, 'teachers');
  return teachers.find(t => t.id === binding.teacherId) || null;
}

function bindLineTeacher_(ss, lineUserId, lineDisplayName, identifier) {
  const cleanId = String(identifier || '').trim().toLowerCase();
  if (!cleanId) return { ok: false, message: 'กรุณาระบุชื่อผู้ใช้หรือรหัสครู เช่น ผูกบัญชี somchai' };

  const usersSheet = getSheet(ss, SHEET_CONFIG.users.name);
  const users = sheetDataToObjectArray(usersSheet, SHEET_CONFIG.users.headers);
  const teacherSheet = getSheet(ss, SHEET_CONFIG.teachers.name);
  const teachers = sheetDataToObjectArray(teacherSheet, SHEET_CONFIG.teachers.headers);

  let matchedTeacher = null;
  const matchedUser = users.find(u =>
    (u.username && String(u.username).trim().toLowerCase() === cleanId) ||
    (u.displayName && String(u.displayName).trim().toLowerCase() === cleanId)
  );
  if (matchedUser && matchedUser.teacherId) {
    matchedTeacher = teachers.find(t => t.id === matchedUser.teacherId);
  }
  if (!matchedTeacher) {
    matchedTeacher = teachers.find(t =>
      (t.code && String(t.code).trim().toLowerCase() === cleanId) ||
      (t.name && String(t.name).trim().toLowerCase() === cleanId)
    );
  }
  if (!matchedTeacher) {
    return { ok: false, message: `ไม่พบข้อมูลครู "${identifier}" ในระบบ\nกรุณาตรวจสอบชื่อผู้ใช้ (Username) หรือรหัสครู แล้วลองอีกครั้ง` };
  }

  return withScriptLock_(() => {
    const bindSheet = getSheet(ss, SHEET_CONFIG.lineBindings.name);
    ensureHeaders(bindSheet, SHEET_CONFIG.lineBindings.headers);
    const headers = SHEET_CONFIG.lineBindings.headers;
    const bindings = sheetDataToObjectArray(bindSheet, headers);
    const existingIdx = bindings.findIndex(b => b.lineUserId === lineUserId);
    const record = {
      id: existingIdx !== -1 ? bindings[existingIdx].id : generateUniqueId('LB'),
      lineUserId: lineUserId,
      lineDisplayName: lineDisplayName || lineUserId,
      teacherId: matchedTeacher.id,
      linkedAt: new Date().toISOString()
    };
    if (existingIdx !== -1) {
      bindSheet.getRange(existingIdx + 2, 1, 1, headers.length).setValues([objectToSheetRow(record, headers)]);
    } else {
      bindSheet.appendRow(objectToSheetRow(record, headers));
    }
    invalidateLineUserCache_(lineUserId);
    return { ok: true, teacher: matchedTeacher };
  });
}

function unbindLineByUserId_(ss, lineUserId) {
  return withScriptLock_(() => {
    const bindSheet = getSheet(ss, SHEET_CONFIG.lineBindings.name);
    const headers = SHEET_CONFIG.lineBindings.headers;
    const data = bindSheet.getDataRange().getValues();
    const colIdx = headers.indexOf('lineUserId');
    for (let i = data.length - 1; i >= 1; i--) {
      if (data[i][colIdx] === lineUserId) {
        bindSheet.deleteRow(i + 1);
        invalidateLineUserCache_(lineUserId);
        return true;
      }
    }
    return false;
  });
}

function formatTeacherScheduleText_(ss, teacher, todayOnly) {
  const schedules = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.schedules.name), SHEET_CONFIG.schedules.headers)
    .filter(s => s.teacherId === teacher.id);
  const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
  const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);

  const dayKeys = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  let targetDays = dayKeys;
  if (todayOnly) {
    const bkkDayNum = parseInt(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'u'), 10);
    if (bkkDayNum > 5) {
      return `📅 วันนี้เป็นวันหยุดราชการ (${teacher.name})\nไม่มีตารางสอนครับ`;
    }
    targetDays = [dayKeys[bkkDayNum - 1]];
  }

  let lines = [`${todayOnly ? '📅 ตารางสอนวันนี้' : '🗓️ ตารางสอนทั้งสัปดาห์'} — ${teacher.name}`];
  let totalCount = 0;
  targetDays.forEach(d => {
    const dayRows = schedules.filter(s => s.day === d).sort((a, b) => Number(a.period) - Number(b.period));
    if (dayRows.length === 0 && !todayOnly) return;
    lines.push(`\n▸ วัน${getThaiDayName(d)}`);
    if (dayRows.length === 0) {
      lines.push('  • ไม่มีคาบสอน');
    } else {
      dayRows.forEach(r => {
        totalCount++;
        const subj = subjects.find(x => x.id === r.subjectId);
        const cls = classrooms.find(x => x.id === r.classroomId);
        lines.push(`  • คาบ ${r.period}: ${subj ? subj.name : '-'} (${cls ? cls.name : '-'})`);
      });
    }
  });
  if (!todayOnly && totalCount === 0) {
    lines.push('\nยังไม่มีข้อมูลตารางสอนในระบบครับ');
  }
  return lines.join('\n');
}

function formatTeacherSubstitutionsText_(ss, teacher) {
  const subs = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.substitutions.name), SHEET_CONFIG.substitutions.headers)
    .filter(s => s.substituteTeacherId === teacher.id);
  if (subs.length === 0) {
    return `🔄 รายการสอนแทนของ ${teacher.name}\nยังไม่มีรายการที่ได้รับมอบหมายครับ`;
  }
  const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
  const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);

  subs.sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(a.period) - Number(b.period));
  const latest = subs.slice(0, 8);
  const lines = [`🔄 รายการสอนแทนของ ${teacher.name} (ล่าสุด ${latest.length} รายการ)`];
  latest.forEach(s => {
    const dateStr = s.date ? new Date(String(s.date).split('T')[0] + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '-';
    const subj = subjects.find(x => x.id === s.subjectId);
    const cls = classrooms.find(x => x.id === s.classroomId);
    const absT = teachers.find(x => x.id === s.absentTeacherId);
    lines.push(`\n• ${dateStr} คาบ ${s.period}\n  วิชา: ${subj ? subj.name : '-'} (${cls ? cls.name : '-'})\n  สอนแทน: ${absT ? absT.name : '-'}`);
  });
  return lines.join('\n');
}

function buildWelcomeVerifyFlex_(schoolName, isReminder) {
  const title = isReminder ? '🔐 ยืนยันตัวตนครูผู้สอน (ทำครั้งเดียว)' : '🎓 ยินดีต้อนรับสู่ระบบจัดครูสอนแทน';
  const subtitle = (schoolName ? schoolName + ' • ' : '') + 'ระบบบริการครูผ่าน LINE OA';
  const bodyText = isReminder
    ? 'เพื่อความปลอดภัยและความเป็นส่วนตัวของข้อมูลตารางสอนและการลา กรุณาพิมพ์ "ผูกบัญชี <ชื่อผู้ใช้ในเว็บ>" (เช่น ผูกบัญชี somchai) เพื่อเชื่อมต่อกับบัญชีครูของคุณครับ'
    : 'คุณครูสามารถเช็คตารางสอนวันนี้ ตารางสอนทั้งสัปดาห์ รายการสอนแทน และแจ้งลางานแบบโต้ตอบได้ตลอด 24 ชม.';
  const contents = [
    { type: 'text', text: bodyText, size: 'sm', color: '#334155', wrap: true }
  ];
  if (!isReminder) {
    contents.push({ type: 'separator', margin: 'md' });
    contents.push({ type: 'text', text: '🔐 เริ่มต้นใช้งาน (ทำครั้งเดียว):', weight: 'bold', size: 'sm', color: '#0f4c5c', margin: 'md' });
    contents.push({ type: 'text', text: 'พิมพ์ "ผูกบัญชี <ชื่อผู้ใช้ในเว็บ>" (เช่น ผูกบัญชี somchai) ส่งเข้ามาในแชทนี้ได้เลยครับ', size: 'sm', color: '#334155', margin: 'xs', wrap: true });
  }
  return {
    type: 'flex',
    altText: title,
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#0f4c5c',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: title, weight: 'bold', size: 'md', color: '#ffffff', wrap: true },
          { type: 'text', text: subtitle, size: 'xs', color: '#cbd5e1', margin: 'xs', wrap: true }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: contents }
    }
  };
}

function formatTeacherScheduleFlex_(ss, teacher, todayOnly) {
  const schedules = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.schedules.name), SHEET_CONFIG.schedules.headers)
    .filter(s => s.teacherId === teacher.id);
  const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
  const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);

  const dayKeys = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  let targetDays = dayKeys;
  if (todayOnly) {
    const bkkDayNum = parseInt(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'u'), 10);
    if (bkkDayNum > 5) {
      return {
        type: 'flex',
        altText: 'ตารางสอนวันนี้',
        contents: {
          type: 'bubble',
          header: {
            type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
            contents: [
              { type: 'text', text: '📅 ตารางสอนวันนี้', weight: 'bold', size: 'md', color: '#ffffff' },
              { type: 'text', text: `ครู: ${teacher.name}`, size: 'xs', color: '#cbd5e1', margin: 'xs' }
            ]
          },
          body: {
            type: 'box', layout: 'vertical', paddingAll: '16px',
            contents: [{ type: 'text', text: 'วันนี้เป็นวันหยุดราชการ ไม่มีคาบสอนครับ 🎉', size: 'sm', color: '#334155', wrap: true }]
          }
        },
        quickReply: getLineQuickReply_()
      };
    }
    targetDays = [dayKeys[bkkDayNum - 1]];
  }

  const bodyContents = [];
  targetDays.forEach((d, dIdx) => {
    const dayRows = schedules.filter(s => s.day === d).sort((a, b) => Number(a.period) - Number(b.period));
    if (dayRows.length === 0 && !todayOnly) return;
    if (bodyContents.length > 0) bodyContents.push({ type: 'separator', margin: 'md' });
    bodyContents.push({ type: 'text', text: `วัน${getThaiDayName(d)}`, weight: 'bold', size: 'sm', color: '#0f4c5c', margin: dIdx === 0 ? 'none' : 'md' });
    if (dayRows.length === 0) {
      bodyContents.push({ type: 'text', text: '• ไม่มีคาบสอน', size: 'sm', color: '#64748b', margin: 'xs' });
    } else {
      dayRows.forEach(r => {
        const subj = subjects.find(x => x.id === r.subjectId);
        const cls = classrooms.find(x => x.id === r.classroomId);
        bodyContents.push({
          type: 'box', layout: 'horizontal', margin: 'sm', spacing: 'sm',
          contents: [
            { type: 'text', text: `คาบ ${r.period}`, size: 'xs', weight: 'bold', color: '#0284c7', flex: 2 },
            { type: 'text', text: subj ? subj.name : '-', size: 'xs', color: '#1e293b', flex: 5, wrap: true },
            { type: 'text', text: cls ? cls.name : '-', size: 'xs', color: '#64748b', flex: 2, align: 'end' }
          ]
        });
      });
    }
  });
  if (bodyContents.length === 0) {
    bodyContents.push({ type: 'text', text: 'ยังไม่มีข้อมูลตารางสอนในระบบครับ', size: 'sm', color: '#64748b' });
  }

  const title = todayOnly ? '📅 ตารางสอนวันนี้' : '🗓️ ตารางสอนทั้งสัปดาห์';
  return {
    type: 'flex',
    altText: title,
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: title, weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: `ครู: ${teacher.name}`, size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_()
  };
}

function formatTeacherSubstitutionsFlex_(ss, teacher) {
  const subs = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.substitutions.name), SHEET_CONFIG.substitutions.headers)
    .filter(s => s.substituteTeacherId === teacher.id);
  const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
  const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);

  subs.sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(a.period) - Number(b.period));
  const latest = subs.slice(0, 6);
  const bodyContents = [];
  if (latest.length === 0) {
    bodyContents.push({ type: 'text', text: 'ยังไม่มีรายการสอนแทนที่ได้รับมอบหมายครับ', size: 'sm', color: '#64748b', wrap: true });
  } else {
    latest.forEach((s, idx) => {
      const dateStr = s.date ? new Date(String(s.date).split('T')[0] + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '-';
      const subj = subjects.find(x => x.id === s.subjectId);
      const cls = classrooms.find(x => x.id === s.classroomId);
      const absT = teachers.find(x => x.id === s.absentTeacherId);
      if (idx > 0) bodyContents.push({ type: 'separator', margin: 'md' });
      bodyContents.push({
        type: 'box', layout: 'vertical', margin: idx === 0 ? 'none' : 'md', spacing: 'xs',
        contents: [
          { type: 'text', text: `📅 ${dateStr} • คาบ ${s.period}`, weight: 'bold', size: 'xs', color: '#4f46e5' },
          { type: 'text', text: `วิชา: ${subj ? subj.name : '-'} (${cls ? cls.name : '-'})`, size: 'xs', color: '#1e293b', wrap: true },
          { type: 'text', text: `สอนแทนครู: ${absT ? absT.name : '-'}`, size: 'xs', color: '#64748b', wrap: true }
        ]
      });
    });
  }
  return {
    type: 'flex',
    altText: '🔄 รายการสอนแทนของฉัน',
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: '🔄 รายการสอนแทนของฉัน', weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: `ครู: ${teacher.name}`, size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_()
  };
}

function formatTeacherLeavesFlex_(ss, teacher) {
  const leaves = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.leaves.name), SHEET_CONFIG.leaves.headers)
    .filter(l => l.teacherId === teacher.id);
  leaves.sort((a, b) => String(b.leaveDate).localeCompare(String(a.leaveDate)));
  const latest = leaves.slice(0, 6);
  const bodyContents = [];
  if (latest.length === 0) {
    bodyContents.push({ type: 'text', text: 'ยังไม่มีประวัติการลาในระบบครับ', size: 'sm', color: '#64748b' });
  } else {
    latest.forEach((l, idx) => {
      const dateStr = l.leaveDate ? new Date(String(l.leaveDate).split('T')[0] + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '-';
      const isDone = l.status === 'arranged';
      const periodLabel = l.leavePeriod === 'morning' ? ' (เช้า)' : (l.leavePeriod === 'afternoon' ? ' (บ่าย)' : '');
      if (idx > 0) bodyContents.push({ type: 'separator', margin: 'md' });
      bodyContents.push({
        type: 'box', layout: 'horizontal', margin: idx === 0 ? 'none' : 'md',
        contents: [
          {
            type: 'box', layout: 'vertical', flex: 3,
            contents: [
              { type: 'text', text: `${dateStr}${periodLabel}`, weight: 'bold', size: 'xs', color: '#1e293b' },
              { type: 'text', text: `ลา${l.leaveType || '-'}`, size: 'xs', color: '#64748b' }
            ]
          },
          {
            type: 'text',
            text: isDone ? '✅ ดำเนินการแล้ว' : '⏳ รอตรวจสอบ',
            size: 'xs',
            weight: 'bold',
            color: isDone ? '#16a34a' : '#d97706',
            align: 'end',
            flex: 2
          }
        ]
      });
    });
  }
  return {
    type: 'flex',
    altText: '📝 ประวัติ/สถานะการลา',
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: '📝 ประวัติ & สถานะการลา', weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: `ครู: ${teacher.name}`, size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_()
  };
}

function getLineUserRole_(ss, teacherOrId) {
  if (!teacherOrId) return 'teacher';
  const teacherId = typeof teacherOrId === 'object' ? teacherOrId.id : teacherOrId;
  const teacherName = typeof teacherOrId === 'object' ? String(teacherOrId.name || '').trim().toLowerCase() : '';
  const teacherCode = typeof teacherOrId === 'object' ? String(teacherOrId.code || '').trim().toLowerCase() : '';

  const users = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.users.name), SHEET_CONFIG.users.headers);
  const matches = users.filter(x =>
    (teacherId && (x.teacherId === teacherId || x.id === teacherId)) ||
    (teacherName && x.displayName && String(x.displayName).trim().toLowerCase() === teacherName) ||
    (teacherCode && x.username && String(x.username).trim().toLowerCase() === teacherCode)
  );
  if (matches.length === 0) return 'teacher';

  const normalizeRole = (raw) => {
    const r = String(raw || '').trim().toLowerCase();
    if (r === 'admin' || r === 'ผู้ดูแลระบบ') return 'admin';
    if (r === 'academic_head' || r === 'academic' || r === 'หัวหน้าวิชาการ') return 'academic_head';
    if (r === 'executive' || r === 'director' || r === 'ผู้บริหาร') return 'executive';
    if (r === 'personnel_head' || r === 'personnel' || r === 'หัวหน้าบุคลากร') return 'personnel_head';
    return 'teacher';
  };
  const priority = { admin: 5, academic_head: 4, executive: 3, personnel_head: 2, teacher: 1 };
  let bestRole = 'teacher';
  matches.forEach(m => {
    const norm = normalizeRole(m.role);
    if ((priority[norm] || 0) > (priority[bestRole] || 0)) bestRole = norm;
  });
  return bestRole;
}

function formatExecutiveTodayLeavesFlex_(ss) {
  const today = getTodayDateStringBangkok();
  const leaves = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.leaves.name), SHEET_CONFIG.leaves.headers)
    .filter(l => l.leaveDate && String(l.leaveDate).split('T')[0] === today);
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
  const dateLabel = new Date(today + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });

  const bodyContents = [];
  if (leaves.length === 0) {
    bodyContents.push({ type: 'text', text: 'วันนี้ไม่มีครูแจ้งลางานครับ 🎉', size: 'sm', color: '#16a34a', weight: 'bold' });
  } else {
    leaves.forEach((l, idx) => {
      const t = teachers.find(x => x.id === l.teacherId);
      const periodLabel = l.leavePeriod === 'morning' ? ' (เช้า)' : (l.leavePeriod === 'afternoon' ? ' (บ่าย)' : ' (เต็มวัน)');
      const isDone = l.status === 'arranged';
      if (idx > 0) bodyContents.push({ type: 'separator', margin: 'md' });
      bodyContents.push({
        type: 'box', layout: 'vertical', margin: idx === 0 ? 'none' : 'md', spacing: 'xs',
        contents: [
          { type: 'text', text: `👤 ${t ? t.name : '-'}`, weight: 'bold', size: 'sm', color: '#0f4c5c' },
          { type: 'text', text: `📌 ลา${l.leaveType || '-'}${periodLabel} • ${isDone ? '✅ จัดสอนแทนแล้ว' : '⏳ รอดำเนินการ'}`, size: 'xs', color: isDone ? '#16a34a' : '#d97706', wrap: true },
          { type: 'text', text: `📝 เหตุผล: ${l.reason || '-'}`, size: 'xs', color: '#64748b', wrap: true }
        ]
      });
    });
  }
  return {
    type: 'flex',
    altText: `📊 สรุปการลาวันนี้ (${leaves.length} คน)`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: `📊 สรุปครูที่ลาวันนี้ (${leaves.length} คน)`, weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: dateLabel, size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_(true)
  };
}

function formatExecutiveMonthLeavesFlex_(ss) {
  const ym = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM');
  const leaves = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.leaves.name), SHEET_CONFIG.leaves.headers)
    .filter(l => l.leaveDate && String(l.leaveDate).startsWith(ym));
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
  const monthLabel = new Date(ym + '-01T12:00:00').toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });

  const counts = {};
  leaves.forEach(l => { counts[l.teacherId] = (counts[l.teacherId] || 0) + 1; });
  const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 10);

  const bodyContents = [];
  if (sorted.length === 0) {
    bodyContents.push({ type: 'text', text: 'เดือนนี้ยังไม่มีข้อมูลการลางานครับ', size: 'sm', color: '#64748b' });
  } else {
    sorted.forEach((tid, idx) => {
      const t = teachers.find(x => x.id === tid);
      if (idx > 0) bodyContents.push({ type: 'separator', margin: 'sm' });
      bodyContents.push({
        type: 'box', layout: 'horizontal', margin: idx === 0 ? 'none' : 'sm',
        contents: [
          { type: 'text', text: `${idx + 1}. ${t ? t.name : '-'}`, size: 'xs', color: '#1e293b', flex: 4, wrap: true },
          { type: 'text', text: `${counts[tid]} วัน`, size: 'xs', weight: 'bold', color: '#0f4c5c', align: 'end', flex: 1 }
        ]
      });
    });
  }
  return {
    type: 'flex',
    altText: `📅 สรุปการลาเดือน${monthLabel}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: `📅 สรุปการลาประจำเดือน`, weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: `${monthLabel} (รวม ${leaves.length} วันลา)`, size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_(true)
  };
}

function formatExecutiveSearchTeacherLeaveFlex_(ss, query) {
  const cleanQ = String(query || '').trim().toLowerCase();
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
  const matched = teachers.find(t => t.name && t.name.toLowerCase().includes(cleanQ));
  if (!matched) {
    return { type: 'text', text: `ไม่พบชื่อครู "${query}" ในระบบครับ`, quickReply: getLineQuickReply_(true) };
  }
  return formatTeacherLeavesFlex_(ss, matched);
}

function formatExecutiveSearchTeacherScheduleFlex_(ss, query) {
  const cleanQ = String(query || '').trim().toLowerCase();
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
  const matched = teachers.find(t => t.name && t.name.toLowerCase().includes(cleanQ));
  if (!matched) {
    return { type: 'text', text: `ไม่พบชื่อครู "${query}" ในระบบครับ`, quickReply: getLineQuickReply_(true) };
  }
  return formatTeacherScheduleFlex_(ss, matched, false);
}

// --- ACADEMIC HEAD LINE SUBSTITUTION WORKFLOW ---
function parsePostbackData_(dataStr) {
  const res = {};
  String(dataStr || '').split('&').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > -1) {
      res[decodeURIComponent(pair.slice(0, idx))] = decodeURIComponent(pair.slice(idx + 1));
    }
  });
  return res;
}

function getTodayDayKeyBangkok_() {
  const dayKeys = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  const bkkDayNum = parseInt(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'u'), 10);
  return (bkkDayNum >= 1 && bkkDayNum <= 5) ? dayKeys[bkkDayNum - 1] : null;
}

function buildAcademicLeaveTeachersFlex_(ss) {
  const today = getTodayDateStringBangkok();
  const leaves = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.leaves.name), SHEET_CONFIG.leaves.headers)
    .filter(l => l.leaveDate && String(l.leaveDate).split('T')[0] === today);
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
  const dateLabel = new Date(today + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });

  const bodyContents = [];
  if (leaves.length === 0) {
    bodyContents.push({ type: 'text', text: 'วันนี้ยังไม่มีรายการแจ้งลางานเข้ามาครับ', size: 'sm', color: '#64748b', wrap: true });
  } else {
    bodyContents.push({ type: 'text', text: 'กดเลือกครูที่ต้องการจัดสอนแทน:', size: 'xs', color: '#64748b', margin: 'none' });
    const seen = {};
    leaves.slice(0, 10).forEach(l => {
      if (seen[l.teacherId]) return;
      seen[l.teacherId] = true;
      const t = teachers.find(x => x.id === l.teacherId);
      const tName = t ? t.name : 'ไม่ทราบชื่อ';
      const isDone = l.status === 'arranged';
      bodyContents.push({
        type: 'button',
        style: isDone ? 'secondary' : 'primary',
        color: isDone ? undefined : '#0f4c5c',
        height: 'sm',
        margin: 'sm',
        action: {
          type: 'postback',
          label: `${isDone ? '✅' : '🔴'} ${tName}`.slice(0, 40),
          data: `action=sub_teacher&abs=${encodeURIComponent(l.teacherId)}`
        }
      });
    });
  }

  return {
    type: 'flex',
    altText: '👥 จัดสอนแทนวันนี้ (หัวหน้าวิชาการ)',
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: '👥 จัดครูสอนแทน (วันนี้)', weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: dateLabel, size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_('academic_head')
  };
}

function buildAcademicTeacherScheduleFlex_(ss, absentTeacherId) {
  const today = getTodayDateStringBangkok();
  const dayKey = getTodayDayKeyBangkok_();
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
  const absentTeacher = teachers.find(t => t.id === absentTeacherId);
  const absentName = absentTeacher ? absentTeacher.name : '-';

  if (!dayKey) {
    return { type: 'text', text: '📅 วันนี้เป็นวันหยุดราชการ ไม่มีคาบสอนให้จัดแทนครับ', quickReply: getLineQuickReply_('academic_head') };
  }

  const leavesToday = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.leaves.name), SHEET_CONFIG.leaves.headers)
    .filter(l => l.teacherId === absentTeacherId && l.leaveDate && String(l.leaveDate).split('T')[0] === today);
  const leavePeriod = (leavesToday[0] && leavesToday[0].leavePeriod) ? leavesToday[0].leavePeriod : 'full';

  const schedules = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.schedules.name), SHEET_CONFIG.schedules.headers)
    .filter(s => s.teacherId === absentTeacherId && s.day === dayKey)
    .filter(s => leavePeriod === 'morning' ? Number(s.period) <= 3 : (leavePeriod === 'afternoon' ? Number(s.period) >= 4 : true))
    .sort((a, b) => Number(a.period) - Number(b.period));

  const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
  const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);
  const subsToday = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.substitutions.name), SHEET_CONFIG.substitutions.headers)
    .filter(s => s.absentTeacherId === absentTeacherId && s.date && String(s.date).split('T')[0] === today);

  const bodyContents = [];
  if (schedules.length === 0) {
    bodyContents.push({ type: 'text', text: `ครู${absentName} ไม่มีคาบสอนในช่วงเวลาที่ลาวันนี้ครับ`, size: 'sm', color: '#64748b', wrap: true });
  } else {
    schedules.forEach((sch, idx) => {
      const subj = subjects.find(x => x.id === sch.subjectId);
      const cls = classrooms.find(x => x.id === sch.classroomId);
      const existingSub = subsToday.find(x => Number(x.period) === Number(sch.period));
      const subT = existingSub ? teachers.find(x => x.id === existingSub.substituteTeacherId) : null;

      if (idx > 0) bodyContents.push({ type: 'separator', margin: 'md' });
      bodyContents.push({
        type: 'box', layout: 'vertical', margin: idx === 0 ? 'none' : 'md', spacing: 'xs',
        contents: [
          { type: 'text', text: `⏰ คาบที่ ${sch.period} • ${subj ? subj.name : '-'} (${cls ? cls.name : '-'})`, weight: 'bold', size: 'xs', color: '#1e293b', wrap: true },
          subT
            ? { type: 'text', text: `✅ จัดสอนแทนแล้ว: ${subT.name}`, size: 'xs', color: '#16a34a', weight: 'bold', wrap: true }
            : {
                type: 'button', style: 'primary', color: '#0284c7', height: 'sm', margin: 'xs',
                action: {
                  type: 'postback',
                  label: `เลือกครูสอนแทน คาบ ${sch.period}`,
                  data: `action=sub_period&abs=${encodeURIComponent(absentTeacherId)}&p=${sch.period}`
                }
              }
        ]
      });
    });
  }

  return {
    type: 'flex',
    altText: `ตารางสอนวันนี้: ${absentName}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: `📅 คาบสอนวันนี้: ${absentName}`, weight: 'bold', size: 'sm', color: '#ffffff', wrap: true },
          { type: 'text', text: `เลือกคาบที่ต้องการจัดครูสอนแทน`, size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_('academic_head')
  };
}

function buildAcademicRecommendSubsFlex_(ss, absentTeacherId, period) {
  const today = getTodayDateStringBangkok();
  const dayKey = getTodayDayKeyBangkok_();
  const teachers = getCachedSheetRows_(ss, 'teachers');
  const schedules = getCachedSheetRows_(ss, 'schedules');
  const subjects = getCachedSheetRows_(ss, 'subjects');
  const classrooms = getCachedSheetRows_(ss, 'classrooms');
  const subsToday = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.substitutions.name), SHEET_CONFIG.substitutions.headers)
    .filter(s => s.date && String(s.date).split('T')[0] === today);
  const leavesToday = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.leaves.name), SHEET_CONFIG.leaves.headers)
    .filter(l => l.leaveDate && String(l.leaveDate).split('T')[0] === today);

  const absentTeacher = teachers.find(t => t.id === absentTeacherId);
  const targetSch = schedules.find(s => s.teacherId === absentTeacherId && s.day === dayKey && Number(s.period) === Number(period));
  const targetSubj = targetSch ? subjects.find(x => x.id === targetSch.subjectId) : null;
  const targetCls = targetSch ? classrooms.find(x => x.id === targetSch.classroomId) : null;

  const scored = [];
  teachers.forEach(t => {
    if (t.id === absentTeacherId) return;
    if (leavesToday.some(l => l.teacherId === t.id)) return;
    if (schedules.some(s => s.teacherId === t.id && s.day === dayKey && Number(s.period) === Number(period))) return;
    if (subsToday.some(s => s.substituteTeacherId === t.id && Number(s.period) === Number(period))) return;
    if (Number(period) === 3 && t.shopDutyDays && String(t.shopDutyDays).split(',').map(x => x.trim()).includes(dayKey)) return;

    const sameLA = targetSubj && t.primaryLearningAreaId === targetSubj.learningAreaId;
    const tGrades = String(t.gradeLevels || '').split(',').map(x => x.trim());
    const sameGrade = targetSubj && targetSubj.level && tGrades.includes(String(targetSubj.level).trim());
    let score = 0;
    let badge = '✓ ว่าง';
    if (sameLA && sameGrade) { score = 3; badge = '⭐ ตรงสาย'; }
    else if (sameLA || sameGrade) { score = 2; badge = '👍 เหมาะสม'; }
    else { score = 1; }
    scored.push({ teacher: t, score: score, badge: badge });
  });

  scored.sort((a, b) => b.score - a.score || String(a.teacher.name).localeCompare(String(b.teacher.name)));
  const top = scored.slice(0, 9);

  const bodyContents = [
    { type: 'text', text: `ครูที่ขาด: ${absentTeacher ? absentTeacher.name : '-'}`, size: 'xs', color: '#64748b', wrap: true },
    { type: 'text', text: `วิชา: ${targetSubj ? targetSubj.name : '-'} (${targetCls ? targetCls.name : '-'})`, size: 'xs', weight: 'bold', color: '#0f4c5c', margin: 'xs', wrap: true },
    { type: 'separator', margin: 'md' }
  ];

  if (top.length === 0) {
    bodyContents.push({ type: 'text', text: 'ไม่พบครูที่ว่างในคาบนี้ครับ', size: 'sm', color: '#dc2626', margin: 'md' });
  } else {
    top.forEach(item => {
      bodyContents.push({
        type: 'button',
        style: item.score >= 2 ? 'primary' : 'secondary',
        color: item.score === 3 ? '#15803d' : (item.score === 2 ? '#0284c7' : undefined),
        height: 'sm',
        margin: 'sm',
        action: {
          type: 'postback',
          label: `${item.badge} ${item.teacher.name}`.slice(0, 40),
          data: `action=sub_assign&abs=${encodeURIComponent(absentTeacherId)}&p=${period}&sub=${encodeURIComponent(item.teacher.id)}`
        }
      });
    });
  }

  return {
    type: 'flex',
    altText: `แนะนำครูสอนแทน คาบ ${period}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#0f4c5c', paddingAll: '16px',
        contents: [
          { type: 'text', text: `⭐ ครูแนะนำสอนแทน (คาบ ${period})`, weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: 'เรียงตามกลุ่มสาระฯ และระดับชั้นที่สอน', size: 'xs', color: '#cbd5e1', margin: 'xs' }
        ]
      },
      body: { type: 'box', layout: 'vertical', paddingAll: '16px', contents: bodyContents }
    },
    quickReply: getLineQuickReply_('academic_head')
  };
}

function buildAcademicSubstitutionSummaryFlex_(ss, absentTeacherId) {
  const today = getTodayDateStringBangkok();
  const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
  const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
  const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);
  const subsToday = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.substitutions.name), SHEET_CONFIG.substitutions.headers)
    .filter(s => s.absentTeacherId === absentTeacherId && s.date && String(s.date).split('T')[0] === today)
    .sort((a, b) => Number(a.period) - Number(b.period));

  const absentT = teachers.find(t => t.id === absentTeacherId);
  const absentName = absentT ? absentT.name : '-';
  const dateLabel = new Date(today + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });

  const bubbles = subsToday.slice(0, 10).map(s => {
    const subT = teachers.find(t => t.id === s.substituteTeacherId);
    const subj = subjects.find(x => x.id === s.subjectId);
    const cls = classrooms.find(x => x.id === s.classroomId);
    return {
      type: 'bubble',
      size: 'kilo',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#15803d', paddingAll: '14px',
        contents: [
          { type: 'text', text: `✅ คาบที่ ${s.period} • จัดสอนแทนแล้ว`, weight: 'bold', size: 'sm', color: '#ffffff' },
          { type: 'text', text: dateLabel, size: 'xs', color: '#dcfce7', margin: 'xs' }
        ]
      },
      body: {
        type: 'box', layout: 'vertical', paddingAll: '14px', spacing: 'xs',
        contents: [
          { type: 'text', text: `📌 แทนครู: ${absentName}`, size: 'xs', color: '#475569', wrap: true },
          { type: 'text', text: `📚 วิชา: ${subj ? subj.name : '-'}`, size: 'xs', color: '#1e293b', weight: 'bold', wrap: true },
          { type: 'text', text: `🏫 ห้อง: ${cls ? cls.name : '-'}`, size: 'xs', color: '#475569' },
          { type: 'separator', margin: 'sm' },
          { type: 'text', text: `👤 ครูสอนแทน: ${subT ? subT.name : '-'}`, size: 'sm', weight: 'bold', color: '#0f4c5c', margin: 'sm', wrap: true }
        ]
      },
      footer: {
        type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '12px',
        contents: [
          {
            type: 'button', style: 'primary', color: '#0284c7', height: 'sm',
            action: { type: 'postback', label: '👥 จัดคาบถัดไป', data: `action=sub_teacher&abs=${encodeURIComponent(absentTeacherId)}` }
          },
          {
            type: 'button', style: 'secondary', height: 'sm',
            action: { type: 'postback', label: '📲 ส่งแจ้งเตือน LINE ครู', data: `action=sub_push&id=${encodeURIComponent(s.id)}` }
          }
        ]
      }
    };
  });

  if (bubbles.length === 1) {
    return { type: 'flex', altText: `✅ จัดสอนแทนให้ ${absentName} แล้ว`, contents: bubbles[0], quickReply: getLineQuickReply_('academic_head') };
  }
  return {
    type: 'flex',
    altText: `✅ สรุปจัดสอนแทน ${absentName} (${bubbles.length} คาบ)`,
    contents: { type: 'carousel', contents: bubbles },
    quickReply: getLineQuickReply_('academic_head')
  };
}

function executeAcademicLineAssign_(ss, absentTeacherId, period, subTeacherId, replyToken) {
  const today = getTodayDateStringBangkok();
  const dayKey = getTodayDayKeyBangkok_();
  const schedules = getCachedSheetRows_(ss, 'schedules');
  const targetSch = schedules.find(s => s.teacherId === absentTeacherId && s.day === dayKey && Number(s.period) === Number(period));
  const leavesToday = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.leaves.name), SHEET_CONFIG.leaves.headers)
    .filter(l => l.teacherId === absentTeacherId && l.leaveDate && String(l.leaveDate).split('T')[0] === today);
  const reason = (leavesToday[0] && leavesToday[0].reason) ? leavesToday[0].reason : 'จัดสอนแทนผ่าน LINE';

  // บันทึกข้อมูลการสอนแทน + แจ้งเตือนในเว็บก่อน (ยังไม่ส่งอีเมลเพื่อให้ตอบกลับ LINE ได้ทันที)
  const pendingEmails = [];
  createSubstitutionsInternal_(ss, [{
    absentTeacherId: absentTeacherId,
    substituteTeacherId: subTeacherId,
    date: today,
    period: Number(period),
    subjectId: targetSch ? targetSch.subjectId : '',
    classroomId: targetSch ? targetSch.classroomId : '',
    reason: reason
  }], { deferEmailList: pendingEmails });

  // อัปเดตสถานะใบลาของวันนี้เป็น arranged อัตโนมัติ
  if (leavesToday.length > 0) {
    const leaveSheet = getSheet(ss, SHEET_CONFIG.leaves.name);
    const lHeaders = SHEET_CONFIG.leaves.headers;
    const lData = leaveSheet.getDataRange().getValues();
    const idCol = lHeaders.indexOf('id');
    const stCol = lHeaders.indexOf('status');
    leavesToday.forEach(lt => {
      for (let i = 1; i < lData.length; i++) {
        if (lData[i][idCol] === lt.id && lData[i][stCol] !== 'arranged') {
          leaveSheet.getRange(i + 1, stCol + 1).setValue('arranged');
        }
      }
    });
  }

  // ตอบกลับ LINE ทันทีก่อน แล้วค่อยส่งอีเมลตามหลัง (ลดเวลาหน่วง 2-3 วินาที)
  const summaryFlex = buildAcademicSubstitutionSummaryFlex_(ss, absentTeacherId);
  if (replyToken) {
    replyLineMessages(replyToken, [summaryFlex]);
  }
  pendingEmails.forEach(mail => {
    try { MailApp.sendEmail(mail); } catch (e) { Logger.log('Deferred email error: ' + e.message); }
  });
  return summaryFlex;
}

// --- GITHUB PAGES JSON API ROUTER + LINE WEBHOOK ENTRY POINT ---
function handleGitHubPagesApi_(body) {
  const apiAllowlist = {
    getPublicConfig: getPublicConfig,
    checkLogin: checkLogin,
    logoutSession: logoutSession,
    registerNewUser: registerNewUser,
    getAllData: getAllData,
    saveItem: saveItem,
    deleteItem: deleteItem,
    batchImportItems: batchImportItems,
    importSchedules: importSchedules,
    importSchedulesCSV: importSchedulesCSV,
    saveSchedules: saveSchedules,
    createSubstitutions: createSubstitutions,
    createLeaveRequest: createLeaveRequest,
    createLeaveRequestsRange: createLeaveRequestsRange,
    updateLeaveStatus: updateLeaveStatus,
    createSwapRequest: createSwapRequest,
    respondToSwapRequest: respondToSwapRequest,
    markNotificationAsRead: markNotificationAsRead,
    saveSetting: saveSetting,
    saveMultipleSettings: saveMultipleSettings,
    uploadLogoToDrive: uploadLogoToDrive,
    getLogoBase64: getLogoBase64,
    getLeaveFormHtmlForPrint: getLeaveFormHtmlForPrint,
    getSwapReportHtmlForPrint: getSwapReportHtmlForPrint,
    generateSubstitutionReportAsPdf: generateSubstitutionReportAsPdf,
    generateSwapReportAsPdf: generateSwapReportAsPdf,
    getLineAdminConfig: getLineAdminConfig,
    saveLineAdminConfig: saveLineAdminConfig,
    unbindLineTeacher: unbindLineTeacher,
    testSendLineGroup: testSendLineGroup,
    createAndActivateRichMenu: createAndActivateRichMenu,
    sendSubstitutionLineAlert: sendSubstitutionLineAlert,
    updateMyProfile: updateMyProfile,
    reorderUsers: reorderUsers,
    syncTeachersSheet: syncTeachersSheet,
    getLeaveById: getLeaveById,
    updateLeaveDetails: updateLeaveDetails
  };

  const fn = apiAllowlist[body.action];
  if (!fn) {
    return ContentService.createTextOutput(JSON.stringify({
      ok: false,
      error: 'Unknown API action: ' + body.action
    })).setMimeType(ContentService.MimeType.JSON);
  }
  const args = Array.isArray(body.args) ? body.args : [];
  const result = fn.apply(null, args);
  return ContentService.createTextOutput(JSON.stringify({
    ok: true,
    result: result
  })).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');

    // หากเป็นคำขอ API จากหน้าเว็บ GitHub Pages (มี field action)
    if (body && typeof body.action === 'string' && !body.events) {
      return handleGitHubPagesApi_(body);
    }

    const settings = getSettings();
    if (settings.enforceWebhookSecret === 'true') {
      const hookParam = (e && e.parameter && e.parameter.hook) ? String(e.parameter.hook) : '';
      if (hookParam !== getWebhookSecret_()) {
        Logger.log('LINE webhook rejected: invalid ?hook= parameter');
        return ContentService.createTextOutput(JSON.stringify({ status: 'unauthorized' })).setMimeType(ContentService.MimeType.JSON);
      }
    }

    const events = body.events || [];
    const ss = getSpreadsheet_();

    events.forEach(event => {
      // 1. กลุ่ม LINE (โหมดเงียบทางเดียว): ดักจับ Group ID อัตโนมัติ และไม่ตอบโต้แชทในกลุ่ม
      if (event.source && event.source.type === 'group' && event.source.groupId) {
        if (settings.lineGroupId !== event.source.groupId) {
          saveMultipleSettingsInternal_([{ key: 'lineGroupId', value: event.source.groupId }]);
          settings.lineGroupId = event.source.groupId;
          Logger.log('บันทึก LINE Group ID ใหม่: ' + event.source.groupId);
        }
        return;
      }

      // 2. แชทส่วนตัว 1-ต่อ-1 กับครู (ใช้ CacheService ลดเวลาโหลดชีตและไม่ดึง Profile API ซ้ำ)
      if (!event.source || event.source.type !== 'user') return;
      const lineUserId = event.source.userId || '';
      const cachedUser = getCachedLineUser_(ss, lineUserId);
      let boundTeacher = cachedUser.teacher;
      const boundRole = cachedUser.role;
      const isExecutive = (boundRole === 'executive' || boundRole === 'admin');
      const isAcademic = (boundRole === 'academic_head' || boundRole === 'admin');

      // จัดการปุ่ม Postback (การกดปุ่มจัดสอนแทนใน Flex Card)
      if (event.type === 'postback' && event.postback && event.postback.data) {
        if (!boundTeacher) {
          replyLineMessages(event.replyToken, [buildWelcomeVerifyFlex_(settings.schoolName, true)]);
          return;
        }
        const params = parsePostbackData_(event.postback.data);
        if (params.action === 'sub_teacher' && isAcademic) {
          replyLineMessages(event.replyToken, [buildAcademicTeacherScheduleFlex_(ss, params.abs)]);
          return;
        }
        if (params.action === 'sub_period' && isAcademic) {
          replyLineMessages(event.replyToken, [buildAcademicRecommendSubsFlex_(ss, params.abs, params.p)]);
          return;
        }
        if (params.action === 'sub_assign' && isAcademic) {
          executeAcademicLineAssign_(ss, params.abs, params.p, params.sub, event.replyToken);
          return;
        }
        if (params.action === 'sub_push' && isAcademic && params.id) {
          const allSubs = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.substitutions.name), SHEET_CONFIG.substitutions.headers);
          const targetSub = allSubs.find(s => s.id === params.id);
          if (targetSub) {
            const bindSheet = getSheet(ss, SHEET_CONFIG.lineBindings.name);
            const bindings = sheetDataToObjectArray(bindSheet, SHEET_CONFIG.lineBindings.headers);
            const tBindings = bindings.filter(b => b.teacherId === targetSub.substituteTeacherId && b.lineUserId);
            const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
            const subjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
            const classrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);
            const subT = teachers.find(t => t.id === targetSub.substituteTeacherId);
            const absT = teachers.find(t => t.id === targetSub.absentTeacherId);
            const subj = subjects.find(s => s.id === targetSub.subjectId);
            const cls = classrooms.find(c => c.id === targetSub.classroomId);
            const dateStr = targetSub.date ? new Date(String(targetSub.date).split('T')[0] + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';
            if (tBindings.length > 0) {
              const flexMsg = buildSubstitutionNotifyFlex_(subT ? subT.name : '-', absT ? absT.name : '-', dateStr, targetSub.reason || '', [{
                period: targetSub.period,
                subjectName: subj ? subj.name : '-',
                classroomName: cls ? cls.name : '-'
              }]);
              tBindings.forEach(b => pushLineToUser_(b.lineUserId, [flexMsg]));
              replyLineMessages(event.replyToken, [{ type: 'text', text: `📲 ส่งแจ้งเตือน LINE ถึง ครู${subT ? subT.name : ''} เรียบร้อยแล้ว`, quickReply: getLineQuickReply_(boundRole) }]);
            } else {
              replyLineMessages(event.replyToken, [{ type: 'text', text: `⚠️ ครู${subT ? subT.name : ''} ยังไม่ได้ผูกบัญชี LINE OA ครับ (ระบบส่งแจ้งเตือนทางเว็บและอีเมลให้แล้ว)`, quickReply: getLineQuickReply_(boundRole) }]);
            }
          }
          return;
        }
        return;
      }

      if (event.type === 'follow') {
        if (boundTeacher) {
          replyLineMessages(event.replyToken, [buildTeacherMainMenuMessage_(boundTeacher.name, settings.webAppUrl, boundRole)]);
        } else {
          replyLineMessages(event.replyToken, [buildWelcomeVerifyFlex_(settings.schoolName, false)]);
        }
        return;
      }

      if (event.type !== 'message' || !event.message || event.message.type !== 'text') return;
      const text = (event.message.text || '').trim();

      const bindMatch = text.match(/^(?:ผูกบัญชี|ยืนยันตัวตน|bind)\s+(.+)$/i);
      if (bindMatch || (!boundTeacher && /^[a-zA-Z0-9._-]{3,30}$/.test(text))) {
        const identifier = bindMatch ? bindMatch[1] : text;
        let displayName = lineUserId;
        try {
          const token = getLineChannelAccessToken();
          if (token && lineUserId) {
            const profileRes = UrlFetchApp.fetch(`https://api.line.me/v2/bot/profile/${lineUserId}`, {
              headers: { 'Authorization': 'Bearer ' + token },
              muteHttpExceptions: true
            });
            const profile = JSON.parse(profileRes.getContentText());
            if (profile.displayName) displayName = profile.displayName;
          }
        } catch (profileErr) {}
        const bindRes = bindLineTeacher_(ss, lineUserId, displayName, identifier);
        if (bindRes.ok) {
          const newRole = getLineUserRole_(ss, bindRes.teacher);
          replyLineMessages(event.replyToken, [
            { type: 'text', text: `✅ ยืนยันตัวตนสำเร็จ!\nเชื่อมต่อกับบัญชีครู: ${bindRes.teacher.name} เรียบร้อยแล้ว` },
            buildTeacherMainMenuMessage_(bindRes.teacher.name, settings.webAppUrl, newRole)
          ]);
        } else {
          replyLineMessage(event.replyToken, `❌ ${bindRes.message}`);
        }
        return;
      }

      if (!boundTeacher) {
        replyLineMessages(event.replyToken, [buildWelcomeVerifyFlex_(settings.schoolName, true)]);
        return;
      }

      if (/^(ยกเลิก|cancel)$/i.test(text)) {
        CacheService.getScriptCache().remove('line_leave_' + lineUserId);
        replyLineMessages(event.replyToken, [{
          type: 'text',
          text: '❌ ยกเลิกการทำรายการแล้วครับ กดเลือกเมนูด้านล่างได้เลย',
          quickReply: getLineQuickReply_()
        }]);
        return;
      }

      // ตรวจสอบว่ากำลังอยู่ในขั้นตอนการแจ้งลาทีละขั้น (Interactive Wizard) หรือไม่
      if (handleLeaveWizard_(event, lineUserId, boundTeacher, text)) {
        return;
      }

      if (/^(เมนู|menu|สวัสดี|help|ช่วยเหลือ)$/i.test(text)) {
        replyLineMessages(event.replyToken, [buildTeacherMainMenuMessage_(boundTeacher.name, settings.webAppUrl, boundRole)]);
        return;
      }

      if (/^จัดสอนแทน$/i.test(text) && isAcademic) {
        replyLineMessages(event.replyToken, [buildAcademicLeaveTeachersFlex_(ss)]);
        return;
      }

      if (isExecutive) {
        if (/^(สรุปการลาวันนี้|ใครลาวันนี้)$/i.test(text)) {
          replyLineMessages(event.replyToken, [formatExecutiveTodayLeavesFlex_(ss)]);
          return;
        }
        if (/^สรุปการลาเดือนนี้$/i.test(text)) {
          replyLineMessages(event.replyToken, [formatExecutiveMonthLeavesFlex_(ss)]);
          return;
        }
        if (/^วิธีเช็คข้อมูลผู้บริหาร$/i.test(text)) {
          replyLineMessages(event.replyToken, [{
            type: 'text',
            text: `👔 คำสั่งสำหรับผู้บริหาร:\n• พิมพ์ "ใครลาวันนี้" หรือ "สรุปการลาวันนี้"\n• พิมพ์ "สรุปการลาเดือนนี้"\n• พิมพ์ "เช็คการลา <ชื่อครู>" (เช่น เช็คการลา สมชาย)\n• พิมพ์ "ตารางสอน <ชื่อครู>"`,
            quickReply: getLineQuickReply_(true)
          }]);
          return;
        }
        const checkLeaveMatch = text.match(/^(?:เช็คการลา|ประวัติการลา)\s+(.+)$/i);
        if (checkLeaveMatch) {
          replyLineMessages(event.replyToken, [formatExecutiveSearchTeacherLeaveFlex_(ss, checkLeaveMatch[1])]);
          return;
        }
        const checkSchedMatch = text.match(/^ตารางสอน\s+(.+)$/i);
        if (checkSchedMatch) {
          replyLineMessages(event.replyToken, [formatExecutiveSearchTeacherScheduleFlex_(ss, checkSchedMatch[1])]);
          return;
        }
      }

      if (/^ตารางสอนวันนี้$/i.test(text)) {
        replyLineMessages(event.replyToken, [formatTeacherScheduleFlex_(ss, boundTeacher, true)]);
        return;
      }

      if (/^(ตารางสอนทั้งหมด|ตารางสอน)$/i.test(text)) {
        replyLineMessages(event.replyToken, [formatTeacherScheduleFlex_(ss, boundTeacher, false)]);
        return;
      }

      if (/^(รายการสอนแทนของฉัน|สอนแทนของฉัน|สอนแทน)$/i.test(text)) {
        replyLineMessages(event.replyToken, [formatTeacherSubstitutionsFlex_(ss, boundTeacher)]);
        return;
      }

      if (/^(ประวัติการลาของฉัน|สถานะการลา|ประวัติการลา)$/i.test(text)) {
        replyLineMessages(event.replyToken, [formatTeacherLeavesFlex_(ss, boundTeacher)]);
        return;
      }

      if (/^(แจ้งลา|ขอลา|วิธีแจ้งลาผ่านไลน์|วิธีแจ้งลา)$/i.test(text)) {
        startLeaveWizard_(event, lineUserId, boundTeacher);
        return;
      }

      if (/^ยกเลิกผูกบัญชี$/i.test(text)) {
        unbindLineByUserId_(ss, lineUserId);
        replyLineMessage(event.replyToken, '🔓 ยกเลิกการผูกบัญชี LINE OA เรียบร้อยแล้ว หากต้องการเชื่อมต่อใหม่พิมพ์: ผูกบัญชี <ชื่อผู้ใช้>');
        return;
      }

      try {
        const parsedLeave = tryParseLeaveFromLineMessage(text, boundTeacher);
        if (parsedLeave) {
          const leaveResult = createLeaveRequestsRangeInternal_({
            teacherId: parsedLeave.teacherId,
            leaveStartDate: parsedLeave.startDate,
            leaveEndDate: parsedLeave.endDate,
            reason: 'แจ้งผ่าน LINE',
            leaveType: parsedLeave.leaveType,
            leavePeriod: parsedLeave.leavePeriod,
            contactPhone: '',
            contactAddress: ''
          });
          const periodText = parsedLeave.leavePeriod === 'morning' ? 'ครึ่งวันเช้า' : (parsedLeave.leavePeriod === 'afternoon' ? 'ครึ่งวันบ่าย' : 'เต็มวัน');
          const dateFmtOptions = { day: 'numeric', month: 'long', year: 'numeric' };
          const dateRangeText = parsedLeave.startDate === parsedLeave.endDate
            ? new Date(parsedLeave.startDate + 'T12:00:00').toLocaleDateString('th-TH', dateFmtOptions)
            : `${new Date(parsedLeave.startDate + 'T12:00:00').toLocaleDateString('th-TH', dateFmtOptions)} ถึง ${new Date(parsedLeave.endDate + 'T12:00:00').toLocaleDateString('th-TH', dateFmtOptions)}`;
          if (leaveResult.status === 'success') {
            const daysCount = leaveResult.data ? leaveResult.data.length : 1;
            const confirmText = `✅ บันทึกการลาให้ ${parsedLeave.teacherName} เรียบร้อยแล้ว\nประเภท: ลา${parsedLeave.leaveType}\nช่วงเวลา: ${parsedLeave.startDate === parsedLeave.endDate ? periodText : `เต็มวัน (${daysCount} วัน)`}\nวันที่: ${dateRangeText}`;
            const newLeaveId = (leaveResult.data && leaveResult.data[0]) ? leaveResult.data[0].id : null;
            if (newLeaveId) {
              const btnMsg = buildLeaveDetailsButtonMessage(newLeaveId);
              btnMsg.quickReply = getLineQuickReply_();
              replyLineMessages(event.replyToken, [
                { type: 'text', text: confirmText },
                btnMsg
              ]);
            } else {
              replyLineMessages(event.replyToken, [{ type: 'text', text: confirmText, quickReply: getLineQuickReply_() }]);
            }
          } else {
            replyLineMessages(event.replyToken, [{ type: 'text', text: `⚠️ บันทึกการลาไม่สำเร็จ: ${leaveResult.message || 'ไม่ทราบสาเหตุ'}`, quickReply: getLineQuickReply_() }]);
          }
          return;
        }
      } catch (parseErr) {
        Logger.log('ไม่สามารถตีความ/บันทึกการลาจากข้อความ LINE ได้: ' + parseErr);
      }

      replyLineMessages(event.replyToken, [{
        type: 'text',
        text: `สวัสดีครับครู ${boundTeacher.name} กดเลือกเมนูด้านล่าง หรือพิมพ์ "เมนู" เพื่อดูบริการทั้งหมดครับ`,
        quickReply: getLineQuickReply_()
      }]);
    });

    return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    Logger.log('LINE webhook error: ' + error.toString());
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: error.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

// --- INTERACTIVE LEAVE WIZARD (ตอบกลับทีละขั้นพร้อม Quick Reply + Flex Card) ---
function startLeaveWizard_(event, lineUserId, teacher) {
  const state = { step: 'waiting_type', teacherId: teacher.id, teacherName: teacher.name };
  CacheService.getScriptCache().put('line_leave_' + lineUserId, JSON.stringify(state), 600);
  replyLineMessages(event.replyToken, [{
    type: 'text',
    text: `📝 แจ้งลางาน\nครู: ${teacher.name}\n\nกรุณาเลือกประเภทการลาด้านล่างครับ:`,
    quickReply: {
      items: [
        { type: 'action', action: { type: 'message', label: '🤒 ลาป่วย', text: 'ลาป่วย' } },
        { type: 'action', action: { type: 'message', label: '📋 ลากิจส่วนตัว', text: 'ลากิจส่วนตัว' } },
        { type: 'action', action: { type: 'message', label: '🏛️ ไปราชการ', text: 'ไปราชการ' } },
        { type: 'action', action: { type: 'message', label: '👶 ลาคลอดบุตร', text: 'ลาคลอดบุตร' } },
        { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
      ]
    }
  }]);
}

function parseWizardDateRange_(text) {
  const cleaned = String(text || '').trim();
  if (/^วันนี้$/i.test(cleaned)) {
    const today = getTodayDateStringBangkok();
    return { startDate: today, endDate: today };
  }
  if (/^พรุ่งนี้$/i.test(cleaned)) {
    const tmr = Utilities.formatDate(new Date(Date.now() + 86400000), 'Asia/Bangkok', 'yyyy-MM-dd');
    return { startDate: tmr, endDate: tmr };
  }
  const currentBkkYear = parseInt(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy'), 10);
  const toGreg = (d, m, yStr) => {
    let year = yStr ? parseInt(yStr, 10) : currentBkkYear + 543;
    if (year > 2400) year -= 543;
    return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  const rangeMatch = cleaned.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*(?:-|–|ถึง|to)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (rangeMatch) {
    return {
      startDate: toGreg(rangeMatch[1], rangeMatch[2], rangeMatch[3]),
      endDate: toGreg(rangeMatch[4], rangeMatch[5], rangeMatch[6] || rangeMatch[3])
    };
  }
  const singleMatch = cleaned.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (singleMatch) {
    const dStr = toGreg(singleMatch[1], singleMatch[2], singleMatch[3]);
    return { startDate: dStr, endDate: dStr };
  }
  return null;
}

function buildLeaveSummaryFlexMessage_(teacherName, leaveType, dateRangeText, periodText, reason) {
  return {
    type: 'flex',
    altText: `✅ บันทึกใบลาให้ ${teacherName} เรียบร้อยแล้ว`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#15803d',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: '✅ บันทึกใบลาเข้าสู่ระบบแล้ว', weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: 'ข้อมูลถูกส่งเข้าเว็บฝ่ายวิชาการและแจ้งเตือนอัตโนมัติ', size: 'xs', color: '#dcfce7', margin: 'xs', wrap: true }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: `👤 ครู: ${teacherName}`, size: 'sm', color: '#1e293b', wrap: true },
          { type: 'text', text: `📌 ประเภท: ลา${leaveType}`, size: 'sm', color: '#1e293b', wrap: true },
          { type: 'text', text: `📅 วันที่: ${dateRangeText}`, size: 'sm', color: '#1e293b', wrap: true },
          { type: 'text', text: `⏰ ช่วงเวลา: ${periodText}`, size: 'sm', color: '#1e293b', wrap: true },
          { type: 'text', text: `📝 รายละเอียด: ${reason}`, size: 'sm', color: '#1e293b', wrap: true },
          { type: 'separator', margin: 'md' },
          { type: 'text', text: 'สถานะ: รอฝ่ายวิชาการ/บุคลากรตรวจสอบรับทราบ', size: 'xs', color: '#d97706', margin: 'md', wrap: true }
        ]
      }
    },
    quickReply: getLineQuickReply_()
  };
}

function handleLeaveWizard_(event, lineUserId, teacher, text) {
  const cache = CacheService.getScriptCache();
  const key = 'line_leave_' + lineUserId;
  const raw = cache.get(key);
  if (!raw) return false;

  let state;
  try { state = JSON.parse(raw); } catch (e) { return false; }

  if (state.step === 'waiting_type') {
    let leaveType = '';
    if (/ป่วย/.test(text)) leaveType = 'ป่วย';
    else if (/กิจ/.test(text)) leaveType = 'กิจส่วนตัว';
    else if (/ราชการ/.test(text)) leaveType = 'ไปราชการ';
    else if (/คลอด/.test(text)) leaveType = 'คลอดบุตร';

    if (!leaveType) {
      replyLineMessages(event.replyToken, [{
        type: 'text',
        text: 'กรุณากดเลือกประเภทการลาจากปุ่มด้านล่างครับ:',
        quickReply: {
          items: [
            { type: 'action', action: { type: 'message', label: '🤒 ลาป่วย', text: 'ลาป่วย' } },
            { type: 'action', action: { type: 'message', label: '📋 ลากิจส่วนตัว', text: 'ลากิจส่วนตัว' } },
            { type: 'action', action: { type: 'message', label: '🏛️ ไปราชการ', text: 'ไปราชการ' } },
            { type: 'action', action: { type: 'message', label: '👶 ลาคลอดบุตร', text: 'ลาคลอดบุตร' } },
            { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
          ]
        }
      }]);
      return true;
    }

    state.leaveType = leaveType;
    state.step = 'waiting_date';
    cache.put(key, JSON.stringify(state), 600);
    replyLineMessages(event.replyToken, [{
      type: 'text',
      text: `📌 ประเภท: ลา${leaveType}\nกรุณาเลือกวันที่ (หรือพิมพ์วันที่ เช่น 20/12 หรือ 20/12-22/12):`,
      quickReply: {
        items: [
          { type: 'action', action: { type: 'message', label: '📅 วันนี้', text: 'วันนี้' } },
          { type: 'action', action: { type: 'message', label: '📆 พรุ่งนี้', text: 'พรุ่งนี้' } },
          { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
        ]
      }
    }]);
    return true;
  }

  if (state.step === 'waiting_date') {
    const parsed = parseWizardDateRange_(text);
    if (!parsed) {
      replyLineMessages(event.replyToken, [{
        type: 'text',
        text: 'รูปแบบวันที่ไม่ถูกต้องครับ กรุณากดปุ่ม "วันนี้" / "พรุ่งนี้" หรือพิมพ์ เช่น 20/12 หรือ 20/12-22/12',
        quickReply: {
          items: [
            { type: 'action', action: { type: 'message', label: '📅 วันนี้', text: 'วันนี้' } },
            { type: 'action', action: { type: 'message', label: '📆 พรุ่งนี้', text: 'พรุ่งนี้' } },
            { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
          ]
        }
      }]);
      return true;
    }

    state.startDate = parsed.startDate;
    state.endDate = parsed.endDate;
    const dateFmtOptions = { day: 'numeric', month: 'short', year: 'numeric' };
    const dateLabel = state.startDate === state.endDate
      ? new Date(state.startDate + 'T12:00:00').toLocaleDateString('th-TH', dateFmtOptions)
      : `${new Date(state.startDate + 'T12:00:00').toLocaleDateString('th-TH', dateFmtOptions)} - ${new Date(state.endDate + 'T12:00:00').toLocaleDateString('th-TH', dateFmtOptions)}`;
    state.dateRangeText = dateLabel;

    if (state.startDate === state.endDate) {
      state.step = 'waiting_period';
      cache.put(key, JSON.stringify(state), 600);
      replyLineMessages(event.replyToken, [{
        type: 'text',
        text: `📅 วันที่: ${dateLabel}\nกรุณาเลือกช่วงเวลาที่ลา:`,
        quickReply: {
          items: [
            { type: 'action', action: { type: 'message', label: '☀️ เต็มวัน', text: 'เต็มวัน' } },
            { type: 'action', action: { type: 'message', label: '🌅 ครึ่งวันเช้า', text: 'ครึ่งวันเช้า' } },
            { type: 'action', action: { type: 'message', label: '🌇 ครึ่งวันบ่าย', text: 'ครึ่งวันบ่าย' } },
            { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
          ]
        }
      }]);
    } else {
      state.leavePeriod = 'full';
      state.step = 'waiting_reason';
      cache.put(key, JSON.stringify(state), 600);
      replyLineMessages(event.replyToken, [{
        type: 'text',
        text: `📅 วันที่: ${dateLabel} (เต็มวัน)\nกรุณาพิมพ์เหตุผลการลาได้เลยครับ:`,
        quickReply: {
          items: [
            { type: 'action', action: { type: 'message', label: '🤒 ไม่สบาย/มีไข้', text: 'ไม่สบาย/มีไข้' } },
            { type: 'action', action: { type: 'message', label: '🏥 พบแพทย์', text: 'พบแพทย์' } },
            { type: 'action', action: { type: 'message', label: '🏠 ธุระส่วนตัว', text: 'ธุระส่วนตัว' } },
            { type: 'action', action: { type: 'message', label: '⏭️ ไม่ระบุเหตุผล', text: 'ไม่ระบุเหตุผล' } },
            { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
          ]
        }
      }]);
    }
    return true;
  }

  if (state.step === 'waiting_period') {
    let period = '';
    if (/เช้า/.test(text)) period = 'morning';
    else if (/บ่าย/.test(text)) period = 'afternoon';
    else if (/เต็ม/.test(text)) period = 'full';

    if (!period) {
      replyLineMessages(event.replyToken, [{
        type: 'text',
        text: 'กรุณาเลือกช่วงเวลาจากปุ่มด้านล่างครับ:',
        quickReply: {
          items: [
            { type: 'action', action: { type: 'message', label: '☀️ เต็มวัน', text: 'เต็มวัน' } },
            { type: 'action', action: { type: 'message', label: '🌅 ครึ่งวันเช้า', text: 'ครึ่งวันเช้า' } },
            { type: 'action', action: { type: 'message', label: '🌇 ครึ่งวันบ่าย', text: 'ครึ่งวันบ่าย' } },
            { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
          ]
        }
      }]);
      return true;
    }

    state.leavePeriod = period;
    state.step = 'waiting_reason';
    cache.put(key, JSON.stringify(state), 600);
    replyLineMessages(event.replyToken, [{
      type: 'text',
      text: `📅 วันที่: ${state.dateRangeText}\nกรุณาพิมพ์อาการป่วย / เหตุผลการลา ได้เลยครับ:`,
      quickReply: {
        items: [
          { type: 'action', action: { type: 'message', label: '🤒 ไม่สบาย/มีไข้', text: 'ไม่สบาย/มีไข้' } },
          { type: 'action', action: { type: 'message', label: '🏥 พบแพทย์', text: 'พบแพทย์' } },
          { type: 'action', action: { type: 'message', label: '🏠 ธุระส่วนตัว', text: 'ธุระส่วนตัว' } },
          { type: 'action', action: { type: 'message', label: '⏭️ ไม่ระบุเหตุผล', text: 'ไม่ระบุเหตุผล' } },
          { type: 'action', action: { type: 'message', label: '❌ ยกเลิก', text: 'ยกเลิก' } }
        ]
      }
    }]);
    return true;
  }

  if (state.step === 'waiting_reason') {
    const reason = (text === 'ไม่ระบุเหตุผล' || text === '-') ? 'แจ้งผ่าน LINE' : text;
    cache.remove(key);

    const leaveResult = createLeaveRequestsRangeInternal_({
      teacherId: teacher.id,
      leaveStartDate: state.startDate,
      leaveEndDate: state.endDate,
      reason: reason,
      leaveType: state.leaveType,
      leavePeriod: state.leavePeriod || 'full',
      contactPhone: '',
      contactAddress: ''
    });

    if (leaveResult.status === 'success') {
      const periodText = state.leavePeriod === 'morning' ? 'ครึ่งวันเช้า' : (state.leavePeriod === 'afternoon' ? 'ครึ่งวันบ่าย' : 'เต็มวัน');
      replyLineMessages(event.replyToken, [
        buildLeaveSummaryFlexMessage_(teacher.name, state.leaveType, state.dateRangeText, periodText, reason)
      ]);
    } else {
      replyLineMessages(event.replyToken, [{
        type: 'text',
        text: `⚠️ บันทึกการลาไม่สำเร็จ: ${leaveResult.message || 'ไม่ทราบสาเหตุ'}`,
        quickReply: getLineQuickReply_()
      }]);
    }
    return true;
  }

  return false;
}

function pushLineToUser_(lineUserId, messages) {
  try {
    const token = getLineChannelAccessToken();
    if (!token || !lineUserId || !messages || messages.length === 0) return;
    UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + token },
      payload: JSON.stringify({ to: lineUserId, messages: messages }),
      muteHttpExceptions: true
    });
  } catch (e) {
    Logger.log('pushLineToUser_ error: ' + e.toString());
  }
}

function buildSubstitutionNotifyFlex_(subTeacherName, absentTeacherName, dateStr, reason, items) {
  const reasonNote = (reason && String(reason).trim() !== '') ? ` (${String(reason).trim()})` : '';
  const periodRows = items.map((item, idx) => ({
    type: 'box',
    layout: 'vertical',
    margin: idx === 0 ? 'sm' : 'md',
    spacing: 'xs',
    contents: [
      { type: 'text', text: `⏰ คาบที่ ${item.period} • วิชา: ${item.subjectName}`, weight: 'bold', size: 'sm', color: '#0f4c5c', wrap: true },
      { type: 'text', text: `🏫 ห้อง: ${item.classroomName}`, size: 'xs', color: '#475569', wrap: true }
    ]
  }));

  return {
    type: 'flex',
    altText: `🔔 แจ้งมอบหมายสอนแทน ครู${absentTeacherName} (${dateStr})`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#0f4c5c',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: '🔔 แจ้งมอบหมายสอนแทน', weight: 'bold', size: 'md', color: '#ffffff' },
          { type: 'text', text: `เรียน ครู${subTeacherName}`, size: 'xs', color: '#cbd5e1', margin: 'xs', wrap: true }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        spacing: 'sm',
        contents: [
          { type: 'text', text: `📅 วันที่: ${dateStr}`, size: 'sm', weight: 'bold', color: '#1e293b' },
          { type: 'text', text: `📌 เนื่องจาก ครู${absentTeacherName} ลา${reasonNote} จึงได้จัดให้คุณครูเข้าสอนแทน ดังนี้:`, size: 'sm', color: '#334155', wrap: true },
          { type: 'separator', margin: 'md' },
          ...periodRows
        ]
      }
    },
    quickReply: getLineQuickReply_()
  };
}

// ส่งข้อความแจ้งเตือนเข้ากลุ่ม LINE (โหมดลำโพงทางเดียว)
function sendLineMessage(text) {
  try {
    const token = getLineChannelAccessToken();
    if (!token) {
      Logger.log('ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน Script Properties จึงข้ามการส่ง LINE');
      return { status: 'skipped', message: 'ยังไม่ได้ตั้งค่า LINE Channel Access Token' };
    }

    const settings = getSettings();
    if (settings.lineNotifyGroupEnabled === 'false') {
      return { status: 'skipped', message: 'ปิดการส่งแจ้งเตือนเข้ากลุ่ม LINE ไว้ในตั้งค่า' };
    }
    const groupId = settings.lineGroupId;

    const payload = groupId
      ? { to: groupId, messages: [{ type: 'text', text: text }] }
      : { messages: [{ type: 'text', text: text }] };
    const endpoint = groupId
      ? 'https://api.line.me/v2/bot/message/push'
      : 'https://api.line.me/v2/bot/message/broadcast';

    const response = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + token },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const code = response.getResponseCode();
    if (code === 200) {
      return { status: 'success' };
    } else {
      Logger.log('ส่งข้อความ LINE ไม่สำเร็จ (' + code + '): ' + response.getContentText());
      return { status: 'error', message: response.getContentText() };
    }
  } catch (error) {
    Logger.log('sendLineMessage error: ' + error.toString());
    return { status: 'error', message: error.toString() };
  }
}

function getLineAdminConfig(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  try {
    const ss = getSpreadsheet_();
    const settings = getSettings();
    const serviceUrl = ScriptApp.getService().getUrl() || '';
    const secret = getWebhookSecret_();
    const webhookUrl = serviceUrl ? `${serviceUrl}?hook=${secret}` : `?hook=${secret}`;

    const bindSheet = getSheet(ss, SHEET_CONFIG.lineBindings.name);
    ensureHeaders(bindSheet, SHEET_CONFIG.lineBindings.headers);
    const bindings = sheetDataToObjectArray(bindSheet, SHEET_CONFIG.lineBindings.headers);
    const teachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
    const enrichedBindings = bindings.map(b => {
      const t = teachers.find(x => x.id === b.teacherId);
      return {
        id: b.id,
        lineUserId: b.lineUserId,
        lineDisplayName: b.lineDisplayName,
        teacherId: b.teacherId,
        teacherName: t ? t.name : '-',
        linkedAt: b.linkedAt
      };
    });

    return {
      status: 'success',
      data: {
        webhookUrl: webhookUrl,
        enforceWebhookSecret: settings.enforceWebhookSecret === 'true',
        hasChannelToken: !!getLineChannelAccessToken(),
        lineGroupId: settings.lineGroupId || '',
        lineOaLink: settings.lineOaLink || '',
        webAppUrl: settings.webAppUrl || serviceUrl,
        lineNotifyGroupEnabled: settings.lineNotifyGroupEnabled !== 'false',
        richMenuId: settings.richMenuId || '',
        bindings: enrichedBindings
      }
    };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function createAndActivateRichMenu(base64Png, token, customWebAppUrl) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  try {
    const channelToken = getLineChannelAccessToken();
    if (!channelToken) {
      return { status: 'error', message: 'กรุณาบันทึก LINE Channel Access Token ก่อนสร้าง Rich Menu' };
    }
    const settings = getSettings();
    const webAppUrl = (customWebAppUrl && String(customWebAppUrl).trim())
      || settings.webAppUrl
      || ScriptApp.getService().getUrl()
      || 'https://line.me';
    if (customWebAppUrl && String(customWebAppUrl).trim()) {
      saveMultipleSettingsInternal_([{ key: 'webAppUrl', value: String(customWebAppUrl).trim() }]);
    }

    // 1. สร้างโครงสร้าง Rich Menu (2500 x 1686, 3 คอลัมน์ x 2 แถว)
    const richMenuDef = {
      size: { width: 2500, height: 1686 },
      selected: true,
      name: 'TeacherSubstitutionMenu',
      chatBarText: 'เมนูครู',
      areas: [
        { bounds: { x: 0, y: 0, width: 833, height: 843 }, action: { type: 'message', text: 'ตารางสอนวันนี้' } },
        { bounds: { x: 833, y: 0, width: 834, height: 843 }, action: { type: 'message', text: 'แจ้งลา' } },
        { bounds: { x: 1667, y: 0, width: 833, height: 843 }, action: { type: 'message', text: 'รายการสอนแทนของฉัน' } },
        { bounds: { x: 0, y: 843, width: 833, height: 843 }, action: { type: 'message', text: 'ตารางสอนทั้งหมด' } },
        { bounds: { x: 833, y: 843, width: 834, height: 843 }, action: { type: 'message', text: 'ประวัติการลาของฉัน' } },
        { bounds: { x: 1667, y: 843, width: 833, height: 843 }, action: { type: 'uri', uri: webAppUrl } }
      ]
    };

    const createRes = UrlFetchApp.fetch('https://api.line.me/v2/bot/richmenu', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'Authorization': 'Bearer ' + channelToken },
      payload: JSON.stringify(richMenuDef),
      muteHttpExceptions: true
    });
    if (createRes.getResponseCode() !== 200) {
      return { status: 'error', message: 'สร้าง Rich Menu ไม่สำเร็จ: ' + createRes.getContentText() };
    }
    const richMenuId = JSON.parse(createRes.getContentText()).richMenuId;

    // 2. อัปโหลดรูปภาพ PNG (2500x1686) ที่สร้างจากหน้าเว็บ
    const cleanBase64 = String(base64Png || '').replace(/^data:image\/\w+;base64,/, '');
    const imgBlob = Utilities.newBlob(Utilities.base64Decode(cleanBase64), 'image/png', 'richmenu.png');
    const uploadRes = UrlFetchApp.fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
      method: 'post',
      contentType: 'image/png',
      headers: { 'Authorization': 'Bearer ' + channelToken },
      payload: imgBlob.getBytes(),
      muteHttpExceptions: true
    });
    if (uploadRes.getResponseCode() !== 200) {
      return { status: 'error', message: 'อัปโหลดรูป Rich Menu ไม่สำเร็จ: ' + uploadRes.getContentText() };
    }

    // 3. ตั้งค่าเป็น Rich Menu หลักให้ผู้ใช้ทุกคน
    const defaultRes = UrlFetchApp.fetch(`https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, {
      method: 'post',
      headers: { 'Authorization': 'Bearer ' + channelToken },
      muteHttpExceptions: true
    });
    if (defaultRes.getResponseCode() !== 200) {
      return { status: 'error', message: 'เปิดใช้งาน Rich Menu ไม่สำเร็จ: ' + defaultRes.getContentText() };
    }

    saveMultipleSettingsInternal_([{ key: 'richMenuId', value: richMenuId }]);
    return { status: 'success', richMenuId: richMenuId, message: 'สร้างและเปิดใช้งาน Rich Menu (6 ปุ่ม) เรียบร้อยแล้ว' };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function saveLineAdminConfig(config, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  try {
    if (config.channelAccessToken && String(config.channelAccessToken).trim() !== '') {
      PropertiesService.getScriptProperties().setProperty('LINE_CHANNEL_ACCESS_TOKEN', String(config.channelAccessToken).trim());
    }
    const items = [
      { key: 'enforceWebhookSecret', value: config.enforceWebhookSecret ? 'true' : 'false' },
      { key: 'lineGroupId', value: String(config.lineGroupId || '').trim() },
      { key: 'lineOaLink', value: String(config.lineOaLink || '').trim() },
      { key: 'webAppUrl', value: String(config.webAppUrl || '').trim() },
      { key: 'lineNotifyGroupEnabled', value: config.lineNotifyGroupEnabled ? 'true' : 'false' }
    ];
    return saveMultipleSettingsInternal_(items);
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function unbindLineTeacher(bindingId, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  return deleteItemInternal_('lineBindings', bindingId);
}

function testSendLineGroup(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  const res = sendLineMessage('🔔 ทดสอบการเชื่อมต่อ LINE OA จากระบบจัดครูสอนแทน\nสถานะ: เชื่อมต่อสำเร็จพร้อมใช้งาน ✅');
  if (res.status === 'success') {
    return { status: 'success', message: 'ส่งข้อความทดสอบเข้ากลุ่ม LINE สำเร็จ' };
  }
  return { status: 'error', message: res.message || 'ไม่สามารถส่งข้อความได้ กรุณาตรวจสอบ Token และ Group ID' };
}

// เช็คสถานะว่าระบบดักจับ LINE Group ID ได้แล้วหรือยัง (ไว้แสดงในหน้า "ข้อความจาก LINE")
function getLineGroupStatus(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  try {
    const settings = getSettings();
    return { status: 'success', connected: !!settings.lineGroupId, groupId: settings.lineGroupId || '' };
  } catch (error) {
    return { status: 'error', message: error.toString() };
  }
}

// ดึงรายการข้อความที่มีคนทักเข้ามาทาง LINE ล่าสุด เพื่อแสดงในหน้าเว็บ
function getLineMessages(limit, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet(ss, SHEET_CONFIG.lineMessages.name);
    ensureHeaders(sheet, SHEET_CONFIG.lineMessages.headers);
    let messages = sheetDataToObjectArray(sheet, SHEET_CONFIG.lineMessages.headers);
    messages.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const maxItems = limit || 50;
    return { status: 'success', data: messages.slice(0, maxItems) };
  } catch (error) {
    return { status: 'error', message: error.toString() };
  }
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}


// --- CORE DATA FUNCTIONS (callable from frontend) ---
function getPublicConfig() {
  try {
    const ss = getSpreadsheet_();
    const settingsSheet = getSheet(ss, SHEET_CONFIG.settings.name);
    ensureHeaders(settingsSheet, SHEET_CONFIG.settings.headers);
    const settings = sheetDataToObjectArray(settingsSheet, SHEET_CONFIG.settings.headers);
    const logoSetting = settings.find(s => s.key === 'schoolLogo');

    const laSheet = getSheet(ss, SHEET_CONFIG.learningAreas.name);
    ensureHeaders(laSheet, SHEET_CONFIG.learningAreas.headers);
    const learningAreas = sheetDataToObjectArray(laSheet, SHEET_CONFIG.learningAreas.headers);

    return {
      status: 'success',
      data: {
        schoolLogo: logoSetting ? logoSetting.value : '',
        learningAreas: learningAreas
      }
    };
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'ไม่สามารถโหลดข้อมูลเริ่มต้นได้: ' + e.message };
  }
}

function normalizeAndOrderTeachersForUsers_(users, rawTeachers) {
  if (!Array.isArray(users) || users.length === 0) return rawTeachers || [];
  const tById = {};
  const tByName = {};
  (rawTeachers || []).forEach(t => {
    if (t.id) tById[String(t.id).trim()] = t;
    const norm = String(t.name || '').trim().toLowerCase();
    if (norm && !tByName[norm]) tByName[norm] = t;
  });

  const usedIds = {};
  const ordered = [];
  users.forEach(u => {
    if (String(u.role || '').trim().toLowerCase() === 'executive') return;
    let matched = null;
    if (u.teacherId && tById[String(u.teacherId).trim()]) {
      matched = tById[String(u.teacherId).trim()];
    } else {
      const normName = String(u.displayName || '').trim().toLowerCase();
      if (normName && tByName[normName] && !usedIds[String(tByName[normName].id).trim()]) {
        matched = tByName[normName];
      }
    }
    if (matched && !usedIds[String(matched.id).trim()]) {
      usedIds[String(matched.id).trim()] = true;
      ordered.push(matched);
    }
  });
  return ordered;
}

function buildAllAppData_(ss, role) {
  const appData = {};
  for (const key in SHEET_CONFIG) {
    if (key === 'lineMessages' && role === 'teacher') {
      appData[key] = [];
      continue;
    }
    const config = SHEET_CONFIG[key];
    const sheet = getSheet(ss, config.name);
    ensureHeaders(sheet, config.headers);
    let rows = sheetDataToObjectArray(sheet, config.headers);
    if (key === 'users') {
      rows = rows.map(sanitizeUser_);
    }
    appData[key] = rows;
  }
  // ให้ appData.teachers ตรงกับบัญชีผู้ใช้ที่ยังใช้งานจริง และเรียงลำดับตามชีต Users เสมอ (แก้บั๊กรายชื่อครูค้าง/ซ้ำและลำดับ Dropdown ไม่ตรง)
  if (Array.isArray(appData.users) && appData.users.length > 0) {
    appData.teachers = normalizeAndOrderTeachersForUsers_(appData.users, appData.teachers || []);
  }
  return appData;
}

function getAllData(token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth.response;

  try {
    const ss = getSpreadsheet_();
    const appData = buildAllAppData_(ss, auth.session.role);
    return { status: 'success', data: appData };
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'ไม่สามารถโหลดข้อมูลได้: ' + e.message };
  }
}

function saveItem(key, itemData, token) {
  const allowedRoles = key === 'users'
    ? ['admin', 'personnel_head']
    : ['admin', 'academic_head', 'personnel_head'];
  const auth = requireAuth_(token, allowedRoles);
  if (!auth.ok) return auth.response;

  return saveItemInternal_(key, itemData);
}

function saveItemInternal_(key, itemData) {
  if (!itemData.id) {
    itemData.id = generateUniqueId(key.charAt(0).toUpperCase());
  }

  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();

      if (key === 'substitutions') {
        return updateSubstitution(ss, itemData);
      }

      const config = SHEET_CONFIG[key];
      if (!config) return { status: 'error', message: `Invalid key: ${key}` };
      const sheet = getSheet(ss, config.name);
      const headers = config.headers;

      if (key === 'users') {
        return saveUserAndTeacher(ss, itemData);
      }

      const data = sheetDataToObjectArray(sheet, headers);
      const rowIndex = data.findIndex(d => d.id == itemData.id);

      if (rowIndex !== -1) { // Update existing
        const range = sheet.getRange(rowIndex + 2, 1, 1, headers.length);
        const values = [objectToSheetRow(itemData, headers)];
        range.setValues(values);
      } else { // Create new
        sheet.appendRow(objectToSheetRow(itemData, headers));
      }

      invalidateSheetCache_([key]);
      return { status: 'success', message: 'บันทึกข้อมูลสำเร็จ', item: itemData };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการบันทึก: ' + e.message };
  }
}

function deleteItem(key, id, token) {
  const allowedRoles = key === 'users'
    ? ['admin', 'personnel_head']
    : ['admin', 'academic_head', 'personnel_head'];
  const auth = requireAuth_(token, allowedRoles);
  if (!auth.ok) return auth.response;

  return deleteItemInternal_(key, id);
}

function deleteItemInternal_(key, id) {
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const config = SHEET_CONFIG[key];
      if (!config) return { status: 'error', message: `Invalid key: ${key}` };
      const sheet = getSheet(ss, config.name);
      const headers = config.headers;
      const data = sheet.getDataRange().getValues();
      const idColumnIndex = headers.indexOf('id');

      if (idColumnIndex === -1) {
        return { status: 'error', message: 'ไม่พบคอลัมน์ ID' };
      }

      if (key === 'users') {
        const userToDelete = sheetDataToObjectArray(sheet, headers).find(u => u.id == id);
        if (userToDelete && userToDelete.teacherId) {
          deleteRowById_(ss, 'teachers', userToDelete.teacherId);
        }
      }

      for (let i = data.length - 1; i >= 1; i--) {
        if (data[i][idColumnIndex] == id) {
          sheet.deleteRow(i + 1);
          if (key === 'users') {
            syncAndCleanTeachers_(ss);
          }
          invalidateSheetCache_([key, 'teachers']);
          return { status: 'success', message: 'ลบข้อมูลสำเร็จ', deletedId: id };
        }
      }
      return { status: 'error', message: 'ไม่พบข้อมูลที่ต้องการลบ' };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการลบ: ' + e.message };
  }
}

function deleteRowById_(ss, key, id) {
  const config = SHEET_CONFIG[key];
  if (!config) return;
  const sheet = getSheet(ss, config.name);
  const idColumnIndex = config.headers.indexOf('id');
  if (idColumnIndex === -1) return;
  const data = sheet.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][idColumnIndex] == id) {
      sheet.deleteRow(i + 1);
      return;
    }
  }
}

// --- SUBSTITUTION SPECIFIC FUNCTIONS ---

function createSubstitutions(substitutions, token) {
  const auth = requireAuth_(token, ['admin', 'academic_head']);
  if (!auth.ok) return JSON.stringify(auth.response);

  try {
    return withScriptLock_(() => {
      const spreadsheet = getSpreadsheet_();
      const createdSubsData = createSubstitutionsInternal_(spreadsheet, substitutions);
      return JSON.stringify({ status: 'success', message: 'สร้างการสอนแทนสำเร็จ', data: createdSubsData });
    });
  } catch (e) {
    Logger.log(e);
    return JSON.stringify({ status: 'error', message: e.toString() });
  }
}

function createSubstitutionsInternal_(spreadsheet, substitutions, options) {
    const substitutionSheet = getSheet(spreadsheet, SHEET_CONFIG.substitutions.name);
    const notificationSheet = getSheet(spreadsheet, SHEET_CONFIG.notifications.name);
    
    const usersSheet = getSheet(spreadsheet, SHEET_CONFIG.users.name);
    const teachersSheet = getSheet(spreadsheet, SHEET_CONFIG.teachers.name);
    const subjectsSheet = getSheet(spreadsheet, SHEET_CONFIG.subjects.name);
    const classroomsSheet = getSheet(spreadsheet, SHEET_CONFIG.classrooms.name);
    const allUsers = sheetDataToObjectArray(usersSheet, SHEET_CONFIG.users.headers);
    const allTeachers = sheetDataToObjectArray(teachersSheet, SHEET_CONFIG.teachers.headers);
    const allSubjects = sheetDataToObjectArray(subjectsSheet, SHEET_CONFIG.subjects.headers);
    const allClassrooms = sheetDataToObjectArray(classroomsSheet, SHEET_CONFIG.classrooms.headers);
    
    const newSubRows = [];
    const newNotificationRows = [];
    const createdSubsData = [];
    const timestamp = new Date().toISOString();

    substitutions.forEach(sub => {
      const newSubId = generateUniqueId('SUB');
      const newSubData = {
        ...sub,
        id: newSubId,
        timestamp: timestamp
      };
      
      newSubRows.push([
        newSubId, sub.absentTeacherId, sub.substituteTeacherId, sub.date,
        sub.period, sub.subjectId, sub.classroomId, sub.reason || '', timestamp
      ]);
      createdSubsData.push(newSubData);
      
      const substituteUser = allUsers.find(u => u.teacherId === sub.substituteTeacherId);
      const absentTeacherObj = allTeachers.find(t => t.id === sub.absentTeacherId);
      const absentTeacherUser = allUsers.find(u => u.teacherId === sub.absentTeacherId);
      const absentName = (absentTeacherObj && absentTeacherObj.name) || (absentTeacherUser ? absentTeacherUser.displayName : '-');

      if (substituteUser) {
        const dateString = new Date(sub.date).toLocaleDateString('th-TH');
        const message = `คุณได้รับมอบหมายให้สอนแทนครู ${absentName} วันที่ ${dateString} คาบ ${sub.period}`;
        
        newNotificationRows.push([ generateUniqueId('NOTIF'), substituteUser.id, message, timestamp, false ]);

        const substituteEmail = String(substituteUser.email || '').trim();
        if (substituteEmail) {
          try {
            const subject = allSubjects.find(s => s.id === sub.subjectId);
            const classroom = allClassrooms.find(c => c.id === sub.classroomId);
            const webUrl = getSettings().webAppUrl || ScriptApp.getService().getUrl() || '';
            const emailSubject = `แจ้งสอนแทน: คาบที่ ${sub.period} วันที่ ${dateString}`;

            const mailPayload = {
              to: substituteEmail,
              subject: emailSubject,
              htmlBody: buildStyledEmailHtml_({
                title: '🔔 แจ้งมอบหมายสอนแทน',
                subtitle: `เรียน ครู${substituteUser.displayName || substituteUser.username}`,
                headerColor: '#0f4c5c',
                badgeText: `คาบที่ ${sub.period} • ${dateString}`,
                badgeBg: '#e0f2fe',
                badgeColor: '#0369a1',
                intro: `เนื่องจาก ครู${absentName} ลางาน จึงได้จัดให้คุณครูเข้าสอนแทนในรายละเอียดดังนี้:`,
                rows: [
                  { label: 'วันที่สอนแทน', value: dateString },
                  { label: 'คาบที่', value: `คาบที่ ${sub.period}` },
                  { label: 'วิชา', value: subject ? subject.name : '-' },
                  { label: 'ห้องเรียน', value: classroom ? classroom.name : '-' },
                  { label: 'สอนแทนครู', value: `ครู${absentName}` },
                  { label: 'เหตุผล', value: sub.reason || 'ไม่ระบุ' }
                ],
                ctaText: 'เปิดดูตารางสอนในระบบ',
                ctaUrl: webUrl
              })
            };
            if (options && Array.isArray(options.deferEmailList)) {
              options.deferEmailList.push(mailPayload);
            } else {
              MailApp.sendEmail(mailPayload);
            }
          } catch (mailErr) {
            Logger.log('Substitution email error (' + substituteEmail + '): ' + mailErr.message);
          }
        } else {
          Logger.log('ข้ามการส่งอีเมลสอนแทน: ครู ' + (substituteUser.displayName || substituteUser.username) + ' ยังไม่มีอีเมลในชีต Users');
        }
      } else {
        Logger.log('ข้ามการส่งอีเมลสอนแทน: ไม่พบบัญชี Users ที่ผูกกับ teacherId=' + sub.substituteTeacherId);
      }
    });

    if (newSubRows.length > 0) {
      substitutionSheet.getRange(substitutionSheet.getLastRow() + 1, 1, newSubRows.length, newSubRows[0].length).setValues(newSubRows);
    }
    if (newNotificationRows.length > 0) {
      notificationSheet.getRange(notificationSheet.getLastRow() + 1, 1, newNotificationRows.length, newNotificationRows[0].length).setValues(newNotificationRows);
    }

    return createdSubsData;
}

function sendSubstitutionLineAlert(substitutionIds, token) {
  const auth = requireAuth_(token, ['admin', 'academic_head']);
  if (!auth.ok) return auth.response;

  try {
    const channelToken = getLineChannelAccessToken();
    if (!channelToken) {
      return { status: 'error', message: 'ยังไม่ได้ตั้งค่า LINE Channel Access Token ในหน้าตั้งค่าระบบ' };
    }
    if (!Array.isArray(substitutionIds) || substitutionIds.length === 0) {
      return { status: 'error', message: 'ไม่พบรายการสอนแทนที่ต้องการส่งแจ้งเตือน' };
    }

    const ss = getSpreadsheet_();
    const allSubs = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.substitutions.name), SHEET_CONFIG.substitutions.headers);
    const targetSubs = allSubs.filter(s => substitutionIds.includes(s.id));
    if (targetSubs.length === 0) {
      return { status: 'error', message: 'ไม่พบข้อมูลการสอนแทนในระบบ' };
    }

    const allUsers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.users.name), SHEET_CONFIG.users.headers);
    const allTeachers = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.teachers.name), SHEET_CONFIG.teachers.headers);
    const allSubjects = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.subjects.name), SHEET_CONFIG.subjects.headers);
    const allClassrooms = sheetDataToObjectArray(getSheet(ss, SHEET_CONFIG.classrooms.name), SHEET_CONFIG.classrooms.headers);
    const bindSheet = getSheet(ss, SHEET_CONFIG.lineBindings.name);
    ensureHeaders(bindSheet, SHEET_CONFIG.lineBindings.headers);
    const bindings = sheetDataToObjectArray(bindSheet, SHEET_CONFIG.lineBindings.headers);

    const subsByTeacher = {};
    targetSubs.forEach(sub => {
      if (!sub.substituteTeacherId) return;
      if (!subsByTeacher[sub.substituteTeacherId]) subsByTeacher[sub.substituteTeacherId] = [];
      subsByTeacher[sub.substituteTeacherId].push(sub);
    });

    let sentTeachers = 0;
    let unboundTeachers = [];

    Object.keys(subsByTeacher).forEach(subTeacherId => {
      const subTeacherObj = allTeachers.find(t => t.id === subTeacherId);
      const subUserObj = allUsers.find(u => u.teacherId === subTeacherId);
      const subName = (subTeacherObj && subTeacherObj.name) || (subUserObj ? subUserObj.displayName : 'คุณครู');

      const teacherBindings = bindings.filter(b => b.teacherId === subTeacherId && b.lineUserId);
      if (teacherBindings.length === 0) {
        unboundTeachers.push(subName);
        return;
      }

      const firstSub = subsByTeacher[subTeacherId][0];
      const absentTeacherObj = allTeachers.find(t => t.id === firstSub.absentTeacherId);
      const absentUserObj = allUsers.find(u => u.teacherId === firstSub.absentTeacherId);
      const absentName = (absentTeacherObj && absentTeacherObj.name) || (absentUserObj ? absentUserObj.displayName : '-');
      const dateStr = firstSub.date
        ? new Date(String(firstSub.date).split('T')[0] + 'T12:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })
        : '-';

      const items = subsByTeacher[subTeacherId]
        .slice()
        .sort((a, b) => Number(a.period) - Number(b.period))
        .map(sub => {
          const subj = allSubjects.find(s => s.id === sub.subjectId);
          const cls = allClassrooms.find(c => c.id === sub.classroomId);
          return {
            period: sub.period,
            subjectName: subj ? subj.name : '-',
            classroomName: cls ? cls.name : '-'
          };
        });

      const flexMsg = buildSubstitutionNotifyFlex_(subName, absentName, dateStr, firstSub.reason || '', items);
      teacherBindings.forEach(b => pushLineToUser_(b.lineUserId, [flexMsg]));
      sentTeachers++;
    });

    const msg = unboundTeachers.length > 0
      ? `ส่งแจ้งเตือน LINE ถึงครูสอนแทนแล้ว ${sentTeachers} คน (ยังไม่ได้ผูก LINE: ${unboundTeachers.join(', ')})`
      : `ส่งแจ้งเตือน LINE ถึงครูสอนแทนเรียบร้อยแล้ว ${sentTeachers} คน`;

    return { status: 'success', sentCount: sentTeachers, unboundCount: unboundTeachers.length, message: msg };
  } catch (e) {
    Logger.log('sendSubstitutionLineAlert error: ' + e.toString());
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการส่ง LINE: ' + e.message };
  }
}

function updateSubstitution(ss, itemData) {
    const config = SHEET_CONFIG.substitutions;
    const sheet = getSheet(ss, config.name);
    const headers = config.headers;
    
    const data = sheetDataToObjectArray(sheet, headers);
    const rowIndex = data.findIndex(d => d.id == itemData.id);

    if (rowIndex !== -1) { // Update existing
      const range = sheet.getRange(rowIndex + 2, 1, 1, headers.length);
      const fullItemData = { ...data[rowIndex], ...itemData };
      const values = [objectToSheetRow(fullItemData, headers)];
      range.setValues(values);
      return { status: 'success', message: 'อัปเดตข้อมูลสำเร็จ', item: fullItemData };
    } else {
      return { status: 'error', message: 'ไม่พบข้อมูลการสอนแทนที่จะอัปเดต' };
    }
}

// --- REPORTING FUNCTIONS ---

function generateSubstitutionReportAsPdf(substitutionIds) {
  try {
    let destinationFolder;
    try {
      destinationFolder = DriveApp.getFolderById(PDF_DESTINATION_FOLDER_ID);
    } catch (e) {
      Logger.log("Destination folder not found: " + e.toString());
      return { status: 'error', message: 'ไม่พบโฟลเดอร์สำหรับจัดเก็บไฟล์ PDF กรุณาตรวจสอบ ID โฟลเดอร์' };
    }

    const allData = getAllData().data;
    const subsToReport = allData.substitutions.filter(s => substitutionIds.includes(s.id));
    if (subsToReport.length === 0) {
      return { status: 'error', message: 'ไม่พบข้อมูลการสอนแทนสำหรับสร้างรายงาน' };
    }

    const firstSub = subsToReport[0];
    const date = new Date(firstSub.date + 'T12:00:00').toLocaleDateString('th-TH', { dateStyle: 'full' });
    const reportDate = new Date().toLocaleDateString('th-TH');
    const newFileName = `ใบสอนแทน-${reportDate}`;
    
    const currentUserEmail = Session.getActiveUser().getEmail();
    const organizingUser = allData.users.find(u => u.email === currentUserEmail);
    const organizingTeacherName = organizingUser ? organizingUser.displayName : 'ฝ่ายวิชาการ';

    const substitutionsForTemplate = subsToReport
      .sort((a, b) => a.period - b.period)
      .map(sub => {
        const absentTeacher = allData.teachers.find(t => t.id === sub.absentTeacherId);
        const subTeacher = allData.teachers.find(t => t.id === sub.substituteTeacherId);
        const subject = allData.subjects.find(s => s.id === sub.subjectId);
        const classroom = allData.classrooms.find(c => c.id === sub.classroomId);

        return {
          subjectName: subject ? subject.name : 'N/A',
          absentTeacherName: absentTeacher ? absentTeacher.name : 'N/A',
          period: String(sub.period),
          classroomName: classroom ? classroom.name : 'N/A',
          subTeacherName: subTeacher ? subTeacher.name : 'N/A'
        };
      });

    const settings = allData.settings || [];
    const getSetting = (key, defaultVal = '') => {
      const s = settings.find(st => st.key === key);
      return s ? s.value : defaultVal;
    };

    const schoolLogoId = getSetting('schoolLogoId', '');
    let schoolLogoBase64 = '';
    
    if (schoolLogoId) {
      try {
        const logoFile = DriveApp.getFileById(schoolLogoId);
        const blob = logoFile.getBlob();
        schoolLogoBase64 = "data:" + blob.getContentType() + ";base64," + Utilities.base64Encode(blob.getBytes());
      } catch (e) {
        Logger.log("Error loading logo: " + e.toString());
      }
    }

    const schoolName = getSetting('schoolName', 'โรงเรียนบ้านประถมศึกษา');
    const departmentName = getSetting('departmentName', 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษา');
    const academicHeadName = getSetting('academicHeadName', 'นางสาวรุ่งนภา สุธา');
    const deputyDirectorName = getSetting('deputyDirectorName', 'นางสาวกอบกุล เนื้อแก้ว');
    const directorName = getSetting('directorName', 'นายประการณ์ จันพุฒ');

    const template = HtmlService.createTemplateFromFile('ReportTemplate');
    
    template.date = date;
    template.organizingTeacherName = organizingTeacherName;
    template.substitutions = substitutionsForTemplate;
    template.schoolLogoUrl = schoolLogoBase64;
    template.schoolName = schoolName;
    template.departmentName = departmentName;
    template.academicHeadName = academicHeadName;
    template.deputyDirectorName = deputyDirectorName;
    template.directorName = directorName;
    
    const htmlContent = template.evaluate().getContent();
    
    const pdfBlob = Utilities.newBlob(htmlContent, MimeType.HTML, newFileName + '.html')
                             .getAs(MimeType.PDF);
    pdfBlob.setName(newFileName + '.pdf');
    
    const pdfFile = destinationFolder.createFile(pdfBlob);
    
    return { status: 'success', url: pdfFile.getUrl(), fileName: pdfFile.getName() };

  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการสร้าง PDF: ' + e.toString() };
  }
}

function generateSwapReportAsPdf(substitutionIds) {
  try {
    let destinationFolder;
    try {
      destinationFolder = DriveApp.getFolderById(PDF_DESTINATION_FOLDER_ID);
    } catch (e) {
      Logger.log("Destination folder not found: " + e.toString());
      return { status: 'error', message: 'ไม่พบโฟลเดอร์สำหรับจัดเก็บไฟล์ PDF กรุณาตรวจสอบ ID โฟลเดอร์' };
    }

    const allData = getAllData().data;
    const subs = allData.substitutions;
    
    const currentSub = subs.find(s => substitutionIds.includes(s.id));
    if (!currentSub) {
      return { status: 'error', message: 'ไม่พบข้อมูลการสอนแทนสำหรับสร้างรายงานแลกคาบ' };
    }

    let swapSubs = [];
    if (currentSub.timestamp) {
      swapSubs = subs.filter(s => s.timestamp === currentSub.timestamp);
    }
    
    if (swapSubs.length !== 2) {
      const t1 = currentSub.absentTeacherId;
      const t2 = currentSub.substituteTeacherId;
      const partner = subs.find(s => 
        s.id !== currentSub.id &&
        s.absentTeacherId === t2 &&
        s.substituteTeacherId === t1 &&
        s.reason === 'แลกคาบ' &&
        Math.abs(new Date(s.date) - new Date(currentSub.date)) < 30 * 24 * 60 * 60 * 1000
      );
      if (partner) {
        swapSubs = [currentSub, partner];
      } else {
        swapSubs = [currentSub];
      }
    }

    if (swapSubs.length !== 2) {
      return { status: 'error', message: 'ไม่พบคาบที่เป็นคู่แลกเปลี่ยนกันในระบบ' };
    }

    const sub1 = swapSubs[0];
    const sub2 = swapSubs[1];

    const t1Obj = allData.teachers.find(t => t.id === sub1.absentTeacherId);
    const t2Obj = allData.teachers.find(t => t.id === sub1.substituteTeacherId);
    
    const teacher1Name = t1Obj ? t1Obj.name : 'N/A';
    const teacher2Name = t2Obj ? t2Obj.name : 'N/A';

    const getLearningAreaName = (teacherObj) => {
      if (!teacherObj || !teacherObj.primaryLearningAreaId) return 'ไม่ระบุ';
      const la = allData.learningAreas.find(l => l.id === teacherObj.primaryLearningAreaId);
      return la ? la.name : 'ไม่ระบุ';
    };

    const teacher1LA = getLearningAreaName(t1Obj);
    const teacher2LA = getLearningAreaName(t2Obj);

    const subject1 = allData.subjects.find(s => s.id === sub1.subjectId);
    const subject2 = allData.subjects.find(s => s.id === sub2.subjectId);
    const classroom1 = allData.classrooms.find(c => c.id === sub1.classroomId);
    const classroom2 = allData.classrooms.find(c => c.id === sub2.classroomId);

    const swap1SubjectName = subject1 ? subject1.name : 'กิจกรรม';
    const swap2SubjectName = subject2 ? subject2.name : 'กิจกรรม';
    const swap1ClassroomName = classroom1 ? classroom1.name : 'N/A';
    const swap2ClassroomName = classroom2 ? classroom2.name : 'N/A';

    const swap1Period = String(sub1.period);
    const swap2Period = String(sub2.period);

    const formatDateThaiBackend = (dateString) => {
      if (!dateString) return 'N/A';
      const dateObj = new Date(dateString + 'T12:00:00');
      return dateObj.toLocaleDateString('th-TH', { dateStyle: 'long' });
    };

    const swap1AbsentDateThai = formatDateThaiBackend(sub1.date);
    const swap2AbsentDateThai = formatDateThaiBackend(sub2.date);

    const settings = allData.settings || [];
    const getSetting = (key, defaultVal = '') => {
      const s = settings.find(st => st.key === key);
      return s ? s.value : defaultVal;
    };

    const schoolLogoId = getSetting('schoolLogoId', '');
    let schoolLogoBase64 = '';
    
    if (schoolLogoId) {
      try {
        const logoFile = DriveApp.getFileById(schoolLogoId);
        const blob = logoFile.getBlob();
        schoolLogoBase64 = "data:" + blob.getContentType() + ";base64," + Utilities.base64Encode(blob.getBytes());
      } catch (e) {
        Logger.log("Error loading logo: " + e.toString());
      }
    }

    const schoolName = getSetting('schoolName', 'โรงเรียนบ้านประถมศึกษา');
    const departmentName = getSetting('departmentName', 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษา');
    const academicHeadName = getSetting('academicHeadName', 'นางสาวรุ่งนภา สุธา');
    const directorName = getSetting('directorName', 'นายประการณ์ จันพุฒ');
    const deputyDirectorName = getSetting('deputyDirectorName', 'นางสาวกอบกุล เนื้อแก้ว');

    const requestDateObj = sub1.timestamp ? new Date(sub1.timestamp) : new Date();
    const requestDateThai = requestDateObj.toLocaleDateString('th-TH', { dateStyle: 'long' });
    
    const reason = sub1.reason && sub1.reason !== 'แลกคาบ' ? sub1.reason : 'มีความจำเป็นทางราชการ/มีกิจธุระส่วนตัว';
    const reportDate = new Date().toLocaleDateString('th-TH');
    const newFileName = `ใบแลกคาบ-${teacher1Name}-${reportDate}`;

    const template = HtmlService.createTemplateFromFile('SwapReportTemplate');
    
    template.schoolLogoUrl = schoolLogoBase64;
    template.schoolName = schoolName;
    template.departmentName = departmentName;
    template.academicHeadName = academicHeadName;
    template.directorName = directorName;
    template.deputyDirectorName = deputyDirectorName;
    
    template.requestDateThai = requestDateThai;
    template.teacher1Name = teacher1Name;
    template.teacher2Name = teacher2Name;
    template.teacher1LA = teacher1LA;
    template.teacher2LA = teacher2LA;
    template.reason = reason;
    
    template.swap1Period = swap1Period;
    template.swap2Period = swap2Period;
    template.swap1AbsentDateThai = swap1AbsentDateThai;
    template.swap2AbsentDateThai = swap2AbsentDateThai;
    template.swap1SubjectName = swap1SubjectName;
    template.swap2SubjectName = swap2SubjectName;
    template.swap1ClassroomName = swap1ClassroomName;
    template.swap2ClassroomName = swap2ClassroomName;

    const htmlContent = template.evaluate().getContent();
    
    const pdfBlob = Utilities.newBlob(htmlContent, MimeType.HTML, newFileName + '.html')
                             .getAs(MimeType.PDF);
    pdfBlob.setName(newFileName + '.pdf');
    
    const pdfFile = destinationFolder.createFile(pdfBlob);
    
    return { status: 'success', url: pdfFile.getUrl(), fileName: pdfFile.getName() };

  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการสร้าง PDF ใบแลกคาบ: ' + e.toString() };
  }
}

function getSwapReportHtmlForPrint(substitutionIds) {
  try {
    const allData = getAllData().data;
    const subs = allData.substitutions;
    
    const swapPairs = [];
    const processedIds = new Set();
    
    for (const id of substitutionIds) {
      if (processedIds.has(id)) continue;
      const currentSub = subs.find(s => s.id === id);
      if (!currentSub) continue;
      if (currentSub.reason !== 'แลกคาบ') continue;
      
      let swapSubs = [];
      if (currentSub.timestamp) {
        swapSubs = subs.filter(s => s.timestamp === currentSub.timestamp);
      }
      
      if (swapSubs.length !== 2) {
        const t1 = currentSub.absentTeacherId;
        const t2 = currentSub.substituteTeacherId;
        const partner = subs.find(s => 
          s.id !== currentSub.id &&
          s.absentTeacherId === t2 &&
          s.substituteTeacherId === t1 &&
          s.reason === 'แลกคาบ' &&
          Math.abs(new Date(s.date) - new Date(currentSub.date)) < 30 * 24 * 60 * 60 * 1000 &&
          !processedIds.has(s.id)
        );
        if (partner) {
          swapSubs = [currentSub, partner];
        } else {
          swapSubs = [currentSub];
        }
      }
      
      if (swapSubs.length === 2) {
        const sub1 = currentSub;
        const sub2 = swapSubs.find(s => s.id !== currentSub.id) || swapSubs[1];
        
        swapPairs.push({ sub1, sub2 });
        processedIds.add(sub1.id);
        processedIds.add(sub2.id);
      }
    }
    
    if (swapPairs.length === 0) {
      return { status: 'error', message: 'ไม่พบข้อมูลคาบที่เป็นคู่แลกเปลี่ยนกันในรายการที่เลือก' };
    }

    const sub1 = swapPairs[0].sub1;
    const t1Obj = allData.teachers.find(t => t.id === sub1.absentTeacherId);
    const teacher1Name = t1Obj ? t1Obj.name : 'N/A';

    const getLearningAreaName = (teacherObj) => {
      if (!teacherObj || !teacherObj.primaryLearningAreaId) return 'ไม่ระบุ';
      const la = allData.learningAreas.find(l => l.id === teacherObj.primaryLearningAreaId);
      return la ? la.name : 'ไม่ระบุ';
    };
    const teacher1LA = getLearningAreaName(t1Obj);

    const formatDateThaiBackend = (dateString) => {
      if (!dateString) return 'N/A';
      const dateObj = new Date(dateString + 'T12:00:00');
      return dateObj.toLocaleDateString('th-TH', { dateStyle: 'long' });
    };

    const formattedPairs = swapPairs.map(pair => {
      const subject1 = allData.subjects.find(s => s.id === pair.sub1.subjectId);
      const subject2 = allData.subjects.find(s => s.id === pair.sub2.subjectId);
      const classroom1 = allData.classrooms.find(c => c.id === pair.sub1.classroomId);
      const classroom2 = allData.classrooms.find(c => c.id === pair.sub2.classroomId);
      const t2Obj = allData.teachers.find(t => t.id === pair.sub1.substituteTeacherId);
      
      return {
        swap1Period: String(pair.sub1.period),
        swap2Period: String(pair.sub2.period),
        swap1AbsentDateThai: formatDateThaiBackend(pair.sub1.date),
        swap2AbsentDateThai: formatDateThaiBackend(pair.sub2.date),
        swap1SubjectName: subject1 ? subject1.name : 'กิจกรรม',
        swap2SubjectName: subject2 ? subject2.name : 'กิจกรรม',
        swap1ClassroomName: classroom1 ? classroom1.name : 'N/A',
        swap2ClassroomName: classroom2 ? classroom2.name : 'N/A',
        teacher2Name: t2Obj ? t2Obj.name : 'N/A'
      };
    });

    const settings = allData.settings || [];
    const getSetting = (key, defaultVal = '') => {
      const s = settings.find(st => st.key === key);
      return s ? s.value : defaultVal;
    };

    const schoolLogoId = getSetting('schoolLogoId', '');
    let schoolLogoBase64 = '';
    
    if (schoolLogoId) {
      try {
        const logoFile = DriveApp.getFileById(schoolLogoId);
        const blob = logoFile.getBlob();
        schoolLogoBase64 = "data:" + blob.getContentType() + ";base64," + Utilities.base64Encode(blob.getBytes());
      } catch (e) {
        Logger.log("Error loading logo: " + e.toString());
      }
    }

    const schoolName = getSetting('schoolName', 'โรงเรียนบ้านประถมศึกษา');
    const departmentName = getSetting('departmentName', 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษา');
    const academicHeadName = getSetting('academicHeadName', 'นางสาวรุ่งนภา สุธา');
    const directorName = getSetting('directorName', 'นายประการณ์ จันพุฒ');
    const deputyDirectorName = getSetting('deputyDirectorName', 'นางสาวกอบกุล เนื้อแก้ว');

    const requestDateObj = sub1.timestamp ? new Date(sub1.timestamp) : new Date();
    const requestDateThai = requestDateObj.toLocaleDateString('th-TH', { dateStyle: 'long' });
    
    const reason = sub1.reason && sub1.reason !== 'แลกคาบ' ? sub1.reason : 'มีความจำเป็นทางราชการ/มีกิจธุระส่วนตัว';

    const template = HtmlService.createTemplateFromFile('SwapReportTemplate');
    
    template.schoolLogoUrl = schoolLogoBase64;
    template.schoolName = schoolName;
    template.departmentName = departmentName;
    template.academicHeadName = academicHeadName;
    template.directorName = directorName;
    template.deputyDirectorName = deputyDirectorName;
    
    template.requestDateThai = requestDateThai;
    template.teacher1Name = teacher1Name;
    template.teacher1LA = teacher1LA;
    template.reason = reason;
    template.formattedPairs = formattedPairs;

    const htmlContent = template.evaluate().getContent();
    
    return { status: 'success', html: htmlContent };

  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการดึงข้อมูลใบแลกคาบ: ' + e.toString() };
  }
}

function getLeaveFormHtmlForPrint(timestamp) {
  try {
    const allData = getAllData().data;
    const leaves = allData.leaves;
    const group = leaves.filter(l => l.timestamp === timestamp);
    
    if (group.length === 0) {
      return { status: 'error', message: 'ไม่พบข้อมูลการลา' };
    }
    
    group.sort((a, b) => new Date(a.leaveDate) - new Date(b.leaveDate));
    
    const firstLeave = group[0];
    const lastLeave = group[group.length - 1];
    
    const teacherObj = allData.teachers.find(t => t.id === firstLeave.teacherId);
    const teacherName = teacherObj ? teacherObj.name : 'N/A';
    
    const settings = allData.settings || [];
    const getSetting = (key, defaultVal = '') => {
      const s = settings.find(st => st.key === key);
      return s ? s.value : defaultVal;
    };

    const schoolName = getSetting('schoolName', 'โรงเรียนบ้านประถมศึกษา');

    // ดึงโลโก้โรงเรียนมาใส่หัวกระดาษ (ถ้ามีการอัปโหลดไว้)
    const schoolLogoId = (getSetting('schoolLogoId', '') || '').toString().trim();
    let logoBase64 = '';
    if (schoolLogoId) {
      try {
        const logoResult = getLogoBase64(schoolLogoId);
        if (logoResult.status === 'success') {
          logoBase64 = logoResult.base64;
        } else {
          Logger.log('getLogoBase64 คืนค่า error สำหรับใบลา: ' + logoResult.message + ' (schoolLogoId=' + schoolLogoId + ')');
        }
      } catch (logoErr) {
        Logger.log('ไม่สามารถโหลดโลโก้สำหรับใบลาได้: ' + logoErr + ' (schoolLogoId=' + schoolLogoId + ')');
      }
    } else {
      Logger.log('ไม่มีค่า schoolLogoId ใน Settings จึงไม่แสดงโลโก้ในใบลา');
    }
    
    let departmentName = getSetting('departmentName', 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษา');
    if (teacherObj && teacherObj.primaryLearningAreaId) {
      const learningArea = allData.learningAreas.find(la => la.id === teacherObj.primaryLearningAreaId);
      if (learningArea) {
        departmentName = learningArea.name.includes('กลุ่มสาระ') ? learningArea.name : 'กลุ่มสาระการเรียนรู้' + learningArea.name;
      }
    }

    const personnelHeadName = getSetting('personnelHeadName', 'นางสาวกรวรรณ ชื่นมีสี');
    const directorName = getSetting('directorName', 'นายประการณ์ จันพุฒ');
    
    const requestDateObj = new Date(firstLeave.timestamp);
    
    const thaiMonths = ["", "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    
    const template = HtmlService.createTemplateFromFile('LeaveFormTemplate');
    
    template.schoolName = schoolName;
    template.logoBase64 = logoBase64;
    template.departmentName = departmentName;
    template.personnelHeadName = personnelHeadName;
    template.directorName = directorName;
    
    template.day = requestDateObj.getDate();
    template.month = thaiMonths[requestDateObj.getMonth() + 1];
    template.year = requestDateObj.getFullYear() + 543;
    
    template.teacherName = teacherName;
    template.leaveType = firstLeave.leaveType || 'ป่วย';
    template.reason = firstLeave.reason || '-';
    
    let phone = firstLeave.contactPhone ? String(firstLeave.contactPhone) : '-';
    if (phone !== '-' && !phone.startsWith('0')) {
        phone = '0' + phone;
    }
    template.contactPhone = phone;
    template.contactAddress = firstLeave.contactAddress || '-';
    
    const formatDateThaiBackend = (dateString) => {
      if (!dateString) return 'N/A';
      const dateObj = new Date(dateString + 'T12:00:00');
      return dateObj.toLocaleDateString('th-TH', { dateStyle: 'long' });
    };
    
    template.startDateStr = formatDateThaiBackend(firstLeave.leaveDate);
    template.endDateStr = formatDateThaiBackend(lastLeave.leaveDate);
    template.totalDays = group.length;

    const teacherId = firstLeave.teacherId;
    const previousLeaves = leaves.filter(l => l.teacherId === teacherId && l.timestamp < timestamp);
    
    let lastLeaveType = '';
    let lastLeaveStartDateStr = '-';
    let lastLeaveEndDateStr = '-';
    let lastLeaveTotalDays = '-';
    
    if (previousLeaves.length > 0) {
      previousLeaves.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      const mostRecentPrevTimestamp = previousLeaves[0].timestamp;
      
      const prevGroup = previousLeaves.filter(l => l.timestamp === mostRecentPrevTimestamp);
      prevGroup.sort((a, b) => new Date(a.leaveDate) - new Date(b.leaveDate));
      
      lastLeaveType = prevGroup[0].leaveType || '';
      lastLeaveStartDateStr = formatDateThaiBackend(prevGroup[0].leaveDate);
      lastLeaveEndDateStr = formatDateThaiBackend(prevGroup[prevGroup.length - 1].leaveDate);
      lastLeaveTotalDays = prevGroup.length;
    }

    template.lastLeaveType = lastLeaveType;
    template.lastLeaveStartDateStr = lastLeaveStartDateStr;
    template.lastLeaveEndDateStr = lastLeaveEndDateStr;
    template.lastLeaveTotalDays = lastLeaveTotalDays;

    const getFiscalYear = (dateStr) => {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return new Date().getFullYear();
      const month = d.getMonth();
      const year = d.getFullYear();
      return (month >= 9) ? year + 1 : year;
    };

    const currentFiscalYear = getFiscalYear(firstLeave.leaveDate);
    const leavesThisFiscalYear = leaves.filter(l => {
        return l.teacherId === teacherId && getFiscalYear(l.leaveDate) === currentFiscalYear && l.status !== 'ไม่อนุญาต';
    });
    
    const stats = {
      'ป่วย': { past: 0, current: 0 },
      'กิจส่วนตัว': { past: 0, current: 0 },
      'คลอดบุตร': { past: 0, current: 0 }
    };

    leavesThisFiscalYear.forEach(l => {
      const type = l.leaveType || 'ป่วย';
      if (!stats[type]) stats[type] = { past: 0, current: 0 };
      
      if (l.timestamp === timestamp) {
        stats[type].current += 1;
      } else if (l.timestamp < timestamp) {
        stats[type].past += 1;
      }
    });

    const formatStat = (val) => val > 0 ? val : '-';
    template.statsSickPast = formatStat(stats['ป่วย'].past);
    template.statsSickCurrent = formatStat(stats['ป่วย'].current);
    template.statsSickTotal = formatStat(stats['ป่วย'].past + stats['ป่วย'].current);

    template.statsPersonalPast = formatStat(stats['กิจส่วนตัว'].past);
    template.statsPersonalCurrent = formatStat(stats['กิจส่วนตัว'].current);
    template.statsPersonalTotal = formatStat(stats['กิจส่วนตัว'].past + stats['กิจส่วนตัว'].current);

    template.statsMaternityPast = formatStat(stats['คลอดบุตร'].past);
    template.statsMaternityCurrent = formatStat(stats['คลอดบุตร'].current);
    template.statsMaternityTotal = formatStat(stats['คลอดบุตร'].past + stats['คลอดบุตร'].current);

    const htmlContent = template.evaluate().getContent();
    
    return { status: 'success', html: htmlContent };

  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการดึงข้อมูลใบลา: ' + e.toString() };
  }
}

// --- SETTINGS FUNCTIONS ---
function saveSetting(keyOrObject, value, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.settings.name);
      const data = sheet.getDataRange().getValues();

      if (typeof keyOrObject === 'object' && keyOrObject !== null) {
        Object.keys(keyOrObject).forEach(key => {
          let val = keyOrObject[key];
          let keyExists = false;
          for (let i = 1; i < data.length; i++) {
            if (data[i][0] === key) {
              sheet.getRange(i + 1, 2).setValue(val);
              keyExists = true;
              break;
            }
          }
          if (!keyExists) {
            sheet.appendRow([key, val]);
          }
        });
      } else {
        let keyExists = false;
        for (let i = 1; i < data.length; i++) {
          if (data[i][0] === keyOrObject) {
            sheet.getRange(i + 1, 2).setValue(value);
            keyExists = true;
            break;
          }
        }
        if (!keyExists) {
          sheet.appendRow([keyOrObject, value]);
        }
      }

      try { CacheService.getScriptCache().remove('app_settings_v1'); } catch (e) {}
      return { status: 'success', message: 'บันทึกการตั้งค่าสำเร็จ' };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการบันทึกการตั้งค่า: ' + e.message };
  }
}

function saveMultipleSettings(settingsArray, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  return saveMultipleSettingsInternal_(settingsArray);
}

function saveMultipleSettingsInternal_(settingsArray) {
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.settings.name);
      const data = sheet.getDataRange().getValues();

      settingsArray.forEach(setting => {
        if (setting.value !== null && typeof setting.value === 'object') {
          Logger.log('ข้าม setting ที่มีค่าเป็น object ผิดปกติ key=' + setting.key + ' value=' + JSON.stringify(setting.value));
          return;
        }
        let keyExists = false;
        for (let i = 1; i < data.length; i++) {
          if (data[i][0] === setting.key) {
            sheet.getRange(i + 1, 2).setValue(setting.value);
            keyExists = true;
            break;
          }
        }
        if (!keyExists) {
          sheet.appendRow([setting.key, setting.value]);
          data.push([setting.key, setting.value]);
        }
      });

      try { CacheService.getScriptCache().remove('app_settings_v1'); } catch (e) {}
      return { status: 'success', message: 'บันทึกการตั้งค่าสำเร็จ' };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการบันทึกการตั้งค่า: ' + e.message };
  }
}

function getSettings() {
  const cache = CacheService.getScriptCache();
  try {
    const cached = cache.get('app_settings_v1');
    if (cached) return JSON.parse(cached);
  } catch (e) {}
  const ss = getSpreadsheet_();
  const sheet = getSheet(ss, SHEET_CONFIG.settings.name);
  if (sheet.getLastRow() < 2) return {};
  const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  const settings = {};
  data.forEach(row => {
    if (row[0]) {
      settings[row[0]] = row[1];
    }
  });
  try { cache.put('app_settings_v1', JSON.stringify(settings), 300); } catch (e) {}
  return settings;
}

// --- OTHER FUNCTIONS ---

function saveUserAndTeacher(ss, userData) {
  const userConfig = SHEET_CONFIG.users;
  const teacherConfig = SHEET_CONFIG.teachers;
  const userSheet = getSheet(ss, userConfig.name);
  const teacherSheet = getSheet(ss, teacherConfig.name);
  const userHeaders = userConfig.headers;
  const teacherHeaders = teacherConfig.headers;

  // เดิมผูกข้อมูลครูให้เฉพาะบทบาท 'teacher' เท่านั้น แต่หัวหน้าวิชาการ/หัวหน้าบุคลากร/ผู้ดูแลระบบ
  // มักจะสอนหนังสือด้วยเช่นกัน จึงต้องมีข้อมูลครูผูกไว้ใช้ในระบบหาคู่แลกคาบสอนได้
  const rolesNeedingTeacherRecord = ['teacher', 'academic_head', 'personnel_head', 'admin'];
  if (rolesNeedingTeacherRecord.includes(userData.role)) {
    let teacherData;
    if (userData.teacherId) {
      const allTeachers = sheetDataToObjectArray(teacherSheet, teacherHeaders);
      teacherData = allTeachers.find(t => t.id === userData.teacherId);
    }

    if (!teacherData) {
      teacherData = {
        id: generateUniqueId('T'),
        code: userData.username, 
        name: userData.displayName || userData.name || '',
        primaryLearningAreaId: userData.primaryLearningAreaId || '',
        gradeLevels: userData.gradeLevels || '',
        shopDutyDays: userData.shopDutyDays || ''
      };
      userData.teacherId = teacherData.id;
      teacherSheet.appendRow(objectToSheetRow(teacherData, teacherHeaders));
    } else {
      teacherData.name = userData.displayName || userData.name || teacherData.name;
      teacherData.primaryLearningAreaId = userData.primaryLearningAreaId || teacherData.primaryLearningAreaId;
      teacherData.gradeLevels = (userData.gradeLevels !== undefined) ? userData.gradeLevels : teacherData.gradeLevels;
      teacherData.shopDutyDays = (userData.shopDutyDays !== undefined) ? userData.shopDutyDays : teacherData.shopDutyDays;
      
      const allTeachers = sheetDataToObjectArray(teacherSheet, teacherHeaders);
      const teacherRowIndex = allTeachers.findIndex(t => t.id === teacherData.id);
      if (teacherRowIndex !== -1) {
        const range = teacherSheet.getRange(teacherRowIndex + 2, 1, 1, teacherHeaders.length);
        range.setValues([objectToSheetRow(teacherData, teacherHeaders)]);
      }
    }
  } else {
    userData.teacherId = '';
  }

  if (userData.name && !userData.displayName) {
    userData.displayName = userData.name;
  }

  const allUsers = sheetDataToObjectArray(userSheet, userHeaders);
  const userRowIndex = allUsers.findIndex(u => u.id === userData.id);
  const userToSave = Object.assign({}, userData);

  if (userToSave.password && String(userToSave.password).trim() !== '') {
    const rawPass = String(userToSave.password).trim();
    userToSave.password = rawPass.indexOf('sha256$') === 0 ? rawPass : hashPassword_(rawPass);
  } else if (userRowIndex !== -1) {
    userToSave.password = allUsers[userRowIndex].password || '';
  }
  if (userToSave.photoUrl === undefined && userRowIndex !== -1) {
    userToSave.photoUrl = allUsers[userRowIndex].photoUrl || '';
  }

  if (userRowIndex !== -1) {
    const range = userSheet.getRange(userRowIndex + 2, 1, 1, userHeaders.length);
    range.setValues([objectToSheetRow(userToSave, userHeaders)]);
  } else {
    userSheet.appendRow(objectToSheetRow(userToSave, userHeaders));
  }

  return { status: 'success', message: 'บันทึกข้อมูลผู้ใช้สำเร็จ', item: sanitizeUser_(userToSave) };
}

function batchImportItems(key, items, token) {
  const auth = requireAuth_(token, ['admin', 'academic_head', 'personnel_head']);
  if (!auth.ok) return auth.response;

  let lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);

    for (const item of items) {
      const result = saveItemInternal_(key, item);
      if (result.status === 'error') {
        Logger.log(`Error saving item: ${JSON.stringify(item)}. Reason: ${result.message}`);
        return result;
      }
    }
    return { status: 'success', message: 'Batch import completed successfully.' };

  } catch (e) {
    Logger.log(`Critical error in batchImportItems: ${e.toString()}`);
    return { status: 'error', message: `Failed during batch import: ${e.message}` };
  } finally {
    if (lock) {
      lock.releaseLock();
    }
  }
}

function importSchedules(schedulesToImport, token) {
  const auth = requireAuth_(token, ['admin', 'academic_head']);
  if (!auth.ok) return auth.response;
  return importSchedulesInternal_(schedulesToImport);
}

function importSchedulesInternal_(schedulesToImport) {
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.schedules.name);
      const headers = SHEET_CONFIG.schedules.headers;

      if (sheet.getLastRow() > 1) {
        sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getMaxColumns()).clearContent();
      }

      if (schedulesToImport && schedulesToImport.length > 0) {
        const rowsToAdd = schedulesToImport.map(schedule => {
          schedule.id = generateUniqueId('SCH');
          return objectToSheetRow(schedule, headers);
        });
        sheet.getRange(2, 1, rowsToAdd.length, rowsToAdd[0].length).setValues(rowsToAdd);
      }

      return { status: 'success', message: `Successfully imported ${schedulesToImport.length} schedule records.` };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: `Failed to import schedules: ${e.message}` };
  }
}

function saveSchedules(teacherId, newSchedules, token) {
  const auth = requireAuth_(token, ['admin', 'academic_head', 'teacher']);
  if (!auth.ok) return auth.response;
  if (auth.session.role === 'teacher' && teacherId !== auth.session.teacherId) {
    return { status: 'error', message: 'คุณสามารถแก้ไขได้เฉพาะตารางสอนของตนเองเท่านั้น' };
  }

  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.schedules.name);
      const headers = SHEET_CONFIG.schedules.headers;
      const allData = sheet.getDataRange().getValues();
      const teacherIdColIndex = headers.indexOf('teacherId');

      for (let i = allData.length - 1; i >= 1; i--) {
        if (allData[i][teacherIdColIndex] == teacherId) {
          sheet.deleteRow(i + 1);
        }
      }

      if (newSchedules && newSchedules.length > 0) {
        const rowsToAdd = newSchedules.map(schedule => {
          schedule.id = generateUniqueId('SCH');
          return objectToSheetRow(schedule, headers);
        });
        sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAdd.length, rowsToAdd[0].length).setValues(rowsToAdd);
      }

      return { status: 'success', message: 'บันทึกตารางสอนสำเร็จ' };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการบันทึกตารางสอน: ' + e.message };
  }
}

function markNotificationAsRead(notificationId, token) {
    const auth = requireAuth_(token);
    if (!auth.ok) return auth.response;
    try {
        return withScriptLock_(() => {
            const ss = getSpreadsheet_();
            const sheet = getSheet(ss, SHEET_CONFIG.notifications.name);
            const headers = SHEET_CONFIG.notifications.headers;
            const data = sheet.getDataRange().getValues();
            const idColIndex = headers.indexOf('id');
            const isReadColIndex = headers.indexOf('isRead');

            for (let i = 1; i < data.length; i++) {
                if (data[i][idColIndex] == notificationId) {
                    sheet.getRange(i + 1, isReadColIndex + 1).setValue(true);
                    return { status: 'success' };
                }
            }
            return { status: 'error', message: 'ไม่พบการแจ้งเตือน' };
        });
    } catch (e) {
        Logger.log(e);
        return { status: 'error', message: 'เกิดข้อผิดพลาด: ' + e.message };
    }
}

function createLeaveRequest(leaveData, token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth.response;
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.leaves.name);
      ensureHeaders(sheet, SHEET_CONFIG.leaves.headers);

      if (auth.session.role === 'teacher' && auth.session.teacherId) {
        leaveData.teacherId = auth.session.teacherId;
      }

      leaveData.id = generateUniqueId('L');
      leaveData.timestamp = new Date().toISOString();
      leaveData.status = 'pending';

      const row = objectToSheetRow(leaveData, SHEET_CONFIG.leaves.headers);
      sheet.appendRow(row);
    
    const usersSheet = getSheet(ss, SHEET_CONFIG.users.name);
    const users = sheetDataToObjectArray(usersSheet, SHEET_CONFIG.users.headers);
    const admins = users.filter(u => u.role === 'admin' || u.role === 'academic_head' || u.role === 'personnel_head' || u.role === 'executive');
    
    const notifSheet = getSheet(ss, SHEET_CONFIG.notifications.name);
    ensureHeaders(notifSheet, SHEET_CONFIG.notifications.headers);
    
    const teacherName = getTeacherName(ss, leaveData.teacherId) || 'ครู';
    const message = `${teacherName} แจ้งลางานวันที่ ${new Date(leaveData.leaveDate).toLocaleDateString('th-TH')}`;
    
    admins.forEach(admin => {
      const notifRow = [
        generateUniqueId('N'),
        admin.id,
        message,
        new Date().toISOString(),
        false
      ];
      notifSheet.appendRow(notifRow);
      
      if (admin.email) {
        try {
          MailApp.sendEmail({
            to: admin.email,
            subject: `แจ้งเตือนการลางาน: ${teacherName}`,
            htmlBody: `
              <h3>แจ้งเตือนการลางานใหม่จากระบบ</h3>
              <p><strong>ครูผู้ลา:</strong> ${teacherName}</p>
              <p><strong>วันที่ต้องการลา:</strong> ${new Date(leaveData.leaveDate).toLocaleDateString('th-TH')}</p>
              <p><strong>เหตุผล:</strong> ${leaveData.reason}</p>
              <br>
              <p>กรุณาเข้าสู่ระบบฝ่ายวิชาการเพื่อดูรายละเอียดและ <strong>"จัดครูสอนแทน"</strong> ต่อไป</p>
            `
          });
        } catch (mailError) {
          Logger.log('Error sending email to ' + admin.email + ': ' + mailError.message);
        }
      }
    });
    
    return { status: 'success', data: leaveData };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการบันทึกการลา: ' + e.message };
  }
}

function createLeaveRequestsRange(data, token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth.response;
  if (auth.session.role === 'teacher' && auth.session.teacherId) {
    data.teacherId = auth.session.teacherId;
  }
  return createLeaveRequestsRangeInternal_(data);
}

function createLeaveRequestsRangeInternal_(data) {
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.leaves.name);
      ensureHeaders(sheet, SHEET_CONFIG.leaves.headers);
    
    const startDate = new Date(data.leaveStartDate);
    const endDate = new Date(data.leaveEndDate);
    const createdLeaves = [];
    const timestamp = new Date().toISOString();
    
    const dates = [];
    let currentDate = new Date(startDate);
    while (currentDate <= endDate) {
      const year = currentDate.getFullYear();
      const month = String(currentDate.getMonth() + 1).padStart(2, '0');
      const day = String(currentDate.getDate()).padStart(2, '0');
      dates.push(`${year}-${month}-${day}`);
      currentDate.setDate(currentDate.getDate() + 1);
    }

    // ลาครึ่งวัน (เช้า/บ่าย) ใช้ได้เฉพาะกรณีลา 1 วันเท่านั้น ถ้าลาหลายวันให้บังคับเป็น 'full' เสมอ
    const leavePeriod = (dates.length === 1 && (data.leavePeriod === 'morning' || data.leavePeriod === 'afternoon'))
      ? data.leavePeriod
      : 'full';

    dates.forEach(dateStr => {
      const leaveData = {
        id: generateUniqueId('L'),
        teacherId: data.teacherId,
        leaveDate: dateStr,
        reason: data.reason,
        status: 'pending',
        timestamp: timestamp,
        leaveType: data.leaveType,
        contactPhone: data.contactPhone,
        contactAddress: data.contactAddress,
        leavePeriod: leavePeriod
      };
      const row = objectToSheetRow(leaveData, SHEET_CONFIG.leaves.headers);
      sheet.appendRow(row);
      createdLeaves.push(leaveData);
    });
    
    const usersSheet = getSheet(ss, SHEET_CONFIG.users.name);
    const users = sheetDataToObjectArray(usersSheet, SHEET_CONFIG.users.headers);
    const admins = users.filter(u => u.role === 'admin' || u.role === 'academic_head' || u.role === 'personnel_head' || u.role === 'executive');
    
    const notifSheet = getSheet(ss, SHEET_CONFIG.notifications.name);
    ensureHeaders(notifSheet, SHEET_CONFIG.notifications.headers);
    
    const teacherName = getTeacherName(ss, data.teacherId) || 'ครู';
    
    let dateMessage = '';
    if (data.leaveStartDate === data.leaveEndDate) {
      dateMessage = `วันที่ ${new Date(data.leaveStartDate).toLocaleDateString('th-TH')}`;
    } else {
      dateMessage = `ตั้งแต่วันที่ ${new Date(data.leaveStartDate).toLocaleDateString('th-TH')} ถึง ${new Date(data.leaveEndDate).toLocaleDateString('th-TH')}`;
    }

    const message = `${teacherName} แจ้งลางาน ${dateMessage}`;
    
    admins.forEach(admin => {
      const notifRow = [
        generateUniqueId('N'),
        admin.id,
        message,
        timestamp,
        false
      ];
      notifSheet.appendRow(notifRow);
      
      if (admin.email) {
        try {
          const webUrl = getSettings().webAppUrl || ScriptApp.getService().getUrl() || '';
          MailApp.sendEmail({
            to: admin.email,
            subject: `แจ้งเตือนการลางาน: ${teacherName}`,
            htmlBody: buildStyledEmailHtml_({
              title: '📋 แจ้งลางานใหม่จากระบบ',
              subtitle: 'ฝ่ายวิชาการ / ฝ่ายบุคลากร',
              headerColor: '#d97706',
              badgeText: 'รอตรวจสอบ / จัดสอนแทน',
              badgeBg: '#fef3c7',
              badgeColor: '#b45309',
              intro: `ครู${teacherName} ได้ส่งคำขอแจ้งลางานเข้ามาในระบบ กรุณาตรวจสอบและดำเนินการจัดครูสอนแทน`,
              rows: [
                { label: 'ครูผู้ลา', value: teacherName },
                { label: 'ประเภทการลา', value: data.leaveType ? `ลา${data.leaveType}` : '-' },
                { label: 'ช่วงวันที่ลา', value: dateMessage },
                { label: 'เหตุผล', value: data.reason || 'ไม่ระบุ' }
              ],
              ctaText: 'เข้าสู่ระบบเพื่อจัดสอนแทน',
              ctaUrl: webUrl
            })
          });
        } catch (mailError) {
          Logger.log('Error sending email to ' + admin.email + ': ' + mailError.message);
        }
      }
    });

    return { status: 'success', data: createdLeaves };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการบันทึกการลา: ' + e.message };
  }
}

function updateLeaveStatus(leaveId, status, token) {
  const auth = requireAuth_(token, ['admin', 'academic_head', 'personnel_head']);
  if (!auth.ok) return auth.response;
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const sheet = getSheet(ss, SHEET_CONFIG.leaves.name);
      const headers = SHEET_CONFIG.leaves.headers;
      const data = sheet.getDataRange().getValues();
      const idIndex = headers.indexOf('id');
      const statusIndex = headers.indexOf('status');

      for (let i = 1; i < data.length; i++) {
        if (data[i][idIndex] === leaveId) {
          sheet.getRange(i + 1, statusIndex + 1).setValue(status);

          return { status: 'success', message: 'อัปเดตสถานะการลาสำเร็จ' };
        }
      }
      return { status: 'error', message: 'ไม่พบข้อมูลการลา' };
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: 'เกิดข้อผิดพลาด: ' + e.message };
  }
}

function getTeacherName(ss, teacherId) {
  const tSheet = getSheet(ss, SHEET_CONFIG.teachers.name);
  const teachers = sheetDataToObjectArray(tSheet, SHEET_CONFIG.teachers.headers);
  const t = teachers.find(x => x.id === teacherId);
  return t ? t.name : null;
}

// --- HELPER FUNCTIONS ---
function getSheet(ss, sheetName) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  return sheet;
}

function ensureHeaders(sheet, headers) {
  if (sheet.getLastRow() < 1) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    return;
  }
  const lastCol = sheet.getLastColumn();
  if (lastCol < headers.length) {
    const existing = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const missing = headers.slice(existing.length);
    if (missing.length > 0) {
      sheet.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
    }
  }
}

function sheetDataToObjectArray(sheet, headers) {
  if (sheet.getLastRow() < 2) return [];
  const data = sheet.getDataRange().getValues();
  const tzSpreadsheet = getSpreadsheet_();
  const spreadsheetTimezone = tzSpreadsheet.getSpreadsheetTimeZone();
  data.shift();
  return data.map(row => {
    const obj = {};
    headers.forEach((header, index) => {
      let value = row[index];
      if (value instanceof Date) {
        value = Utilities.formatDate(value, spreadsheetTimezone, 'yyyy-MM-dd'); 
      } else if (value === 'TRUE' || value === true) {
        value = true;
      } else if (value === 'FALSE' || value === false) {
        value = false;
      }
      obj[header] = value;
    });
    return obj;
  });
}

function objectToSheetRow(obj, headers) {
    return headers.map(header => obj[header] !== undefined && obj[header] !== null ? obj[header] : '');
}

function generateUniqueId(prefix = '') {
  const uniquePart = Utilities.getUuid().replace(/-/g, '').substring(0, 12);
  return `${prefix}_${uniquePart}`;
}

function getAllDataFromSheet(sheetName) {
    let ss;
    try {
      ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    } catch (err) {
      ss = SpreadsheetApp.getActiveSpreadsheet();
    }
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet || sheet.getLastRow() < 2) return [];
    const data = sheet.getDataRange().getValues();
    const headers = data.shift().map(h => String(h).trim());
    return data.map(row => {
        const obj = {};
        headers.forEach((header, index) => {
            obj[header] = row[index];
        });
        return obj;
    });
}

function uploadLogoToDrive(base64Data, fileName, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth.response;
  try {
    const folder = getOrCreateAppFolder();
    
    const splitBase = base64Data.split(',');
    const type = splitBase[0].split(';')[0].replace('data:', '');
    const byteCharacters = Utilities.base64Decode(splitBase[1]);
    const blob = Utilities.newBlob(byteCharacters, type, fileName);
    
    const file = folder.createFile(blob);
    // การตั้งค่า sharing เป็น "แชร์แบบมีลิงก์" ไม่ใช่สิ่งจำเป็นจริงๆ เพราะ getLogoBase64() อ่านไฟล์
    // ฝั่ง Server โดยตรงอยู่แล้ว ไม่ได้พึ่งพา URL สาธารณะ - แต่ถ้าโดเมนของโรงเรียน (Google Workspace
    // for Education) มีนโยบายบล็อกการแชร์ออกนอกองค์กร คำสั่งนี้จะ throw error ทำให้ทั้งฟังก์ชันรายงานว่า
    // ล้มเหลว ทั้งที่จริงๆ ไฟล์ถูกอัปโหลดสำเร็จไปแล้ว (เห็นไฟล์ใน Drive แต่ข้อมูลไม่ถูกบันทึกลงชีต)
    // จึงต้องไม่ให้ความล้มเหลวของขั้นตอนนี้ทำให้การอัปโหลดทั้งหมดถือว่าล้มเหลวไปด้วย
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (sharingError) {
      Logger.log('ตั้งค่าการแชร์ไฟล์โลโก้ไม่สำเร็จ (อาจเป็นเพราะนโยบายโดเมน) แต่ไฟล์อัปโหลดสำเร็จแล้ว: ' + sharingError);
    }

    // หมายเหตุ: เดิมมีโค้ดพยายามบันทึกลง Settings sheet ตรงนี้ แต่เป็นแค่การ "หาแถวเดิมแล้วอัปเดต"
    // (ไม่เคยสร้างแถวใหม่ถ้ายังไม่มี) และใช้ key ผิด ('schoolLogoid' ตัวเล็ก ไม่ตรงกับ 'schoolLogoId' ที่ระบบอื่นใช้)
    // ทำให้อัปโหลดสำเร็จแต่ไม่มีการบันทึกจริง - ตัดออก ให้ saveMultipleSettings() ที่ฝั่ง client
    // เรียกตามมาเป็นตัวจัดการบันทึกค่านี้แต่เพียงจุดเดียว (รองรับทั้งสร้างแถวใหม่และอัปเดตแถวเดิม)

    return { 
      status: 'success', 
      fileId: file.getId(), 
      url: file.getUrl() 
    };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

// ค้นหาโฟลเดอร์เก็บไฟล์ของระบบนี้ในไดรฟ์ของเจ้าของสคริปต์เอง ถ้ายังไม่มีให้สร้างใหม่
// (เดิมใช้ PDF_DESTINATION_FOLDER_ID ที่ hardcode ไว้ ซึ่งอาจเป็นโฟลเดอร์ของบัญชี Google อื่น
// ที่ไม่ใช่บัญชีที่ deploy สคริปต์นี้อยู่ตอนนี้ ทำให้เจอ "ไม่ได้รับอนุญาตให้เข้าถึง: DriveApp" เสมอ
// ไม่ว่าจะ authorize สิทธิ์ Drive ใหม่กี่ครั้งก็ตาม เพราะเป็นคนละปัญหากัน - นี่คือปัญหาสิทธิ์เข้าถึง "โฟลเดอร์ที่ระบุ"
// ไม่ใช่สิทธิ์เข้าถึง Drive โดยรวม)
function getOrCreateAppFolder() {
  const FOLDER_NAME = 'ระบบจัดครูสอนแทน - ไฟล์แนบ';
  // ถ้ามีการตั้งค่า PDF_DESTINATION_FOLDER_ID ไว้ ให้ลองใช้ก่อน (เผื่อบางระบบตั้งค่าถูกต้องแล้ว)
  if (typeof PDF_DESTINATION_FOLDER_ID !== 'undefined' && PDF_DESTINATION_FOLDER_ID) {
    try {
      return DriveApp.getFolderById(PDF_DESTINATION_FOLDER_ID);
    } catch (e) {
      // เข้าถึงไม่ได้ (น่าจะเป็นโฟลเดอร์ของบัญชีอื่น) -> fallback ไปสร้าง/ใช้โฟลเดอร์ของบัญชีตัวเองแทน
    }
  }
  const existingFolders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (existingFolders.hasNext()) {
    return existingFolders.next();
  }
  return DriveApp.createFolder(FOLDER_NAME);
}

function getLogoBase64(fileId) {
  try {
    if (!fileId) return { status: 'error', message: 'No file ID provided' };
    const logoFile = DriveApp.getFileById(fileId);
    const blob = logoFile.getBlob();
    const base64 = "data:" + blob.getContentType() + ";base64," + Utilities.base64Encode(blob.getBytes());
    return { status: 'success', base64: base64 };
  } catch (e) {
    Logger.log(e);
    return { status: 'error', message: e.toString() };
  }
}

// --- USER REGISTRATION FUNCTIONS ---

function registerNewUser(data) {
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const userSheet = getSheet(ss, SHEET_CONFIG.users.name);
      const users = sheetDataToObjectArray(userSheet, SHEET_CONFIG.users.headers);

      if (!data || !data.username || !data.password) {
        return { status: 'error', success: false, message: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน' };
      }

      const isDuplicate = users.some(u =>
        u.username && u.username.toString().toLowerCase() === data.username.toString().trim().toLowerCase()
      );
      if (isDuplicate) {
        return { status: 'error', success: false, message: 'ชื่อผู้ใช้นี้ถูกใช้งานแล้ว' };
      }

      // บังคับบทบาทเป็น 'teacher' เสมอสำหรับการสมัครสมาชิกด้วยตนเอง (ป้องกันการยกระดับสิทธิ์เป็น admin)
      const userPayload = Object.assign({}, data, {
        role: 'teacher',
        displayName: data.displayName || data.name || '',
        email: data.email || '',
        primaryLearningAreaId: data.primaryLearningAreaId || '',
        password: hashPassword_(String(data.password).trim())
      });

      const result = saveItemInternal_('users', userPayload);

      if (result.status === 'success') {
        return {
          status: 'success',
          success: true,
          message: 'สมัครสมาชิกสำเร็จ',
          item: sanitizeUser_(result.item)
        };
      } else {
        return { status: 'error', success: false, message: result.message };
      }
    });
  } catch (e) {
    Logger.log(e);
    return { status: 'error', success: false, message: 'เกิดข้อผิดพลาดในการสมัครสมาชิก: ' + e.message };
  }
}

function registerUser(data) {
  return registerNewUser(data);
}

// --- ROBUST LOGIN FUNCTIONS ---

function checkLogin(arg1, arg2) {
  try {
    let inputUser = '';
    let inputPass = '';

    if (typeof arg1 === 'object' && arg1 !== null) {
      inputUser = String(arg1.username || arg1.user || arg1.usernameInput || arg1.u || '').trim();
      inputPass = String(arg1.password || arg1.pass || arg1.passwordInput || arg1.p || '').trim();
    } else {
      inputUser = String(arg1 || '').trim();
      inputPass = String(arg2 || '').trim();
    }

    const ss = getSpreadsheet_();
    const userConfig = SHEET_CONFIG.users;
    const userSheet = getSheet(ss, userConfig.name);
    ensureHeaders(userSheet, userConfig.headers);

    let users = sheetDataToObjectArray(userSheet, userConfig.headers);

    // Auto-seed บัญชี admin เริ่มต้นกรณีแผ่นงานยังไม่มีผู้ใช้งาน
    if (users.length === 0) {
      const defaultAdmin = {
        id: generateUniqueId('U'),
        username: 'admin',
        password: hashPassword_('admin'),
        role: 'admin',
        teacherId: '',
        displayName: 'ผู้ดูแลระบบ',
        email: ''
      };
      userSheet.appendRow(objectToSheetRow(defaultAdmin, userConfig.headers));
      users = [defaultAdmin];
    }

    let foundIndex = -1;
    let passwordCheck = { valid: false, needsUpgrade: false };
    const foundUser = users.find((u, idx) => {
      const sheetUser = String(u.username !== undefined && u.username !== null ? u.username : '').trim();
      if (sheetUser.toLowerCase() !== inputUser.toLowerCase()) return false;
      const check = verifyPassword_(inputPass, u.password);
      if (check.valid) {
        foundIndex = idx;
        passwordCheck = check;
        return true;
      }
      return false;
    });

    if (foundUser) {
      // อัปเกรดรหัสผ่านเดิมที่ยังไม่เข้ารหัสในชีตให้เป็น SHA-256 อัตโนมัติ
      if (passwordCheck.needsUpgrade && foundIndex !== -1) {
        const passColIndex = userConfig.headers.indexOf('password');
        if (passColIndex !== -1) {
          userSheet.getRange(foundIndex + 2, passColIndex + 1).setValue(hashPassword_(inputPass));
        }
      }

      // 1. จัดการและตรวจสอบ บทบาท (Role Normalization)
      let rawRole = String(foundUser.role || '').trim().toLowerCase();
      let targetView = 'teacher';

      if (rawRole === 'admin') {
        foundUser.role = 'admin';
        targetView = 'admin';
      } else if (rawRole === 'executive' || rawRole === 'director') {
        foundUser.role = 'executive';
        targetView = 'executive';
      } else if (rawRole === 'academic_head' || rawRole === 'academic') {
        foundUser.role = 'academic_head';
        targetView = 'academic_head';
      } else if (rawRole === 'personnel_head' || rawRole === 'personnel') {
        foundUser.role = 'personnel_head';
        targetView = 'personnel_head';
      } else {
        foundUser.role = 'teacher';
        targetView = 'teacher';
      }

      // 2. ตรวจสอบข้อมูล Teacher ID ป้องกันข้อมูลครูไม่เชื่อมโยง
      if (!foundUser.teacherId && foundUser.role === 'teacher') {
        foundUser.teacherId = foundUser.id;
      }

      const sessionToken = createSession_(foundUser);
      const safeUser = sanitizeUser_(foundUser);
      const bundledAppData = buildAllAppData_(ss, safeUser.role);

      return {
        status: 'success',
        success: true,
        message: 'เข้าสู่ระบบสำเร็จ',
        role: safeUser.role,
        targetView: targetView,
        sessionToken: sessionToken,
        user: safeUser,
        data: safeUser,
        appData: bundledAppData
      };
    } else {
      return {
        status: 'error',
        success: false,
        message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'
      };
    }
  } catch (e) {
    Logger.log(e);
    return { status: 'error', success: false, message: 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ: ' + e.message };
  }
}

function importSchedulesCSV(schedulesArray, token) {
  const auth = requireAuth_(token, ['admin', 'academic_head']);
  if (!auth.ok) return { success: false, message: auth.response.message, authError: auth.response.authError };
  try {
    const result = importSchedulesInternal_(schedulesArray);
    return { success: result.status === 'success', count: schedulesArray.length, message: result.message };
  } catch (error) {
    throw new Error('ไม่สามารถนำเข้า CSV ตารางสอนได้: ' + error.message);
  }
}

function updateMyProfile(data, token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth.response;
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const userConfig = SHEET_CONFIG.users;
      const userSheet = getSheet(ss, userConfig.name);
      ensureHeaders(userSheet, userConfig.headers);
      const users = sheetDataToObjectArray(userSheet, userConfig.headers);
      const idx = users.findIndex(u => u.id === auth.session.id);
      if (idx === -1) {
        return { status: 'error', message: 'ไม่พบข้อมูลบัญชีผู้ใช้' };
      }

      const targetUser = Object.assign({}, users[idx]);
      if (data.email !== undefined) targetUser.email = String(data.email || '').trim();
      if (data.displayName !== undefined && String(data.displayName).trim() !== '') {
        targetUser.displayName = String(data.displayName).trim();
      }
      if (data.gradeLevels !== undefined) targetUser.gradeLevels = String(data.gradeLevels || '').trim();
      if (data.shopDutyDays !== undefined) targetUser.shopDutyDays = String(data.shopDutyDays || '').trim();
      if (data.photoUrl !== undefined) {
        const cleanUrl = String(data.photoUrl || '').trim();
        if (cleanUrl === '' || /^https?:\/\//i.test(cleanUrl) || /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(cleanUrl)) {
          targetUser.photoUrl = cleanUrl;
        }
      }
      if (data.newPassword && String(data.newPassword).trim() !== '') {
        if (String(data.newPassword).trim().length < 6) {
          return { status: 'error', message: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' };
        }
        targetUser.password = hashPassword_(String(data.newPassword).trim());
      }

      const teacherConfig = SHEET_CONFIG.teachers;
      const teacherSheet = getSheet(ss, teacherConfig.name);
      ensureHeaders(teacherSheet, teacherConfig.headers);
      const teachers = sheetDataToObjectArray(teacherSheet, teacherConfig.headers);
      let updatedTeacher = null;

      if (targetUser.teacherId) {
        const tIdx = teachers.findIndex(t => t.id === targetUser.teacherId);
        if (tIdx !== -1) {
          updatedTeacher = Object.assign({}, teachers[tIdx]);
          if (targetUser.displayName) updatedTeacher.name = targetUser.displayName;
          if (data.primaryLearningAreaId !== undefined) updatedTeacher.primaryLearningAreaId = String(data.primaryLearningAreaId || '');
          if (data.gradeLevels !== undefined) updatedTeacher.gradeLevels = targetUser.gradeLevels;
          if (data.shopDutyDays !== undefined) updatedTeacher.shopDutyDays = targetUser.shopDutyDays;
          teacherSheet.getRange(tIdx + 2, 1, 1, teacherConfig.headers.length).setValues([objectToSheetRow(updatedTeacher, teacherConfig.headers)]);
        }
      }

      if (!updatedTeacher) {
        const normDisplay = String(targetUser.displayName || '').trim().toLowerCase();
        const existingByNameIdx = normDisplay
          ? teachers.findIndex(t => String(t.name || '').trim().toLowerCase() === normDisplay)
          : -1;
        if (existingByNameIdx !== -1) {
          updatedTeacher = Object.assign({}, teachers[existingByNameIdx]);
          targetUser.teacherId = updatedTeacher.id;
          if (data.primaryLearningAreaId !== undefined) updatedTeacher.primaryLearningAreaId = String(data.primaryLearningAreaId || '');
          if (data.gradeLevels !== undefined) updatedTeacher.gradeLevels = targetUser.gradeLevels;
          if (data.shopDutyDays !== undefined) updatedTeacher.shopDutyDays = targetUser.shopDutyDays;
          teacherSheet.getRange(existingByNameIdx + 2, 1, 1, teacherConfig.headers.length).setValues([objectToSheetRow(updatedTeacher, teacherConfig.headers)]);
        } else {
          updatedTeacher = {
            id: targetUser.teacherId || generateUniqueId('T'),
            code: targetUser.username,
            name: targetUser.displayName || targetUser.username,
            primaryLearningAreaId: String(data.primaryLearningAreaId || ''),
            gradeLevels: targetUser.gradeLevels || '',
            shopDutyDays: targetUser.shopDutyDays || ''
          };
          targetUser.teacherId = updatedTeacher.id;
          teacherSheet.appendRow(objectToSheetRow(updatedTeacher, teacherConfig.headers));
        }
      }

      userSheet.getRange(idx + 2, 1, 1, userConfig.headers.length).setValues([objectToSheetRow(targetUser, userConfig.headers)]);

      return {
        status: 'success',
        message: 'บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว',
        user: sanitizeUser_(targetUser),
        teacher: updatedTeacher
      };
    });
  } catch (e) {
    Logger.log('updateMyProfile error: ' + e.toString());
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการบันทึกโปรไฟล์: ' + e.message };
  }
}

function reorderUsers(orderedIds, token) {
  const auth = requireAuth_(token, ['admin', 'personnel_head']);
  if (!auth.ok) return auth.response;
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    return { status: 'error', message: 'ไม่พบลำดับผู้ใช้' };
  }
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const userConfig = SHEET_CONFIG.users;
      const sheet = getSheet(ss, userConfig.name);
      const headers = userConfig.headers;
      const users = sheetDataToObjectArray(sheet, headers);
      if (users.length === 0) return { status: 'success' };

      const mapById = {};
      users.forEach(u => { mapById[u.id] = u; });
      const reordered = [];
      orderedIds.forEach(id => {
        if (mapById[id]) {
          reordered.push(mapById[id]);
          delete mapById[id];
        }
      });
      // คงแถวที่ไม่ได้อยู่ในรายการ (ถ้ามี) ไว้ต่อท้าย เพื่อไม่ให้ข้อมูลหาย
      users.forEach(u => {
        if (mapById[u.id]) reordered.push(u);
      });

      const rows = reordered.map(u => objectToSheetRow(u, headers));
      sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);

      // ซิงค์ ล้างแถวครูค้าง/ซ้ำ และจัดเรียงชีต Teachers ให้ตรงตามลำดับ Users 1:1
      syncAndCleanTeachers_(ss);

      invalidateSheetCache_(['users', 'teachers']);
      return { status: 'success', message: 'บันทึกลำดับผู้ใช้และรายชื่อครูใน Dropdown เรียบร้อยแล้ว' };
    });
  } catch (e) {
    Logger.log('reorderUsers error: ' + e.toString());
    return { status: 'error', message: 'เกิดข้อผิดพลาดในการเรียงลำดับ: ' + e.message };
  }
}

function replaceTeacherIdReferences_(ss, idRemap) {
  const keys = Object.keys(idRemap);
  if (keys.length === 0) return 0;
  let updatedCells = 0;

  const refSpecs = [
    { key: 'schedules', cols: ['teacherId'] },
    { key: 'leaves', cols: ['teacherId'] },
    { key: 'substitutions', cols: ['absentTeacherId', 'substituteTeacherId'] },
    { key: 'classrooms', cols: ['homeroomTeacherId'] },
    { key: 'swapRequests', cols: ['requesterTeacherId', 'targetTeacherId'] },
    { key: 'lineBindings', cols: ['teacherId'] }
  ];

  refSpecs.forEach(spec => {
    const cfg = SHEET_CONFIG[spec.key];
    if (!cfg) return;
    const sheet = getSheet(ss, cfg.name);
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return;
    const values = sheet.getRange(2, 1, lastRow - 1, cfg.headers.length).getValues();
    const colIndexes = spec.cols.map(c => cfg.headers.indexOf(c)).filter(idx => idx !== -1);
    let dirty = false;

    for (let r = 0; r < values.length; r++) {
      for (let c = 0; c < colIndexes.length; c++) {
        const idx = colIndexes[c];
        const cur = String(values[r][idx] || '').trim();
        if (cur && idRemap[cur]) {
          values[r][idx] = idRemap[cur];
          dirty = true;
          updatedCells++;
        }
      }
    }
    if (dirty) {
      sheet.getRange(2, 1, values.length, cfg.headers.length).setValues(values);
    }
  });

  return updatedCells;
}

function syncAndCleanTeachers_(ss) {
  const userConfig = SHEET_CONFIG.users;
  const teacherConfig = SHEET_CONFIG.teachers;
  const userSheet = getSheet(ss, userConfig.name);
  const teacherSheet = getSheet(ss, teacherConfig.name);
  ensureHeaders(userSheet, userConfig.headers);
  ensureHeaders(teacherSheet, teacherConfig.headers);

  const users = sheetDataToObjectArray(userSheet, userConfig.headers);
  const teachers = sheetDataToObjectArray(teacherSheet, teacherConfig.headers);
  const beforeCount = teachers.length;

  const tById = {};
  teachers.forEach(t => {
    if (t.id) tById[String(t.id).trim()] = t;
  });

  const canonicalTeachers = [];
  const canonicalByName = {};
  const usedTeacherIds = {};
  let usersUpdated = false;

  users.forEach(u => {
    if (String(u.role || '').trim().toLowerCase() === 'executive') {
      if (String(u.teacherId || '').trim() !== '') {
        u.teacherId = '';
        usersUpdated = true;
      }
      return;
    }
    let matched = null;
    const uidTid = String(u.teacherId || '').trim();
    const normDisplay = String(u.displayName || '').trim().toLowerCase();
    const normUser = String(u.username || '').trim().toLowerCase();

    if (uidTid && tById[uidTid] && !usedTeacherIds[uidTid]) {
      matched = Object.assign({}, tById[uidTid]);
    } else {
      const byNameOrCode = teachers.find(t => {
        const tid = String(t.id || '').trim();
        if (!tid || usedTeacherIds[tid]) return false;
        const tn = String(t.name || '').trim().toLowerCase();
        const tc = String(t.code || '').trim().toLowerCase();
        return (normDisplay && tn === normDisplay) || (normUser && tc === normUser);
      });
      if (byNameOrCode) {
        matched = Object.assign({}, byNameOrCode);
      } else {
        matched = {
          id: uidTid || generateUniqueId('T'),
          code: u.username || '',
          name: u.displayName || u.username || '',
          primaryLearningAreaId: '',
          gradeLevels: u.gradeLevels || '',
          shopDutyDays: u.shopDutyDays || ''
        };
      }
    }

    if (u.displayName && matched.name !== u.displayName) matched.name = u.displayName;
    if (u.username && !matched.code) matched.code = u.username;
    if (String(u.teacherId || '').trim() !== String(matched.id).trim()) {
      u.teacherId = matched.id;
      usersUpdated = true;
    }

    usedTeacherIds[String(matched.id).trim()] = true;
    canonicalTeachers.push(matched);
    const cNorm = String(matched.name || '').trim().toLowerCase();
    if (cNorm && !canonicalByName[cNorm]) canonicalByName[cNorm] = matched.id;
  });

  // หาแถวครูที่ซ้ำชื่อกับครูที่ใช้งานอยู่ เพื่อย้าย reference ตารางสอน/การลา/สอนแทนให้ไม่สูญหายก่อนลบแถวค้าง
  const idRemap = {};
  teachers.forEach(t => {
    const tid = String(t.id || '').trim();
    if (!tid || usedTeacherIds[tid]) return;
    const norm = String(t.name || '').trim().toLowerCase();
    if (norm && canonicalByName[norm]) {
      idRemap[tid] = canonicalByName[norm];
    }
  });

  const remappedRefs = replaceTeacherIdReferences_(ss, idRemap);

  // อัปเดต Users หากมีการเติม teacherId ที่หายไป
  if (usersUpdated && users.length > 0) {
    const uRows = users.map(u => objectToSheetRow(u, userConfig.headers));
    userSheet.getRange(2, 1, uRows.length, userConfig.headers.length).setValues(uRows);
  }

  // เขียนชีต Teachers ใหม่ให้ตรงตามลำดับ Users และลบแถวค้างด้านล่างทั้งหมด
  const existingLastRow = teacherSheet.getLastRow();
  if (existingLastRow >= 2) {
    teacherSheet.getRange(2, 1, existingLastRow - 1, teacherConfig.headers.length).clearContent();
  }
  if (canonicalTeachers.length > 0) {
    const tRows = canonicalTeachers.map(t => objectToSheetRow(t, teacherConfig.headers));
    teacherSheet.getRange(2, 1, tRows.length, teacherConfig.headers.length).setValues(tRows);
  }
  // ลบแถวว่างส่วนเกินออกจากชีต Teachers เพื่อไม่ให้ getLastRow() ค้าง
  const targetLastRow = canonicalTeachers.length + 1;
  const maxNow = teacherSheet.getLastRow();
  if (maxNow > targetLastRow) {
    teacherSheet.deleteRows(targetLastRow + 1, maxNow - targetLastRow);
  }

  invalidateSheetCache_(['users', 'teachers', 'schedules', 'leaves', 'substitutions', 'classrooms', 'swapRequests', 'lineBindings']);

  return {
    beforeCount: beforeCount,
    afterCount: canonicalTeachers.length,
    removedOrphans: Math.max(0, beforeCount - canonicalTeachers.length),
    remappedRefs: remappedRefs,
    teachers: canonicalTeachers
  };
}

function syncTeachersSheet(token) {
  const auth = requireAuth_(token, ['admin', 'personnel_head', 'academic_head']);
  if (!auth.ok) return auth.response;
  try {
    return withScriptLock_(() => {
      const ss = getSpreadsheet_();
      const summary = syncAndCleanTeachers_(ss);
      const appData = buildAllAppData_(ss, auth.session.role);
      return {
        status: 'success',
        message: `ซิงค์ข้อมูลครูสำเร็จ: ครูที่ใช้งาน ${summary.afterCount} คน (ลบข้อมูลค้าง/ซ้ำ ${summary.removedOrphans} แถว, โอนย้ายข้อมูลอ้างอิง ${summary.remappedRefs} รายการ)`,
        summary: summary,
        appData: appData
      };
    });
  } catch (e) {
    Logger.log('syncTeachersSheet error: ' + e.toString());
    return { status: 'error', message: 'ไม่สามารถซิงค์ข้อมูลครูได้: ' + e.message };
  }
}