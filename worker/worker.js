const TZ = "America/Toronto";
// Online reservations for tonight close at this America/Toronto time on open days.
const SAME_DAY_CUTOFF = "16:30";
const HOLIDAYS = new Set(["2026-12-23", "2026-12-24", "2026-12-25"]);

function partsInToronto(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

function torontoToday(now = new Date()) {
  return partsInToronto(now).date;
}

function torontoNowTime(now = new Date()) {
  return partsInToronto(now).time;
}

// Public online booking window: up to 2 calendar months ahead (America/Toronto),
// clamped to the end of the target month (e.g. Dec 31 -> Feb 28). Inclusive.
// Staff/manual reservations (/api/admin/reservations, staff edits) are not limited by this.
function addCalendarMonths(dateStr, months) {
  const bits = dateStr.split("-").map(Number);
  const targetIndex = bits[1] - 1 + months;
  const year = bits[0] + Math.floor(targetIndex / 12);
  const month = (targetIndex % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0, 17)).getUTCDate();
  const day = Math.min(bits[2], lastDay);
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function maxOnlineDate(now = new Date()) {
  return addCalendarMonths(torontoToday(now), 2);
}

function isBeyondOnlineWindow(dateStr, now = new Date()) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && dateStr > maxOnlineDate(now);
}

function isSameDayOnlineCutoff(dateStr, now = new Date()) {
  const parts = partsInToronto(now);
  return dateStr === parts.date && parts.time >= SAME_DAY_CUTOFF;
}

function sameDayCutoffSubmitError(dateStr, now = new Date()) {
  if (!isSameDayOnlineCutoff(dateStr, now)) return null;
  return {
    status: 400,
    error: "same_day_cutoff",
    field: "date",
    message: {
      fr: "Pour une réservation ce soir, veuillez appeler le restaurant directement. 418-656-6667",
      en: "For a reservation tonight, please call the restaurant directly. 418-656-6667",
    },
  };
}

function weekdayName(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "long",
  }).format(new Date(Date.UTC(y, m - 1, d, 17)));
}

function isClosedDate(dateStr) {
  const info = slotsForDate(dateStr);
  return !info.ok || info.closed;
}

function manualSlots() {
  const slots = [];
  for (let minutes = 17 * 60; minutes <= toMinutes("20:00"); minutes += 15) {
    slots.push(fromMinutes(minutes));
  }
  return slots;
}

function isManualSlot(timeStr) {
  return manualSlots().includes(timeStr);
}

// Online reservation slots by weekday (24 h, America/Toronto). Empty list = closed.
// Mirror of onlineReservationSlotsByWeekday in site-config.js: keep both identical.
// Wednesday, Thursday, Sunday: every 30 minutes from 5:00 PM to 7:00 PM.
// Friday, Saturday (two services): 5:00, 5:30, 7:00 and 7:30 PM only. 7:30 PM as the last
// Friday/Saturday slot is still unconfirmed with Bun; change it here and in site-config.js.
// Staff/manual reservations (isManualSlot) are not limited by this.
const ONLINE_RESERVATION_SLOTS_BY_WEEKDAY = {
  Sunday:    ["17:00", "17:30", "18:00", "18:30", "19:00"],
  Monday:    [],
  Tuesday:   [],
  Wednesday: ["17:00", "17:30", "18:00", "18:30", "19:00"],
  Thursday:  ["17:00", "17:30", "18:00", "18:30", "19:00"],
  Friday:    ["17:00", "17:30", "19:00", "19:30"],
  Saturday:  ["17:00", "17:30", "19:00", "19:30"],
};

function slotsForDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return { ok: false, reason: "invalid_date", slots: [] };
  if (HOLIDAYS.has(dateStr)) return { ok: true, closed: true, reason: "holiday", slots: [] };
  const day = weekdayName(dateStr);
  const slots = (ONLINE_RESERVATION_SLOTS_BY_WEEKDAY[day] || []).slice();
  if (!slots.length) {
    return { ok: true, closed: true, reason: "weekly_closed", slots: [] };
  }
  return { ok: true, closed: false, reason: null, slots, weekday: day, lastSlot: slots[slots.length - 1] };
}

// True when the date is an open day but the time is not one of that day's online slots,
// e.g. 18:00 on a Friday or Saturday, or 19:30 on a Wednesday, Thursday or Sunday.
function isOutsideOnlineSlots(dateStr, timeStr) {
  if (!/^\d{2}:\d{2}$/.test(timeStr)) return false;
  const info = slotsForDate(dateStr);
  if (!info.ok || info.closed) return false;
  return !info.slots.includes(timeStr);
}

function formatSlotList(slots, lang) {
  const labels = slots.map((slot) => {
    const [h, m] = slot.split(":").map(Number);
    if (lang === "fr") return h + " h " + String(m).padStart(2, "0");
    const suffix = h >= 12 ? "PM" : "AM";
    return (h % 12 || 12) + ":" + String(m).padStart(2, "0") + " " + suffix;
  });
  if (labels.length < 2) return labels.join("");
  const last = labels.pop();
  return labels.join(", ") + (lang === "fr" ? " ou " : " or ") + last;
}

function isBookableSlot(dateStr, timeStr, now = new Date()) {
  if (timeStr > "20:00") return false;
  const info = slotsForDate(dateStr);
  if (!info.ok || info.closed || !info.slots.includes(timeStr)) return false;
  if (isSameDayOnlineCutoff(dateStr, now)) return false;
  const today = torontoToday(now);
  if (dateStr < today) return false;
  if (isBeyondOnlineWindow(dateStr, now)) return false;
  if (dateStr === today && timeStr <= torontoNowTime(now)) return false;
  return true;
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function fromMinutes(total) {
  const h = String(Math.floor(total / 60)).padStart(2, "0");
  const m = String(total % 60).padStart(2, "0");
  return `${h}:${m}`;
}


const STAFF_COOKIE = "bl_staff";
const SESSION_HOURS = 12;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomBytes(n) {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomInt(min, max) {
  const range = max - min;
  const limit = Math.floor(0x100000000 / range) * range;
  const buf = new Uint32Array(1);
  let x = 0;
  do {
    crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return min + (x % range);
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacHex(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(sig));
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function safeEqual(a, b) {
  const left = await sha256Hex(a);
  const right = await sha256Hex(b);
  return timingSafeEqualHex(left, right);
}

function staffKey(env) {
  return String(env.BALI_STAFF_KEY ?? "").trim();
}

function clientIp(req) {
  return req.headers.get("cf-connecting-ip") || String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
}

async function all(env, sql, params = []) {
  const stmt = env.DB.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  const result = await bound.all();
  return result.results || [];
}

async function run(env, sql, params = []) {
  const stmt = env.DB.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  return bound.run();
}

function nowIso() {
  return new Date().toISOString();
}

function isoFromStored(value) {
  if (value == null) return value;
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return text.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(text) ? text : text + "Z";
  if (/^\d{4}-\d{2}-\d{2} /.test(text)) return text.replace(" ", "T") + "Z";
  return text;
}

const REQUEST_AUDIT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

async function checkRateLimit(env, key, limit, windowMs) {
  const now = Date.now();
  const cutoff = now - windowMs;
  await run(
    env,
    "delete from rate_hits where (expires_at is not null and expires_at <= ?) or (expires_at is null and bucket = ? and hit_at <= ?)",
    [now, key, cutoff],
  );
  const rows = await all(
    env,
    "select count(*) as n, min(hit_at) as oldest from rate_hits where bucket = ? and hit_at > ?",
    [key, cutoff],
  );
  const count = rows[0]?.n ?? 0;
  if (count >= limit) {
    const oldest = Number(rows[0]?.oldest ?? now);
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  await run(
    env,
    "insert into rate_hits (bucket, hit_at, expires_at) values (?, ?, ?)",
    [key, now, now + windowMs],
  );
  return { allowed: true, retryAfterSec: 0 };
}

async function rateLimit(env, key, limit, windowMs) {
  return (await checkRateLimit(env, key, limit, windowMs)).allowed;
}

async function writeRequestAudit(env, req, { endpoint, outcome, reason }) {
  try {
    const id = crypto.randomUUID();
    const createdAt = nowIso();
    const pruneBefore = new Date(Date.now() - REQUEST_AUDIT_RETENTION_MS).toISOString();
    const ip = clientIp(req) || null;
    const country = cleanText(req.headers.get("cf-ipcountry") || req.cf?.country || "", 8) || null;
    const asn = req.cf?.asn != null ? cleanText(String(req.cf.asn), 32) : null;
    const userAgent = cleanText(req.headers.get("user-agent") || "", 200) || null;
    await run(env, "delete from request_audit where created_at < ?", [pruneBefore]);
    await run(
      env,
      `insert into request_audit (id, endpoint, outcome, reason, ip, country, asn, user_agent, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, cleanText(endpoint, 80), cleanText(outcome, 24), reason ? cleanText(reason, 64) : null, ip, country, asn, userAgent, createdAt],
    );
  } catch (error) {
    console.error("request_audit_write_failed", endpoint, outcome, reason, error?.message || String(error));
  }
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      ...headers,
    },
  });
}

function text(status, body) {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

async function readJson(req, limit = 8000) {
  const buf = await req.arrayBuffer();
  if (buf.byteLength > limit) {
    const error = new Error("too_large");
    error.status = 413;
    throw error;
  }
  if (!buf.byteLength) return {};
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    const error = new Error("invalid_json");
    error.status = 400;
    throw error;
  }
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.get("cookie") || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function cookieHeader(token, maxAge) {
  return `${STAFF_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}; Secure`;
}

async function staffSession(env, req) {
  if (!staffKey(env)) return false;
  const token = cookies(req)[STAFF_COOKIE];
  if (!token) return false;
  const rows = await all(env, "select token_hash from staff_sessions where token_hash = ? and expires_at > ?", [await sha256Hex(token), Date.now()]);
  return rows.length > 0;
}

function staffUnset() {
  return json(503, { error: "staff_key_unset", message: "Staff access key not configured yet" });
}

const ALLOWED_ORIGINS = new Set([
  "https://bali-lotus.com",
  "https://www.bali-lotus.com",
]);

function parseRequestOrigin(req) {
  const origin = req.headers.get("origin");
  if (origin !== null) {
    const trimmed = origin.trim();
    if (!trimmed || trimmed.toLowerCase() === "null") return { present: true, valid: false, origin: null };
    try {
      const parsed = new URL(trimmed).origin;
      return { present: true, valid: ALLOWED_ORIGINS.has(parsed), origin: parsed };
    } catch {
      return { present: true, valid: false, origin: null };
    }
  }
  const referer = req.headers.get("referer");
  if (referer !== null && referer.trim() !== "") {
    try {
      const parsed = new URL(referer.trim()).origin;
      return { present: true, valid: ALLOWED_ORIGINS.has(parsed), origin: parsed };
    } catch {
      return { present: true, valid: false, origin: null };
    }
  }
  return { present: false, valid: false, origin: null };
}

function rejectBadOrigin(req, { requireHeader = true } = {}) {
  const info = parseRequestOrigin(req);
  if (info.present) {
    return info.valid ? null : json(403, { error: "csrf_origin_denied" });
  }
  return requireHeader ? json(403, { error: "csrf_origin_denied" }) : null;
}

async function requireStaff(env, req) {
  if (!staffKey(env)) return staffUnset();
  if (await staffSession(env, req)) return null;
  return json(401, { error: "staff_auth_required" });
}

async function requireStaffWrite(env, req) {
  // Reject explicit cross-origin requests immediately (even if unauthenticated)
  const crossOrigin = rejectBadOrigin(req, { requireHeader: false });
  if (crossOrigin) return crossOrigin;
  // Require valid staff session
  const denied = await requireStaff(env, req);
  if (denied) return denied;
  // Require Origin or Referer on all cookie-authenticated state-changing admin requests
  return rejectBadOrigin(req, { requireHeader: true });
}

function cleanText(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function digits(phone) {
  return String(phone ?? "").replace(/\D/g, "");
}

function nationalPhoneDigits(phone) {
  let value = digits(phone);
  if (value.length === 11 && value.startsWith("1")) value = value.slice(1);
  return value;
}

function formatPhone(phone) {
  const value = nationalPhoneDigits(phone);
  if (value.length !== 10) return "";
  return `${value.slice(0, 3)} ${value.slice(3, 6)}-${value.slice(6)}`;
}

function validEmail(email) {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email);
}

const CONTROL_OR_ZERO_WIDTH_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u200B-\u200D\uFEFF]/;
const HTML_OR_SCRIPT_RE = /[<>]|<\s*\/?\s*[a-z]|javascript\s*:|data\s*:\s*text\/html|\bon[a-z]+\s*=/i;
const EXPLICIT_URL_RE = /(?:https?:\/\/|www\.)\S+/i;
const BARE_URL_LONG_TLD_RE = /(?:^|[\s([{"'])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]+)*\.(?:com|net|org|info|biz|xyz|top|click|link)(?:\/[^\s]*)?(?=$|[\s)\]}"',;:!?])/;
const BARE_URL_SHORT_TLD_RE = /(?:^|[\s([{"'])(?:[a-z0-9-]+\.[a-z0-9-]+\.(?:ca|io|co|ru|cn|me|gg|ly)(?:\/[^\s]*)?|[a-z0-9-]+\.(?:ca|io|co|ru|cn|me|gg|ly)\/[^\s]+)(?=$|[\s)\]}"',;:!?])/;

function hasUrlLikeText(raw) {
  const s = String(raw ?? "");
  return EXPLICIT_URL_RE.test(s) || BARE_URL_LONG_TLD_RE.test(s) || BARE_URL_SHORT_TLD_RE.test(s);
}
const GUEST_NAME_ALLOWED_RE = /^[\p{L}\p{M}\s'.\u2019-]+$/u;
const JUNK_NAME_TOKENS = new Set([
  "asdf", "asdfg", "asdfgh", "qwerty", "qwert", "azerty", "zxcv", "zxcvb",
  "test", "testing", "tester", "fake", "spam", "bot", "admin", "root",
  "null", "undefined", "none", "n/a", "na", "foo", "bar", "baz",
  "abc", "abcd", "abcde", "xyz", "xxx", "xxxx",
]);
const SEQUENTIAL_DIGITS = new Set([
  "0123456789", "1234567890", "9876543210", "0987654321",
  "0123456", "1234567", "2345678", "3456789", "7654321", "9876543",
]);

function hasDisallowedMarkup(raw) {
  const s = String(raw ?? "");
  return CONTROL_OR_ZERO_WIDTH_RE.test(s) || HTML_OR_SCRIPT_RE.test(s);
}

function isValidNanpPhone(phone) {
  const d = nationalPhoneDigits(phone);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) return false;
  if (/^(\d)\1{9}$/.test(d)) return false;
  const local = d.slice(3);
  if (/^(\d)\1{6}$/.test(local)) return false;
  if (SEQUENTIAL_DIGITS.has(d) || SEQUENTIAL_DIGITS.has(local)) return false;
  if (/^\d{3}55501\d{2}$/.test(d)) return false;
  if (/^\d{3}5555555$/.test(d)) return false;
  return true;
}

function isJunkGuestName(name, { allowTestNames = false } = {}) {
  const lettersOnly = (name.match(/\p{L}/gu) || []).join("").toLowerCase();
  if (lettersOnly.length < 2) return true;
  if (new Set(lettersOnly).size < 2) return true;
  if (/(.)\1{3,}/u.test(lettersOnly)) return true;
  const tokens = name.toLowerCase().split(/[\s'.\u2019-]+/).filter(Boolean);
  if (!tokens.length) return true;
  const allJunk = tokens.every((tok) => {
    if (allowTestNames && (tok === "test" || tok === "testing" || tok === "tester")) return false;
    return JUNK_NAME_TOKENS.has(tok);
  });
  return allJunk;
}

function validateGuestFields(raw = {}, { requireEmail = false, allowTestNames = false } = {}) {
  const rawName = String(raw.name ?? "");
  const rawPhone = String(raw.phone ?? "");
  const rawEmail = String(raw.email ?? "");
  const rawNotes = String(raw.notes ?? "");

  const name = cleanText(rawName, 80);
  const phone = cleanText(rawPhone, 30);
  const email = cleanText(rawEmail, 120);
  const notes = cleanText(rawNotes, 500);

  if (hasDisallowedMarkup(rawName) || hasUrlLikeText(name)) {
    return {
      ok: false,
      error: "invalid_name",
      field: "name",
      reason: "invalid_name_markup",
      message: {
        fr: "Veuillez entrer un nom valide (lettres uniquement, sans lien ni balise).",
        en: "Please enter a valid name (letters only, no links or markup).",
      },
    };
  }
  if (name.length < 2 || !GUEST_NAME_ALLOWED_RE.test(name) || isJunkGuestName(name, { allowTestNames })) {
    return {
      ok: false,
      error: "invalid_name",
      field: "name",
      reason: "invalid_name",
      message: {
        fr: "Veuillez entrer votre nom complet (au moins 2 lettres).",
        en: "Please enter your full name (at least 2 letters).",
      },
    };
  }

  if (!phone) {
    return {
      ok: false,
      error: "missing_phone",
      field: "phone",
      reason: "missing_phone",
      message: {
        fr: "Veuillez entrer votre numéro de téléphone (10 chiffres, ex. 418 656-6667).",
        en: "Please enter your phone number (10 digits, e.g. 418 656-6667).",
      },
    };
  }
  if (hasDisallowedMarkup(rawPhone) || !isValidNanpPhone(phone)) {
    return {
      ok: false,
      error: "invalid_phone",
      field: "phone",
      reason: "invalid_phone",
      message: {
        fr: "Numéro de téléphone invalide : veuillez entrer un numéro nord-américain valide à 10 chiffres (ex. 418 656-6667).",
        en: "Invalid phone number: please enter a valid 10-digit North American phone number (e.g. 418 656-6667).",
      },
    };
  }

  if (requireEmail && !email) {
    return {
      ok: false,
      error: "missing_email",
      field: "email",
      reason: "missing_email",
      message: {
        fr: "Veuillez indiquer une adresse courriel valide.",
        en: "Please enter a valid email address.",
      },
    };
  }
  if (email && (hasDisallowedMarkup(rawEmail) || !validEmail(email))) {
    return {
      ok: false,
      error: "invalid_email",
      field: "email",
      reason: "invalid_email",
      message: {
        fr: "Veuillez indiquer une adresse courriel valide.",
        en: "Please enter a valid email address.",
      },
    };
  }

  if (notes && (hasDisallowedMarkup(rawNotes) || hasUrlLikeText(notes))) {
    return {
      ok: false,
      error: "invalid_notes",
      field: "notes",
      reason: "invalid_notes_markup",
      message: {
        fr: "Les notes ne peuvent pas contenir de liens ni de balises HTML.",
        en: "Notes cannot contain links or HTML markup.",
      },
    };
  }

  return {
    ok: true,
    name,
    phoneDigits: nationalPhoneDigits(phone),
    formattedPhone: formatPhone(phone),
    email,
    notes,
  };
}

function newCode() {
  let code = "BL-";
  const bytes = randomBytes(6);
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

function dateOnly(value) {
  const textValue = String(value ?? "");
  return /^\d{4}-\d{2}-\d{2}/.test(textValue) ? textValue.slice(0, 10) : textValue;
}

function publicReservation(row) {
  return {
    id: row.id,
    confirmationCode: row.confirmation_code,
    partySize: row.party_size,
    date: dateOnly(row.reservation_date),
    time: row.reservation_time,
    name: row.guest_name,
    phone: formatPhone(row.phone) || row.phone,
    email: row.email,
    notes: row.notes,
    status: row.status,
    source: row.source === "manual" ? "manual" : "online",
    createdAt: isoFromStored(row.created_at),
    tables: parseStoredTables(row.tables),
  };
}

// Table assignment (staff only). 26 tables (Van's corrected list, Dec 26 2026); optional; multi-select.
// Stored in reservations.tables as a JSON array string, e.g. '["4","5"]'.
const TABLE_IDS = [
  "1", "2", "3", "4", "5", "6",
  "8", "9", "10", "11", "12", "14", "15", "16",
  "17", "18", "19", "20", "21", "24", "25", "22",
  "27", "28", "29", "30",
];
// Legacy table IDs from the previous 28-table list that are no longer assignable.
// Existing D1 rows may still store them; reads keep showing them (never dropped),
// but new assignments (create / PATCH with "tables") reject them with invalid_tables.
const LEGACY_TABLE_IDS = ["4a", "4b", "5a", "5b", "7", "13", "23", "26"];
const TABLE_ORDER = new Map(TABLE_IDS.map((id, index) => [id, index]));
// Soft overlap hint only (never blocks): same table on another active reservation
// the same day whose start time is less than this many minutes apart.
const TABLE_OVERLAP_MINUTES = 120;

function parseStoredTables(value) {
  if (Array.isArray(value)) return canonicalTables(value);
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? canonicalTables(parsed) : [];
  } catch {
    return [];
  }
}

const LEGACY_TABLE_SET = new Set(LEGACY_TABLE_IDS);

// Sort key: current tables in canonical order first, then legacy tables in the old order.
function storedTableRank(id) {
  if (TABLE_ORDER.has(id)) return TABLE_ORDER.get(id);
  return TABLE_IDS.length + LEGACY_TABLE_IDS.indexOf(id);
}

function canonicalTables(list) {
  const seen = new Set();
  for (const item of list) {
    const id = String(item ?? "").trim().toLowerCase();
    // Keep legacy IDs already stored on existing rows so they are returned, not silently dropped.
    if (TABLE_ORDER.has(id) || LEGACY_TABLE_SET.has(id)) seen.add(id);
  }
  return [...seen].sort((a, b) => storedTableRank(a) - storedTableRank(b));
}

// undefined / null => not provided (ok; tables stay unchanged or default to []).
function normalizeTablesInput(value) {
  if (value === undefined || value === null) return { ok: true, provided: false, tables: [] };
  if (!Array.isArray(value)) return { ok: false };
  if (value.length > TABLE_IDS.length) return { ok: false };
  const out = new Set();
  for (const item of value) {
    if (typeof item !== "string" && typeof item !== "number") return { ok: false };
    const id = String(item).trim().toLowerCase();
    if (!TABLE_ORDER.has(id)) return { ok: false };
    out.add(id);
  }
  return { ok: true, provided: true, tables: [...out].sort((a, b) => TABLE_ORDER.get(a) - TABLE_ORDER.get(b)) };
}

function invalidTables() {
  return json(400, {
    error: "invalid_tables",
    field: "tables",
    allowedTables: TABLE_IDS,
    message: {
      fr: "Table invalide. Choisissez parmi : " + TABLE_IDS.join(", ") + ".",
      en: "Invalid table. Choose from: " + TABLE_IDS.join(", ") + ".",
    },
  });
}

function minutesOf(time) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(time ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Adds tables (always an array) and tableWarnings (soft hints, possibly empty).
function staffReservation(row, sameDayRows) {
  const base = publicReservation(row);
  const warnings = [];
  if (base.tables.length && row.status !== "cancelled" && Array.isArray(sameDayRows)) {
    const mine = minutesOf(row.reservation_time);
    for (const other of sameDayRows) {
      if (other.id === row.id || other.status === "cancelled") continue;
      if (dateOnly(other.reservation_date) !== base.date) continue;
      const theirs = minutesOf(other.reservation_time);
      if (mine == null || theirs == null || Math.abs(mine - theirs) >= TABLE_OVERLAP_MINUTES) continue;
      const otherTables = parseStoredTables(other.tables);
      for (const table of base.tables) {
        if (otherTables.includes(table)) {
          warnings.push({
            table,
            reservationId: other.id,
            confirmationCode: other.confirmation_code,
            name: other.guest_name,
            time: other.reservation_time,
            status: other.status,
          });
        }
      }
    }
  }
  return {
    ...base,
    tableWarnings: warnings,
    arrived: Boolean(row.arrived_at),
    arrived_at: row.arrived_at || null,
  };
}

async function staffReservationById(env, id) {
  const rows = await all(env, "select * from reservations where id = ?", [id]);
  if (!rows.length) return null;
  const sameDay = await all(env, "select * from reservations where reservation_date = ? and deleted_at is null", [dateOnly(rows[0].reservation_date)]);
  return staffReservation(rows[0], sameDay);
}

function challengeSecret(env) {
  const secret = String(env.CHALLENGE_SECRET ?? "").trim();
  if (!secret) throw new Error("challenge_secret_missing");
  return secret;
}

async function signChallenge(env, nonce, issuedAt, a, b) {
  return hmacHex(challengeSecret(env), `${nonce}.${issuedAt}.${a}.${b}`);
}

async function issueChallenge(env, req) {
  if (!(await rateLimit(env, `challenge:${clientIp(req)}`, 30, 15 * 60 * 1000))) {
    return json(429, {
      error: "rate_limited",
      message: {
        fr: "Trop de demandes. Veuillez réessayer dans quelques minutes.",
        en: "Too many requests. Please try again in a few minutes.",
      },
    });
  }
  const nonce = bytesToHex(randomBytes(16));
  const issuedAt = Date.now();
  const a = randomInt(1, 10);
  const b = randomInt(1, 10);
  const signature = await signChallenge(env, nonce, issuedAt, a, b);
  return json(200, {
    nonce,
    issuedAt,
    a,
    b,
    signature,
    expiresInMs: 10 * 60 * 1000,
    prompt: {
      fr: `Combien font ${a} + ${b} ?`,
      en: `What is ${a} + ${b}?`,
    },
  });
}

const TURNSTILE_HOSTS = ["bali-lotus.com", "www.bali-lotus.com"];

async function verifyTurnstile(env, req, body) {
  const token = body.turnstileToken || body["cf-turnstile-response"];
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
    return { ok: false, status: 400, error: "turnstile_missing" };
  }
  const secret = String(env.TURNSTILE_SECRET ?? "").trim();
  if (!secret) return { ok: false, status: 403, error: "turnstile_failed" };
  let result;
  try {
    const params = new URLSearchParams({ secret, response: token });
    const ip = req.headers.get("cf-connecting-ip");
    if (ip) params.set("remoteip", ip);
    const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
    });
    if (!resp.ok) return { ok: false, status: 403, error: "turnstile_failed" };
    result = await resp.json();
  } catch {
    return { ok: false, status: 403, error: "turnstile_failed" };
  }
  if (!result || typeof result !== "object") return { ok: false, status: 403, error: "turnstile_failed" };
  if (
    result.success !== true ||
    result.action !== "reservation" ||
    !TURNSTILE_HOSTS.includes(result.hostname)
  ) {
    return { ok: false, status: 403, error: "turnstile_failed" };
  }
  return { ok: true };
}

function getAdminAlertRecipients(env) {
  const raw = String(env?.ADMIN_ALERT_RECIPIENTS || "").trim();
  if (!raw) return [];
  return [...new Set(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => validEmail(item)),
  )];
}
const ADMIN_ALERT_FROM = { email: "reservations@notify.bali-lotus.com", name: "Restaurant Bali-Lotus" };
const ADMIN_URL = "https://bali-lotus.com/admin";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatEasternTimestamp(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return String(value ?? "");
  const formatted = new Intl.DateTimeFormat("fr-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return formatted + " (heure de l'Est)";
}

function buildAdminAlert(reservation) {
  const name = reservation.name || "";
  const partySize = reservation.partySize ?? "";
  const date = reservation.date || "";
  const time = reservation.time || "";
  const phone = reservation.phone || "";
  const email = reservation.email || "";
  const notes = reservation.notes || "";
  const code = reservation.confirmationCode || "";
  const submitted = formatEasternTimestamp(reservation.createdAt);
  const subject = `Nouvelle demande de réservation — ${name} (${partySize} pers., ${date} à ${time})`;

  const textLines = [
    "Nouvelle demande de réservation en ligne — Restaurant Bali-Lotus",
    "",
    `Nom : ${name}`,
    `Personnes : ${partySize}`,
    `Date : ${date}`,
    `Heure : ${time}`,
    `Téléphone : ${phone}`,
  ];
  if (email) textLines.push(`Courriel : ${email}`);
  if (notes) textLines.push(`Notes : ${notes}`);
  textLines.push(`Référence : ${code}`);
  textLines.push(`Demande reçue le : ${submitted}`);
  textLines.push("Statut : En attente");
  textLines.push("");
  textLines.push("Cette réservation reste « En attente » jusqu'à ce que l'équipe la confirme ou la refuse par SMS ou par téléphone.");
  textLines.push("");
  textLines.push(`Ouvrir l'Espace équipe : ${ADMIN_URL}`);
  const text = textLines.join("\n");

  const telHref = String(phone).replace(/[^\d+]/g, "");
  const row = (label, valueHtml) =>
    `<tr><td style="padding:8px 14px 8px 0;color:#b8a99a;vertical-align:top;white-space:nowrap;">${label}</td><td style="padding:8px 0;color:#f4efe8;">${valueHtml}</td></tr>`;
  const html = `<!doctype html>
<html lang="fr">
<body style="margin:0;padding:0;background:#14110f;font-family:Georgia,'Times New Roman',serif;">
  <div style="max-width:560px;margin:0 auto;padding:28px 22px;color:#f4efe8;">
    <p style="margin:0 0 4px;color:#c9a46a;letter-spacing:1px;font-size:13px;text-transform:uppercase;">Restaurant Bali-Lotus</p>
    <h1 style="margin:0 0 10px;font-size:24px;color:#f4efe8;">Nouvelle demande de réservation</h1>
    <p style="margin:0 0 18px;color:#d8cfc4;">Une nouvelle demande de réservation en ligne vient d'être reçue.</p>
    <table role="presentation" style="border-collapse:collapse;width:100%;font-size:16px;">
      ${row("Nom", escapeHtml(name))}
      ${row("Personnes", escapeHtml(partySize))}
      ${row("Date", escapeHtml(date))}
      ${row("Heure", escapeHtml(time))}
      ${row("Téléphone", phone ? `<a href="tel:${escapeHtml(telHref)}" style="color:#e2c08a;">${escapeHtml(phone)}</a>` : "—")}
      ${email ? row("Courriel", `<a href="mailto:${escapeHtml(email)}" style="color:#e2c08a;">${escapeHtml(email)}</a>`) : ""}
      ${notes ? row("Notes", escapeHtml(notes).replace(/\r?\n/g, "<br>")) : ""}
      ${row("Référence", escapeHtml(code))}
      ${row("Demande reçue le", escapeHtml(submitted))}
      ${row("Statut", "<strong>En attente</strong>")}
    </table>
    <p style="margin:24px 0;">
      <a href="${ADMIN_URL}" style="display:inline-block;background:#8c2f2f;color:#ffffff;text-decoration:none;padding:13px 22px;border-radius:6px;font-size:16px;">Ouvrir l'Espace équipe</a>
    </p>
    <p style="margin:0;color:#d8cfc4;font-size:14px;">Cette réservation reste <strong>En attente</strong> jusqu'à ce que l'équipe la confirme ou la refuse par SMS ou par téléphone.</p>
  </div>
</body>
</html>`;
  return { subject, text, html };
}

async function notifyAdminsOfReservation(env, reservation) {
  try {
    if (!env.EMAIL || typeof env.EMAIL.send !== "function") {
      console.error("admin_email_binding_missing", reservation?.confirmationCode || "");
      return;
    }
    const recipients = getAdminAlertRecipients(env);
    if (!recipients.length) {
      console.warn("admin_email_recipients_unconfigured", reservation?.confirmationCode || "");
      return;
    }
    const { subject, text, html } = buildAdminAlert(reservation);
    const results = await Promise.allSettled(
      recipients.map((to) =>
        env.EMAIL.send({ from: ADMIN_ALERT_FROM, to, subject, html, text }),
      ),
    );
    results.forEach((result, index) => {
      const to = recipients[index];
      if (result.status === "rejected") {
        const err = result.reason;
        console.error(
          "admin_email_failed",
          JSON.stringify({
            to,
            reference: reservation?.confirmationCode || "",
            code: err && typeof err === "object" && "code" in err ? err.code : "",
            message: err?.message || String(err),
          }),
        );
      } else {
        console.log(
          "admin_email_sent",
          JSON.stringify({ to, reference: reservation?.confirmationCode || "", messageId: result.value?.messageId || "" }),
        );
      }
    });
  } catch (error) {
    console.error("admin_email_notify_failed", error?.message || String(error));
  }
}

// ---------------------------------------------------------------------------
// Web Push (RFC 8030 delivery, RFC 8291 aes128gcm encryption, RFC 8292 VAPID).
// Pure Web Crypto; no external libraries. Secrets VAPID_PUBLIC_KEY,
// VAPID_PRIVATE_KEY (base64url) and VAPID_SUBJECT live only in Worker secrets.
// ---------------------------------------------------------------------------
const PUSH_TTL_SECONDS = 24 * 60 * 60;
const VAPID_JWT_TTL_SECONDS = 12 * 60 * 60;
const PUSH_RECORD_SIZE = 4096;
const PUSH_MAX_PLAINTEXT = 3993; // 4096 - 16 (GCM tag) - 1 (delimiter) - padding budget

function pushB64UrlEncode(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < view.length; i++) bin += String.fromCharCode(view[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pushB64UrlDecode(value) {
  const text = String(value ?? "").trim();
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(text) && !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
    throw new Error("invalid_base64url");
  }
  let b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function pushConcat(...arrays) {
  const parts = arrays.map((a) => (a instanceof Uint8Array ? a : new Uint8Array(a)));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

const pushUtf8 = (text) => new TextEncoder().encode(text);

async function pushHmac(keyBytes, data) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
}

// HKDF-SHA256 expand for a single block (L <= 32).
async function pushHkdfExpand(prk, info, length) {
  const block = await pushHmac(prk, pushConcat(info, new Uint8Array([1])));
  return block.slice(0, length);
}

function vapidConfig(env) {
  const publicKey = String(env?.VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = String(env?.VAPID_PRIVATE_KEY ?? "").trim();
  const subject = String(env?.VAPID_SUBJECT ?? "").trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: subject || "mailto:reservations@notify.bali-lotus.com" };
}

async function importVapidPrivateKey(publicKeyB64, privateKeyB64) {
  const pub = pushB64UrlDecode(publicKeyB64);
  const d = pushB64UrlDecode(privateKeyB64);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("invalid_vapid_public_key");
  if (d.length !== 32) throw new Error("invalid_vapid_private_key");
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: pushB64UrlEncode(pub.slice(1, 33)),
    y: pushB64UrlEncode(pub.slice(33, 65)),
    d: pushB64UrlEncode(d),
    ext: true,
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

// RFC 8292: signed JWT, ES256, aud = push service origin.
async function signVapidJwt({ audience, subject, publicKey, privateKey, now = Date.now() }) {
  const header = pushB64UrlEncode(pushUtf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = pushB64UrlEncode(
    pushUtf8(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(now / 1000) + VAPID_JWT_TTL_SECONDS,
        sub: subject,
      }),
    ),
  );
  const signingInput = `${header}.${claims}`;
  const key = await importVapidPrivateKey(publicKey, privateKey);
  // Web Crypto ECDSA output is raw r||s (64 bytes), exactly the JWS ES256 format.
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, pushUtf8(signingInput));
  return `${signingInput}.${pushB64UrlEncode(signature)}`;
}

async function buildVapidAuthorization(endpoint, config, now = Date.now()) {
  const audience = new URL(endpoint).origin;
  const jwt = await signVapidJwt({ audience, subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey, now });
  return `vapid t=${jwt}, k=${config.publicKey}`;
}

// RFC 8291 + RFC 8188 aes128gcm.
// Returns the full binary body: salt(16) | rs(4) | idlen(1) | as_public(65) | ciphertext.
async function encryptWebPushPayload(plaintext, uaPublicB64, authSecretB64, options = {}) {
  const plain = typeof plaintext === "string" ? pushUtf8(plaintext) : new Uint8Array(plaintext);
  if (plain.length > PUSH_MAX_PLAINTEXT) throw new Error("payload_too_large");
  const uaPublic = pushB64UrlDecode(uaPublicB64);
  const authSecret = pushB64UrlDecode(authSecretB64);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("invalid_p256dh");
  if (authSecret.length !== 16) throw new Error("invalid_auth");

  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const asKeys = options.asKeyPair || (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]));
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", asKeys.publicKey));
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asKeys.privateKey, 256));

  // RFC 8291 section 3.4
  const prkKey = await pushHmac(authSecret, ecdhSecret);
  const keyInfo = pushConcat(pushUtf8("WebPush: info\u0000"), uaPublic, asPublic);
  const ikm = await pushHkdfExpand(prkKey, keyInfo, 32);

  // RFC 8188 section 2.2
  const salt = options.salt ? new Uint8Array(options.salt) : randomBytes(16);
  if (salt.length !== 16) throw new Error("invalid_salt");
  const prk = await pushHmac(salt, ikm);
  const cek = await pushHkdfExpand(prk, pushUtf8("Content-Encoding: aes128gcm\u0000"), 16);
  const nonce = await pushHkdfExpand(prk, pushUtf8("Content-Encoding: nonce\u0000"), 12);

  const record = pushConcat(plain, new Uint8Array([2])); // 0x02 = last record delimiter
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, record));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, PUSH_RECORD_SIZE, false);
  return pushConcat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

function validPushEndpoint(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname;
  } catch {
    return false;
  }
}

function validPushKey(value, expectedLength, requireUncompressedPoint) {
  if (typeof value !== "string" || value.length > 200) return false;
  try {
    const bytes = pushB64UrlDecode(value);
    if (bytes.length !== expectedLength) return false;
    if (requireUncompressedPoint && bytes[0] !== 4) return false;
    return true;
  } catch {
    return false;
  }
}

// Public on purpose: refreshPushState() probes it on page load, before staff login.
// It only exposes the VAPID *public* key, which every subscribing browser receives anyway.
async function getPushVapidPublicKey(env, req) {
  const publicKey = String(env?.VAPID_PUBLIC_KEY ?? "").trim();
  if (!publicKey) return json(503, { error: "push_not_configured" });
  return json(200, { publicKey });
}

async function subscribePush(env, req) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  const body = await readJson(req);
  const sub = body && typeof body.subscription === "object" && body.subscription ? body.subscription : null;
  const keys = sub && typeof sub.keys === "object" && sub.keys ? sub.keys : {};
  if (!sub || !validPushEndpoint(sub.endpoint)) return json(400, { error: "invalid_endpoint" });
  if (!validPushKey(keys.p256dh, 65, true) || !validPushKey(keys.auth, 16, false)) {
    return json(400, { error: "invalid_subscription_keys" });
  }
  const now = nowIso();
  const userAgent = cleanText(req.headers.get("user-agent"), 300) || null;
  await run(
    env,
    `insert into push_subscriptions (id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?)
     on conflict(endpoint) do update set
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent,
       updated_at = excluded.updated_at`,
    [crypto.randomUUID(), sub.endpoint, keys.p256dh, keys.auth, userAgent, now, now],
  );
  return json(200, { ok: true });
}

async function unsubscribePush(env, req) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  const body = await readJson(req);
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : body?.subscription?.endpoint;
  if (typeof endpoint !== "string" || !endpoint || endpoint.length > 2048) return json(400, { error: "invalid_endpoint" });
  await run(env, "delete from push_subscriptions where endpoint = ?", [endpoint]);
  return json(200, { ok: true });
}

function buildPushPayload(reservation) {
  const count = Number(reservation.partySize) || 0;
  const people = `${count} personne${count > 1 ? "s" : ""}`;
  return {
    title: "🪷 Nouvelle réservation en attente",
    body: `${reservation.name || ""} — ${people}, ${reservation.date} à ${reservation.time}`,
    url: "/admin",
    tag: `bali-lotus-${reservation.confirmationCode || reservation.id || ""}`,
  };
}

async function sendWebPush(config, row, payloadBytes) {
  const body = await encryptWebPushPayload(payloadBytes, row.p256dh, row.auth);
  const authorization = await buildVapidAuthorization(row.endpoint, config);
  const response = await fetch(row.endpoint, {
    method: "POST",
    headers: {
      authorization,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: String(PUSH_TTL_SECONDS),
      urgency: "high",
    },
    body,
  });
  return response.status;
}

// Never throws: push failures must not affect reservation creation.
async function notifyPushOfReservation(env, reservation) {
  try {
    const config = vapidConfig(env);
    if (!config) {
      console.log("web_push_not_configured", reservation?.confirmationCode || "");
      return;
    }
    const rows = await all(env, "select endpoint, p256dh, auth from push_subscriptions");
    if (!rows.length) return;
    const payloadBytes = pushUtf8(JSON.stringify(buildPushPayload(reservation)));
    const results = await Promise.allSettled(rows.map((row) => sendWebPush(config, row, payloadBytes)));
    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      const endpoint = rows[i].endpoint;
      if (result.status === "rejected") {
        console.error("web_push_failed", JSON.stringify({ reference: reservation?.confirmationCode || "", message: result.reason?.message || String(result.reason) }));
        continue;
      }
      const status = result.value;
      if (status === 404 || status === 410) {
        try {
          await run(env, "delete from push_subscriptions where endpoint = ?", [endpoint]);
          console.log("web_push_pruned", JSON.stringify({ status, reference: reservation?.confirmationCode || "" }));
        } catch (error) {
          console.error("web_push_prune_failed", error?.message || String(error));
        }
      } else if (status < 200 || status >= 300) {
        console.error("web_push_rejected", JSON.stringify({ status, reference: reservation?.confirmationCode || "" }));
      }
    }
  } catch (error) {
    console.error("web_push_notify_failed", error?.message || String(error));
  }
}

function schedulePushNotification(env, reservation, ctx) {
  try {
    const task = notifyPushOfReservation(env, reservation).catch((error) => {
      console.error("web_push_notify_failed", error?.message || String(error));
    });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(task);
  } catch (error) {
    console.error("web_push_schedule_failed", error?.message || String(error));
  }
}

async function createReservation(env, req, ctx) {
  const endpoint = "POST /api/reservations";
  const auditReject = (reason) => writeRequestAudit(env, req, { endpoint, outcome: "rejected", reason });
  const badOrigin = rejectBadOrigin(req, { requireHeader: true });
  if (badOrigin) {
    await auditReject("origin_denied");
    return badOrigin;
  }
  const ip = clientIp(req);
  const ip15m = await checkRateLimit(env, `book:ip15m:${ip}`, 3, 15 * 60 * 1000);
  if (!ip15m.allowed) {
    await auditReject("rate_limited_ip_15m");
    return json(429, {
      error: "rate_limited",
      message: {
        fr: "Trop de demandes. Veuillez réessayer dans quelques minutes ou appeler le 418 656-6667.",
        en: "Too many requests. Please try again in a few minutes or call 418 656-6667.",
      },
    }, { "retry-after": String(ip15m.retryAfterSec) });
  }
  const ip24h = await checkRateLimit(env, `book:ip24h:${ip}`, 8, 24 * 60 * 60 * 1000);
  if (!ip24h.allowed) {
    await auditReject("rate_limited_ip_24h");
    return json(429, {
      error: "rate_limited",
      message: {
        fr: "Limite quotidienne de demandes atteinte. Veuillez appeler le 418 656-6667.",
        en: "Daily request limit reached. Please call 418 656-6667.",
      },
    }, { "retry-after": String(ip24h.retryAfterSec) });
  }
  const body = await readJson(req);
  if (cleanText(body.website, 120) || cleanText(body.company, 80)) {
    await auditReject("honeypot");
    return json(400, {
      error: "rejected",
      message: {
        fr: "La demande n'a pas pu être envoyée.",
        en: "The request could not be sent.",
      },
    });
  }
  const partySize = Number(body.partySize);
  if (!Number.isInteger(partySize) || partySize < 1) {
    await auditReject("invalid_party_size");
    return json(400, { error: "invalid_party_size" });
  }
  if (partySize > 4) {
    await auditReject("party_too_large");
    return json(400, {
      error: "party_too_large",
      message: {
        fr: "Les réservations de 5 personnes ou plus se font par téléphone au 418 656-6667.",
        en: "Reservations for 5 or more guests must be made by phone at 418 656-6667.",
      },
    });
  }
  const turnstile = await verifyTurnstile(env, req, body);
  if (!turnstile.ok) {
    await auditReject(turnstile.error || "turnstile_failed");
    const message = turnstile.error === "turnstile_missing"
      ? {
          fr: "Veuillez compléter la vérification de sécurité.",
          en: "Please complete the security verification.",
        }
      : {
          fr: "La vérification de sécurité a échoué. Veuillez la refaire et réessayer.",
          en: "The security verification failed. Please complete it again and retry.",
        };
    return json(turnstile.status, { error: turnstile.error, field: "verification", message });
  }
  const date = cleanText(body.date, 10);
  const time = cleanText(body.time, 5);
  if (!date) {
    await auditReject("missing_date");
    return json(400, { error: "missing_date", field: "date", message: { fr: "Veuillez choisir une date.", en: "Please choose a date." } });
  }
  if (!time) {
    await auditReject("missing_time");
    return json(400, { error: "missing_time", field: "time", message: { fr: "Veuillez choisir une heure.", en: "Please choose a time." } });
  }
  const allowTestNames = String(env.ALLOW_TEST_NAMES || "").toLowerCase() === "true";
  const guest = validateGuestFields(body, { requireEmail: false, allowTestNames });
  if (!guest.ok) {
    await auditReject(guest.reason || guest.error);
    return json(400, { error: guest.error, field: guest.field, message: guest.message });
  }
  const { name, phoneDigits, formattedPhone, email, notes } = guest;
  const phoneHash = await sha256Hex(`phone:${phoneDigits}`);
  const phone24h = await checkRateLimit(env, `book:phone24h:${phoneHash.slice(0, 24)}`, 3, 24 * 60 * 60 * 1000);
  if (!phone24h.allowed) {
    await auditReject("rate_limited_phone_24h");
    return json(429, {
      error: "rate_limited",
      message: {
        fr: "Trop de demandes pour ce numéro aujourd'hui. Veuillez appeler le 418 656-6667.",
        en: "Too many requests for this phone number today. Please call 418 656-6667.",
      },
    }, { "retry-after": String(phone24h.retryAfterSec) });
  }
  const now = new Date();
  const cutoffError = sameDayCutoffSubmitError(date, now);
  if (cutoffError) {
    await auditReject("same_day_cutoff");
    return json(cutoffError.status, {
      error: cutoffError.error,
      field: cutoffError.field,
      message: cutoffError.message,
    });
  }
  if (isBeyondOnlineWindow(date, now)) {
    await auditReject("too_far_ahead");
    return json(400, {
      error: "too_far_ahead",
      message: {
        fr: "Les réservations en ligne se font au maximum 2 mois à l'avance. Pour une date plus éloignée, veuillez appeler le 418 656-6667.",
        en: "Online reservations can be made up to 2 months in advance. For a later date, please call 418 656-6667.",
      },
    });
  }
  const blocked = await blockedDateRow(env, date);
  if (isWholeDayBlocked(blocked)) {
    await auditReject("blocked_date");
    return blockedDateRejection(blocked);
  }
  if (blocked && (blockedSlotTimes(blocked) || []).includes(time)) {
    await auditReject("blocked_slot");
    return blockedSlotRejection();
  }
  if (time > "20:00" || !isBookableSlot(date, time, now)) {
    await auditReject("invalid_slot");
    if (isOutsideOnlineSlots(date, time)) {
      const daySlots = slotsForDate(date).slots;
      return json(400, {
        error: "invalid_slot",
        field: "time",
        message: {
          fr: "Cette heure n'est pas offerte en ligne pour cette date. Heures offertes : " + formatSlotList(daySlots, "fr") + ". Veuillez en choisir une.",
          en: "That time is not offered online for that date. Available times: " + formatSlotList(daySlots, "en") + ". Please choose one of them.",
        },
      });
    }
    return json(400, {
      error: "invalid_slot",
      message: {
        fr: "Cette date ou cette heure n'est pas disponible.",
        en: "That date or time is not available.",
      },
    });
  }
  const existing = await all(
    env,
    "select phone from reservations where reservation_date = ? and status in ('pending', 'confirmed') and deleted_at is null",
    [date],
  );
  if (existing.some((row) => nationalPhoneDigits(row.phone) === phoneDigits)) {
    await auditReject("duplicate_booking");
    return json(409, {
      error: "duplicate_booking",
      message: {
        fr: "Une réservation existe déjà pour ce numéro à cette date. Appelez le 418 656-6667 pour la modifier.",
        en: "A reservation already exists for this phone number on that date. Call 418 656-6667 to change it.",
      },
    });
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const id = crypto.randomUUID();
    const code = newCode();
    const created = nowIso();
    try {
      await run(
        env,
        `insert into reservations
          (id, confirmation_code, party_size, reservation_date, reservation_time, guest_name, phone, email, notes, status, source, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'online', ?, ?)`,
        [id, code, partySize, date, time, name, formattedPhone, email || null, notes || null, created, created],
      );
      const rows = await all(env, "select * from reservations where id = ?", [id]);
      await writeAudit(env, { reservationId: id, reference: rows[0]?.confirmation_code || code, action: "create", actor: "online", source: "online", snapshot: rows[0] || null, changedFields: null, createdAt: created });
      await writeRequestAudit(env, req, { endpoint, outcome: "accepted", reason: "created" });
      const reservation = publicReservation(rows[0]);
      try {
        const notification = notifyAdminsOfReservation(env, reservation);
        if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(notification);
      } catch (error) {
        console.error("admin_email_schedule_failed", error?.message || String(error));
      }
      // Web Push to staff devices (async; never blocks or fails the booking).
      schedulePushNotification(env, reservation, ctx);
      return json(201, { reservation });
    } catch (error) {
      if (!String(error?.message || error).includes("UNIQUE")) throw error;
    }
  }
  await auditReject("code_collision");
  return json(500, { error: "code_collision" });
}

function torontoClock(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Toronto",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
}

async function listReservations(env, req, url) {
  const denied = await requireStaff(env, req);
  if (denied) return denied;
  const date = url.searchParams.get("date") || "";
  const status = url.searchParams.get("status") || "";
  const clauses = [];
  const params = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    params.push(date);
    clauses.push("reservation_date = ?");
  }
  if (["pending", "confirmed", "cancelled"].includes(status)) {
    params.push(status);
    clauses.push("status = ?");
  }
  clauses.push("deleted_at is null");
  const where = `where ${clauses.join(" and ")}`;
  const rows = await all(env, `select * from reservations ${where}`, params);
  const today = torontoToday();
  const clock = torontoClock();
  const upcoming = (row) => row.reservation_date > today || (row.reservation_date === today && row.reservation_time >= clock);
  rows.sort((a, b) => {
    const au = upcoming(a) ? 0 : 1;
    const bu = upcoming(b) ? 0 : 1;
    if (au !== bu) return au - bu;
    if (au === 0) {
      return String(a.reservation_date).localeCompare(String(b.reservation_date))
        || String(a.reservation_time).localeCompare(String(b.reservation_time));
    }
    return String(b.reservation_date).localeCompare(String(a.reservation_date))
      || String(b.reservation_time).localeCompare(String(a.reservation_time));
  });
  // Warnings compare against every reservation (status filter must not hide overlaps).
  const compareRows = status && ["pending", "confirmed", "cancelled"].includes(status)
    ? await all(env, "select * from reservations where deleted_at is null")
    : rows;
  return json(200, { reservations: rows.map((row) => staffReservation(row, compareRows)), tables: TABLE_IDS });
}

async function createManualReservation(env, req) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  const body = await readJson(req);
  const partySize = Number(body.partySize);
  const date = cleanText(body.date, 10);
  const time = cleanText(body.time, 5);
  const name = cleanText(body.name, 80);
  const phone = cleanText(body.phone, 30);
  const notes = cleanText(body.notes, 500);
  const status = cleanText(body.status, 20) || "confirmed";
  const tablesInput = normalizeTablesInput(body.tables);
  if (!tablesInput.ok) return invalidTables();
  const auditSource = normalizeStaffSource(body.source);
  if (!auditSource) return json(400, { error: "invalid_source", field: "source", allowedSources: STAFF_CREATE_SOURCES });
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
    return json(400, {
      error: "invalid_party_size",
      message: { fr: "Le nombre de personnes doit être entre 1 et 30.", en: "Party size must be between 1 and 30." },
    });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return json(400, { error: "missing_date", message: { fr: "Veuillez choisir une date.", en: "Please choose a date." } });
  }
  if (!/^\d{2}:\d{2}$/.test(time)) {
    return json(400, { error: "missing_time", message: { fr: "Veuillez choisir une heure.", en: "Please choose a time." } });
  }
  const now = new Date();
  if (isClosedDate(date) || date < torontoToday(now)) {
    return json(400, {
      error: "closed_date",
      message: { fr: "Cette date est fermée. Choisissez un jour d'ouverture.", en: "That date is closed. Choose an open day." },
    });
  }
  if (!isManualSlot(time)) {
    return json(400, {
      error: "invalid_time",
      message: {
        fr: "L'heure doit être un créneau de 15 minutes entre 17 h 00 et 20 h 00.",
        en: "Time must be a 15-minute slot between 5:00 PM and 8:00 PM.",
      },
    });
  }
  if (!name) {
    return json(400, { error: "invalid_name", message: { fr: "Veuillez entrer le nom.", en: "Please enter the name." } });
  }
  if (!["pending", "confirmed"].includes(status)) {
    return json(400, {
      error: "invalid_status",
      message: { fr: "Le statut doit être confirmée ou en attente.", en: "Status must be confirmed or pending." },
    });
  }
  let storedPhone = "";
  if (phone) {
    storedPhone = formatPhone(phone);
    if (!storedPhone) {
      return json(400, {
        error: "invalid_phone",
        message: {
          fr: "Format de téléphone invalide : veuillez entrer 10 chiffres (indicatif régional + 7 chiffres, ex. 418 555-1234).",
          en: "Invalid phone format: please enter 10 digits (area code + 7 digits, e.g. 418 555-1234).",
        },
      });
    }
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = crypto.randomUUID();
    const code = newCode();
    const created = nowIso();
    try {
      await run(
        env,
        `insert into reservations
          (id, confirmation_code, party_size, reservation_date, reservation_time, guest_name, phone, email, notes, status, source, created_at, updated_at, tables)
         values (?, ?, ?, ?, ?, ?, ?, null, ?, ?, 'manual', ?, ?, ?)`,
        [id, code, partySize, date, time, name, storedPhone, notes || null, status, created, created, JSON.stringify(tablesInput.tables)],
      );
      const inserted = await all(env, "select * from reservations where id = ?", [id]);
      await writeAudit(env, {
        reservationId: id,
        reference: inserted[0]?.confirmation_code || code,
        action: auditSource === "scan" ? "scan_import" : "create",
        actor: "staff",
        source: auditSource,
        snapshot: inserted[0] || null,
        changedFields: null,
        createdAt: created,
      });
      return json(201, { reservation: await staffReservationById(env, id) });
    } catch (error) {
      if (!String(error?.message || error).includes("UNIQUE")) throw error;
    }
  }
  return json(500, { error: "code_collision" });
}

// ---------------------------------------------------------------------------
// v12: audit log, soft delete / restore, history.
// ---------------------------------------------------------------------------
const STAFF_CREATE_SOURCES = ["manual", "scan", "dictation"];

// undefined / null / "" => "manual". Returns null for an unsupported value.
function normalizeStaffSource(value) {
  if (value === undefined || value === null || value === "") return "manual";
  if (typeof value !== "string") return null;
  const source = value.trim().toLowerCase();
  return STAFF_CREATE_SOURCES.includes(source) ? source : null;
}

function auditSnapshot(row) {
  if (!row) return null;
  const out = {};
  for (const [key, value] of Object.entries(row)) out[key] = value === undefined ? null : value;
  return out;
}

const AUDIT_DIFF_FIELDS = [
  "party_size", "reservation_date", "reservation_time", "guest_name", "phone", "email", "notes",
  "status", "source", "tables", "arrived_at", "deleted_at", "deleted_by",
];

function auditValue(field, value) {
  if (field === "tables") return parseStoredTables(value);
  return value === undefined ? null : value;
}

// { field: { from, to } } for every reservation field that actually changed (updated_at ignored).
function diffReservation(before, after) {
  const diff = {};
  for (const field of AUDIT_DIFF_FIELDS) {
    const from = auditValue(field, before?.[field]);
    const to = auditValue(field, after?.[field]);
    if (JSON.stringify(from) !== JSON.stringify(to)) diff[field] = { from, to };
  }
  return diff;
}

function patchAuditAction(diff) {
  const keys = Object.keys(diff);
  if (keys.length === 1 && keys[0] === "status") return "status";
  if (keys.length === 1 && keys[0] === "tables") return "tables";
  if (keys.length >= 1 && keys.every((key) => key === "arrived_at")) return "arrived";
  return "update";
}

// Audit writes never break the reservation operation itself; failures are logged.
async function writeAudit(env, { reservationId, reference, action, actor, source, snapshot, changedFields, createdAt }) {
  try {
    await run(
      env,
      `insert into audit_log (id, reservation_id, reference, action, actor, source, snapshot, changed_fields, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        reservationId,
        String(reference ?? ""),
        action,
        actor,
        source,
        JSON.stringify(auditSnapshot(snapshot) ?? {}),
        changedFields == null ? null : JSON.stringify(changedFields),
        createdAt || nowIso(),
      ],
    );
  } catch (error) {
    console.error("audit_log_write_failed", action, error?.message || String(error));
  }
}

async function reservationRowById(env, id) {
  const rows = await all(env, "select * from reservations where id = ?", [id]);
  return rows[0] || null;
}

function isSoftDeleted(row) {
  return Boolean(row && row.deleted_at);
}

function parseJsonOrNull(value) {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function updateReservation(env, req, id) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "invalid_id" });
  const body = await readJson(req);
  const before = await reservationRowById(env, id);
  // Soft-deleted reservations are hidden from staff edits until restored.
  const missing = () => !before || isSoftDeleted(before);

  const finishPatch = async () => {
    const after = await reservationRowById(env, id);
    const diff = diffReservation(before, after);
    await writeAudit(env, {
      reservationId: id,
      reference: after?.confirmation_code || before?.confirmation_code,
      action: patchAuditAction(diff),
      actor: "staff",
      source: "staff",
      snapshot: after,
      changedFields: diff,
    });
    return json(200, { reservation: await staffReservationById(env, id) });
  };

  if (body && typeof body === "object" && "arrived" in body) {
    // Arrived-only update: touches arrived_at and nothing else (no status change,
    // no updated_at change, no customer email).
    const otherKeys = Object.keys(body).filter((key) => key !== "arrived");
    if (otherKeys.length) return json(400, { error: "invalid_arrived_request" });
    let arrived = body.arrived;
    if (arrived === "true" || arrived === 1) arrived = true;
    if (arrived === "false" || arrived === 0) arrived = false;
    if (typeof arrived !== "boolean") return json(400, { error: "invalid_arrived" });
    if (missing()) return json(404, { error: "not_found" });
    await run(env, "update reservations set arrived_at = ? where id = ? and deleted_at is null", [arrived ? nowIso() : null, id]);
    return finishPatch();
  }
  const tablesInput = normalizeTablesInput(body.tables);
  if (!tablesInput.ok) return invalidTables();
  const editing = ["date", "time", "partySize", "name", "phone", "notes"].some((key) => body[key] != null);
  if (!editing && body.status == null && tablesInput.provided) {
    // Tables-only update: does not touch status or any other field.
    if (missing()) return json(404, { error: "not_found" });
    await run(env, "update reservations set tables = ?, updated_at = ? where id = ? and deleted_at is null", [JSON.stringify(tablesInput.tables), nowIso(), id]);
    return finishPatch();
  }
  if (editing) {
    const partySize = Number(body.partySize);
    const date = cleanText(body.date, 10);
    const time = cleanText(body.time, 5);
    const name = cleanText(body.name, 80);
    const phone = cleanText(body.phone, 30);
    const notes = cleanText(body.notes, 500);
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
      return json(400, {
        error: "invalid_party_size",
        message: { fr: "Le nombre de personnes doit être entre 1 et 30.", en: "Party size must be between 1 and 30." },
      });
    }
    const now = new Date();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isClosedDate(date) || date < torontoToday(now)) {
      return json(400, {
        error: "closed_date",
        message: { fr: "Cette date est fermée. Choisissez un jour d'ouverture.", en: "That date is closed. Choose an open day." },
      });
    }
    if (!isManualSlot(time)) {
      return json(400, {
        error: "invalid_time",
        message: {
          fr: "L'heure doit être un créneau de 15 minutes entre 17 h 00 et 20 h 00.",
          en: "Time must be a 15-minute slot between 5:00 PM and 8:00 PM.",
        },
      });
    }
    if (!name) {
      return json(400, { error: "invalid_name", message: { fr: "Veuillez entrer le nom.", en: "Please enter the name." } });
    }
    let storedPhone = "";
    if (phone) {
      storedPhone = formatPhone(phone);
      if (!storedPhone) {
        return json(400, {
          error: "invalid_phone",
          message: {
            fr: "Format de téléphone invalide : veuillez entrer 10 chiffres (indicatif régional + 7 chiffres, ex. 418 555-1234).",
            en: "Invalid phone format: please enter 10 digits (area code + 7 digits, e.g. 418 555-1234).",
          },
        });
      }
    }
    if (missing()) return json(404, { error: "not_found" });
    if (tablesInput.provided) {
      await run(
        env,
        `update reservations
         set reservation_date = ?, reservation_time = ?, party_size = ?, guest_name = ?, phone = ?, notes = ?, tables = ?, updated_at = ?
         where id = ? and deleted_at is null`,
        [date, time, partySize, name, storedPhone, notes || null, JSON.stringify(tablesInput.tables), nowIso(), id],
      );
    } else {
      await run(
        env,
        `update reservations
         set reservation_date = ?, reservation_time = ?, party_size = ?, guest_name = ?, phone = ?, notes = ?, updated_at = ?
         where id = ? and deleted_at is null`,
        [date, time, partySize, name, storedPhone, notes || null, nowIso(), id],
      );
    }
    return finishPatch();
  }
  const status = cleanText(body.status, 20);
  if (!["pending", "confirmed", "cancelled"].includes(status)) return json(400, { error: "invalid_status" });
  if (missing()) return json(404, { error: "not_found" });
  if (tablesInput.provided) {
    await run(env, "update reservations set status = ?, tables = ?, updated_at = ? where id = ? and deleted_at is null", [status, JSON.stringify(tablesInput.tables), nowIso(), id]);
  } else {
    await run(env, "update reservations set status = ?, updated_at = ? where id = ? and deleted_at is null", [status, nowIso(), id]);
  }
  return finishPatch();
}

// Soft delete only. There is no hard-delete endpoint for staff.
async function deleteReservation(env, req, id) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "invalid_id" });
  const before = await reservationRowById(env, id);
  if (!before || isSoftDeleted(before)) return json(404, { error: "not_found" });
  const deletedAt = nowIso();
  await run(
    env,
    "update reservations set deleted_at = ?, deleted_by = 'staff', updated_at = ? where id = ? and deleted_at is null",
    [deletedAt, deletedAt, id],
  );
  await writeAudit(env, {
    reservationId: id,
    reference: before.confirmation_code,
    action: "delete",
    actor: "staff",
    source: "staff",
    snapshot: before,
    changedFields: { deleted_at: { from: null, to: deletedAt } },
    createdAt: deletedAt,
  });
  return json(200, { deleted: true, soft_deleted: true, id, deleted_at: deletedAt });
}

async function restoreReservation(env, req, id) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "invalid_id" });
  const before = await reservationRowById(env, id);
  if (!before) return json(404, { error: "not_found" });
  if (!isSoftDeleted(before)) return json(409, { error: "not_deleted" });
  const restoredAt = nowIso();
  await run(
    env,
    "update reservations set deleted_at = null, deleted_by = null, updated_at = ? where id = ? and deleted_at is not null",
    [restoredAt, id],
  );
  const after = await reservationRowById(env, id);
  await writeAudit(env, {
    reservationId: id,
    reference: before.confirmation_code,
    action: "restore",
    actor: "staff",
    source: "staff",
    snapshot: after,
    changedFields: { deleted_at: { from: before.deleted_at, to: null } },
    createdAt: restoredAt,
  });
  return json(200, { ok: true, restored: true, reservation: await staffReservationById(env, id) });
}

function foldAccents(value) {
  return String(value ?? "").normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}

function historyReservation(row) {
  return {
    ...staffReservation(row, null),
    confirmation_code: row.confirmation_code,
    reference: row.confirmation_code,
    deleted_at: row.deleted_at || null,
    deleted_by: row.deleted_by || null,
  };
}

async function reservationHistory(env, req, url) {
  const denied = await requireStaff(env, req);
  if (denied) return denied;
  const from = (url.searchParams.get("from") || "").trim();
  const to = (url.searchParams.get("to") || "").trim();
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) return json(400, { error: "invalid_from" });
  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) return json(400, { error: "invalid_to" });
  const includeRaw = (url.searchParams.get("include_deleted") ?? "").trim().toLowerCase();
  const includeDeleted = !(includeRaw === "0" || includeRaw === "false");
  let limit = 200;
  const limitRaw = (url.searchParams.get("limit") || "").trim();
  if (limitRaw) {
    const parsed = Number(limitRaw);
    if (!Number.isInteger(parsed) || parsed < 1) return json(400, { error: "invalid_limit" });
    limit = Math.min(parsed, 500);
  }
  const clauses = [];
  const params = [];
  if (from) { clauses.push("reservation_date >= ?"); params.push(from); }
  if (to) { clauses.push("reservation_date <= ?"); params.push(to); }
  if (!includeDeleted) clauses.push("deleted_at is null");
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  let rows = await all(
    env,
    `select * from reservations ${where} order by reservation_date desc, reservation_time desc, created_at desc`,
    params,
  );
  const q = cleanText(url.searchParams.get("q"), 80);
  if (q) {
    const foldedQ = foldAccents(q);
    const codeQ = q.toUpperCase().replace(/\s+/g, "");
    const digitQ = digits(q);
    rows = rows.filter((row) => {
      if (foldAccents(row.guest_name).includes(foldedQ)) return true;
      if (codeQ && String(row.confirmation_code || "").toUpperCase().includes(codeQ)) return true;
      if (digitQ && digits(row.phone).includes(digitQ)) return true;
      return false;
    });
  }
  const reservations = rows.slice(0, limit).map(historyReservation);
  return json(200, { ok: true, count: reservations.length, reservations });
}

// PR #11 admin.js renders audit snapshots with the staff reservation keys
// (date, time, partySize, status, tables). Keep the raw stored columns and add
// those camelCase aliases so the audit detail line is not blank.
function auditSnapshotForClient(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return snapshot;
  return {
    ...snapshot,
    id: snapshot.id ?? null,
    confirmationCode: snapshot.confirmation_code ?? snapshot.confirmationCode ?? null,
    reference: snapshot.confirmation_code ?? snapshot.reference ?? null,
    partySize: snapshot.party_size ?? snapshot.partySize ?? null,
    date: snapshot.reservation_date != null ? dateOnly(snapshot.reservation_date) : (snapshot.date ?? null),
    time: snapshot.reservation_time ?? snapshot.time ?? null,
    name: snapshot.guest_name ?? snapshot.name ?? null,
    tables: parseStoredTables(snapshot.tables),
    arrived: Boolean(snapshot.arrived_at),
    arrived_at: snapshot.arrived_at || null,
    deleted_at: snapshot.deleted_at || null,
    deleted_by: snapshot.deleted_by || null,
    createdAt: snapshot.created_at != null ? isoFromStored(snapshot.created_at) : (snapshot.createdAt ?? null),
  };
}

async function reservationAudit(env, req, id) {
  const denied = await requireStaff(env, req);
  if (denied) return denied;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "invalid_id" });
  const rows = await all(
    env,
    "select * from audit_log where reservation_id = ? order by created_at desc, rowid desc",
    [id],
  );
  if (!rows.length && !(await reservationRowById(env, id))) return json(404, { error: "not_found" });
  const entries = rows.map((row) => ({
    id: row.id,
    reservation_id: row.reservation_id,
    reference: row.reference,
    action: row.action,
    actor: row.actor,
    source: row.source,
    snapshot: auditSnapshotForClient(parseJsonOrNull(row.snapshot)),
    changed_fields: parseJsonOrNull(row.changed_fields),
    created_at: isoFromStored(row.created_at),
  }));
  return json(200, { ok: true, reservation_id: id, entries });
}

async function login(env, req) {
  const badOrigin = rejectBadOrigin(req, { requireHeader: true });
  if (badOrigin) return badOrigin;
  if (!(await rateLimit(env, `login:${clientIp(req)}`, 10, 10 * 60 * 1000))) {
    return json(429, { error: "rate_limited" });
  }
  const key = staffKey(env);
  if (!key) return staffUnset();
  const body = await readJson(req);
  const offered = String(body.key ?? "");
  if (!offered || !(await safeEqual(offered, key))) return json(401, { error: "invalid_staff_key" });
  const token = bytesToHex(randomBytes(32));
  await run(env, "delete from staff_sessions where expires_at <= ?", [Date.now()]);
  await run(env, "insert into staff_sessions (token_hash, expires_at) values (?, ?)", [await sha256Hex(token), Date.now() + SESSION_HOURS * 3600 * 1000]);
  return json(200, { ok: true }, { "set-cookie": cookieHeader(token, SESSION_HOURS * 3600) });
}

async function logout(env, req) {
  const badOrigin = rejectBadOrigin(req, { requireHeader: true });
  if (badOrigin) return badOrigin;
  const token = cookies(req)[STAFF_COOKIE];
  if (token) await run(env, "delete from staff_sessions where token_hash = ?", [await sha256Hex(token)]);
  return json(200, { ok: true }, { "set-cookie": cookieHeader("", 0) });
}

async function serveAdmin(req) {
  const url = new URL(req.url);
  const originUrl = new URL("/admin/index.html", url.origin);
  const upstream = await fetch(originUrl.toString(), { headers: { accept: "text/html" } });
  const body = req.method === "HEAD" ? null : await upstream.arrayBuffer();
  return new Response(body, {
    status: upstream.ok ? 200 : upstream.status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

// ---- Photo scan: extract reservation rows from a photo of the reservation book ----
// Extraction only: the photo and extracted data are never stored, and no reservation
// is ever created here (staff review and import rows one by one from the admin UI).
const SCAN_MODEL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const SCAN_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const SCAN_MAX_BODY_BYTES = Math.ceil(SCAN_MAX_IMAGE_BYTES / 3) * 4 + 4096;
const SCAN_RATE_LIMIT = 10;
const SCAN_RATE_WINDOW_MS = 60 * 1000;
const SCAN_MAX_ROWS = 60;

function scanPrompt() {
  // Build this inside the request handler. Cloudflare Workers freeze Date at
  // module scope, so new Date() there is 1970-01-01 and would tell the model
  // to use year 1970 whenever the sheet omits the year.
  const today = torontoToday();
  const year = today.slice(0, 4);
  return `You read photos of a handwritten or printed restaurant reservation book (Restaurant Bali-Lotus, Quebec; notes may be in French or English).
Extract every reservation line visible in the image.
Return ONLY a JSON object, no markdown, no explanation, with this exact shape:
{"pageYear":null,"pageMonth":null,"pageWeekday":null,"pageHeader":null,"rows":[{"name":"","date":"YYYY-MM-DD","dateText":"","yearExplicit":false,"time":"HH:MM","party":2,"phone":"","tables":[],"notes":"","confidence":0.9}]}
Rules:
- date: ISO date YYYY-MM-DD. Today in America/Toronto is ${today}. Do not invent a year. If a year is printed anywhere on the page, including a mini calendar such as "Janvier 2027" or a page header, return that as pageYear. French dates are day then month: "2 janvier" and "02/01" mean 2 January, never 1 February. Set yearExplicit true only when the year is written on that entry. If the year is not written on the entry, still return the day and month and set yearExplicit false. Never use 1970 unless that year is actually written. If the date cannot be read, use "". Also return pageMonth, pageWeekday, and pageHeader from the page.
- time: ALWAYS 24-hour HH:MM (e.g. "19 h 30" -> "19:30", "7pm" -> "19:00"). If unreadable, use "".
- Book times are often written Quebec-style with the letter "h" between the hour and minutes: "5h00", "6h30", "5h", "17h00", "8h00", "7h30", "5 h 30", etc. Convert every such time to 24-hour HH:MM.
- Dinner PM is assumed for bare hours 1-11 with no AM/PM marker: "5h00" -> "17:00", "6h30" -> "18:30", "5h" -> "17:00", "7h15" -> "19:15", "7h30" -> "19:30", "8h00" -> "20:00". Hours already written on the 24-hour clock stay as they are: "17h00" -> "17:00", "19h30" -> "19:30".
- NEVER return the h-form (such as "5h00", "6h30" or "17h00") in the JSON output. The "time" field must always be HH:MM with a colon, or "".
- party: integer number of guests (1-30). If not written, use 2.
- name: the guest name as written.
- phone: the phone number as written, or "".
- tables: array of table labels as written (e.g. ["12"] or ["4","5"]), lowercase, or [].
- In the reservation book photo, a "#" followed by a number is the table number, not the party size and not part of a phone number. Examples: "#12" is table "12", "#4" is table "4", "#27" is table "27". Put these in tables without the "#" character.
- Multiple "#" entries on one row (for example "#4 #5", "#12, #14", or "#12/#14") mean multiple tables, such as ["4","5"] or ["12","14"].
- Only output valid table IDs from this canonical list of 26 tables: 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 24, 25, 22, 27, 28, 29, 30. Omit any other table label, including any label with a letter suffix.
- Do not confuse a "#N" table number with the party size or with digits from a phone number.
- notes: any other written remark (allergies, occasion, etc.), or "".
- confidence: number from 0 to 1 for how sure you are the row was read correctly.
Book format (Restaurant Bali-Lotus reservation book):
- The header line of the page is the date for every reservation row on that page. It is not itself a reservation. Example: "Samedi 26 déc 2026" means every row on that page has date "2026-12-26".
- Each reservation row is written as: Name  Xp  time  [#table]  [free note]
- Xp is the party size: "6p" means party 6, "2p" means party 2. Do not confuse Xp with a table number.
- Times are dinner times and are PM. Convert 12-hour dinner times to 24-hour: "5:30" -> "17:30", "6:00" -> "18:00", "7:30" -> "19:30", "8:00pm" -> "20:00", "5:00pm" -> "17:00". The same applies to Quebec-style h-form times: "5h30" -> "17:30", "6h00" -> "18:00".
- "#N" is the table number: "#4" -> ["4"], "#12" -> ["12"], "#1" -> ["1"], "#27" -> ["27"].
- Free text written after the time and optional table goes in notes, keeping the original wording. Example: "quitte à 8pm" -> notes "quitte à 8pm". A time inside a note is not the reservation time.
- Names may be a first name only (Jean-Claude, Sandrine, Dave) or a first name plus an initial (Denis G., Karine B.). Keep the name exactly as written. Never invent a surname.
Examples, for a page headed "Samedi 26 déc 2026":
- "Jean-Claude 6p 8:00pm" -> name "Jean-Claude", date "2026-12-26", time "20:00", party 6, tables [], notes ""
- "Karl Nadeau 2p 6:00 #4" -> name "Karl Nadeau", date "2026-12-26", time "18:00", party 2, tables ["4"], notes ""
- "Dave 4p 5:30 quitte à 8pm" -> name "Dave", date "2026-12-26", time "17:30", party 4, tables [], notes "quitte à 8pm"
- "Melanie Pelchat 6p 5:00pm" -> name "Melanie Pelchat", date "2026-12-26", time "17:00", party 6, tables [], notes ""
- "Sandrine 3p 5h00 #27" -> name "Sandrine", date "2026-12-26", time "17:00", party 3, tables ["27"], notes ""
- "Lya Sim 4p 6h30" -> name "Lya Sim", date "2026-12-26", time "18:30", party 4, tables [], notes ""
- "Denis G. 2p 17h00" -> name "Denis G.", date "2026-12-26", time "17:00", party 2, tables [], notes ""
- Ignore crossed-out lines, the header line itself as a reservation, and blank lines.
- If no reservations are visible, return {"rows":[]}.`;
}

function scanUnavailable() {
  return json(503, { error: "scan_unavailable" });
}

function parseScanImage(image) {
  if (typeof image !== "string" || !image) return { error: json(400, { error: "missing_image" }) };
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/\s]+={0,2})$/i.exec(image.trim());
  if (!match) return { error: json(400, { error: "invalid_image" }) };
  const b64 = match[2].replace(/\s+/g, "");
  if (!b64 || b64.length % 4 !== 0) return { error: json(400, { error: "invalid_image" }) };
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  const decodedBytes = (b64.length / 4) * 3 - padding;
  if (decodedBytes > SCAN_MAX_IMAGE_BYTES) return { error: json(413, { error: "image_too_large" }) };
  let bytes;
  try {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    return { error: json(400, { error: "invalid_image" }) };
  }
  if (bytes.length < 12) return { error: json(400, { error: "invalid_image" }) };
  const kind = match[1].toLowerCase();
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  const ok = (kind === "jpeg" || kind === "jpg") ? isJpeg : kind === "png" ? isPng : isWebp;
  if (!ok) return { error: json(400, { error: "invalid_image" }) };
  const mime = kind === "png" ? "image/png" : kind === "webp" ? "image/webp" : "image/jpeg";
  return { dataUrl: `data:${mime};base64,${b64}`, bytes: bytes.length };
}

function extractScanText(result) {
  if (result == null) return "";
  if (typeof result === "string") return result;
  if (typeof result.response === "string") return result.response;
  if (result.response && typeof result.response === "object") return JSON.stringify(result.response);
  const content = result.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => (typeof part === "string" ? part : part?.text || "")).join("");
  if (Array.isArray(result.rows)) return JSON.stringify(result);
  return "";
}

function parseScanJson(text) {
  let cleaned = String(text || "").trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* fallthrough */ }
    }
    const aStart = cleaned.indexOf("[");
    const aEnd = cleaned.lastIndexOf("]");
    if (aStart !== -1 && aEnd > aStart) {
      try { return JSON.parse(cleaned.slice(aStart, aEnd + 1)); } catch { /* fallthrough */ }
    }
    return null;
  }
}

// Server-side defense in depth, mirroring admin.js scanNormalizeTime() from PR #12 (cfe1fa8):
// even if the vision model echoes the written form ("5h00", "6h30", "5h", "17h00", "5.30", "530"),
// the row leaves the Worker as 24-hour HH:MM. Book times are dinner times, so bare hours 1-11
// mean PM (5h00 -> 17:00). Invalid or unreadable values become "".
function normalizeScanTime(value) {
  if (value == null) return "";
  let s = String(value).trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return "";
  let meridiem = "";
  let m = /(a\.?m\.?|p\.?m\.?)$/.exec(s);
  if (m) { meridiem = m[1].charAt(0); s = s.slice(0, -m[1].length); }
  let hour, minute;
  m = /^(\d{1,2})(?:h|:|\.)(\d{1,2})?(?::\d{2})?$/.exec(s);
  if (m) { hour = parseInt(m[1], 10); minute = m[2] ? parseInt(m[2], 10) : 0; }
  else if (/^\d{1,2}$/.test(s)) { hour = parseInt(s, 10); minute = 0; }
  else if (/^\d{3,4}$/.test(s)) {
    hour = parseInt(s.slice(0, -2), 10); minute = parseInt(s.slice(-2), 10);
  } else return "";
  if (minute > 59) return "";
  if (meridiem === "a") { if (hour === 12) hour = 0; }
  else if (meridiem === "p") { if (hour >= 1 && hour <= 11) hour += 12; }
  else if (hour >= 1 && hour <= 11) hour += 12; // dinner: 5h00 = 17:00
  if (hour > 23) return "";
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

const SCAN_MONTHS = {
  janvier: 1, jan: 1,
  fevrier: 2, fev: 2,
  mars: 3,
  avril: 4, avr: 4,
  mai: 5,
  juin: 6,
  juillet: 7, juil: 7,
  aout: 8,
  septembre: 9, sept: 9,
  octobre: 10, oct: 10,
  novembre: 11, nov: 11,
  decembre: 12, dec: 12,
};

function isScanCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// Newly scanned rows only: year 1970 keeps month/day and moves to the earliest
// America/Toronto year that is today or later. Impossible dates stay unchanged.
function rewriteScanYear1970(value, today = torontoToday()) {
  const date = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 4) !== "1970") return date;
  if (!isScanCalendarDate(date)) return date;
  const month = date.slice(5, 7);
  const day = date.slice(8, 10);
  const todayYear = Number(String(today).slice(0, 4));
  for (let year = todayYear; year <= todayYear + 1; year++) {
    const candidate = `${year}-${month}-${day}`;
    if (isScanCalendarDate(candidate) && candidate >= today) return candidate;
  }
  return date;
}

const SCAN_YEAR_MONTHS = {
  janvier: 1, january: 1, jan: 1,
  fevrier: 2, february: 2, fev: 2, feb: 2,
  mars: 3, march: 3, mar: 3,
  avril: 4, april: 4, avr: 4, apr: 4,
  mai: 5, may: 5,
  juin: 6, june: 6, jun: 6,
  juillet: 7, july: 7, juil: 7, jul: 7,
  aout: 8, august: 8, aug: 8,
  septembre: 9, september: 9, sept: 9, sep: 9,
  octobre: 10, october: 10, oct: 10,
  novembre: 11, november: 11, nov: 11,
  decembre: 12, december: 12, dec: 12,
};

const SCAN_WEEKDAYS = {
  dimanche: 0, sunday: 0, dim: 0, sun: 0,
  lundi: 1, monday: 1, lun: 1, mon: 1,
  mardi: 2, tuesday: 2, mar: 2, tue: 2,
  mercredi: 3, wednesday: 3, mer: 3, wed: 3,
  jeudi: 4, thursday: 4, jeu: 4, thu: 4,
  vendredi: 5, friday: 5, ven: 5, fri: 5,
  samedi: 6, saturday: 6, sam: 6, sat: 6,
};

function foldScanText(value) {
  return String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function isoDate(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function weekdayIndex(dateStr) {
  const year = Number(dateStr.slice(0, 4));
  const month = Number(dateStr.slice(5, 7));
  const day = Number(dateStr.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day, 17)).getUTCDay();
}

function dayDistance(a, b) {
  const ms = Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)) - 1, Number(a.slice(8, 10)))
    - Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)) - 1, Number(b.slice(8, 10)));
  return Math.abs(ms) / 86400000;
}

function parseScanWeekday(value) {
  const text = foldScanText(value);
  if (!text) return null;
  const names = Object.keys(SCAN_WEEKDAYS).sort((a, b) => b.length - a.length);
  for (const name of names) {
    if (new RegExp(`\\b${name}\\b`).test(text)) return SCAN_WEEKDAYS[name];
  }
  return null;
}

function parseScanPageYear(value) {
  if (typeof value === "number" && Number.isInteger(value) && value >= 2000 && value <= 2100) return value;
  const match = foldScanText(value).match(/\b(20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function parseScanPageMonth(value) {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12) return value;
  const text = foldScanText(value);
  const names = Object.keys(SCAN_YEAR_MONTHS).sort((a, b) => b.length - a.length);
  for (const name of names) {
    if (new RegExp(`\\b${name}\\b`).test(text)) return SCAN_YEAR_MONTHS[name];
  }
  return null;
}

// French books write day before month: 2 janvier and 02/01 are 2 January.
function parseFrenchDayMonth(value) {
  const text = foldScanText(value).trim();
  if (!text || /^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const named = /(?:^|\b)(\d{1,2})\s+([a-z]+)\.?(?:\s+(20\d{2}))?\b/.exec(text);
  if (named && SCAN_YEAR_MONTHS[named[2]]) {
    return { day: Number(named[1]), month: SCAN_YEAR_MONTHS[named[2]], year: named[3] ? Number(named[3]) : null };
  }
  const numeric = /(?:^|\b)(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](20\d{2}))?\b/.exec(text);
  if (!numeric) return null;
  const day = Number(numeric[1]);
  const month = Number(numeric[2]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return { day, month, year: numeric[3] ? Number(numeric[3]) : null };
}

function rollForwardIfPast(month, day, year, today) {
  const todayYear = Number(String(today).slice(0, 4));
  let nextYear = year;
  while (nextYear <= todayYear + 1) {
    const candidate = isoDate(nextYear, month, day);
    if (isScanCalendarDate(candidate) && candidate >= today) return candidate;
    nextYear += 1;
  }
  return "";
}

function nearestWeekdayDate(month, day, weekday, today) {
  const todayYear = Number(today.slice(0, 4));
  let best = "";
  let bestDistance = Infinity;
  for (let year = todayYear - 1; year <= todayYear + 2; year += 1) {
    const candidate = isoDate(year, month, day);
    if (!isScanCalendarDate(candidate) || weekdayIndex(candidate) !== weekday) continue;
    const distance = dayDistance(candidate, today);
    if (distance < bestDistance || (distance === bestDistance && candidate >= today && best < today)) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Year inference for newly scanned reservations.
 * Order: explicit year on the entry > page year > weekday match > past-date roll-forward.
 * An explicit year on the entry is never replaced. 1970 is treated as missing, not explicit.
 */
function inferScannedDate(input, today = torontoToday()) {
  const row = input && typeof input === "object" ? input : { date: input };
  const rawDate = String(row.date ?? "").trim();
  const dateText = String(row.dateText ?? row.writtenDate ?? "").trim();
  const french = parseFrenchDayMonth(dateText) || parseFrenchDayMonth(rawDate);
  let month = french?.month ?? null;
  let day = french?.day ?? null;
  let isoYear = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    isoYear = Number(rawDate.slice(0, 4));
    if (!isScanCalendarDate(rawDate) && !french) {
      return { date: rawDate, yearAdjusted: false, yearExplicit: false, invalid: true };
    }
    if (month == null || day == null) {
      month = Number(rawDate.slice(5, 7));
      day = Number(rawDate.slice(8, 10));
    }
  }
  if (!month || !day) {
    const adjusted = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? { date: rewriteScanYear1970(rawDate, today), yearAdjusted: rewriteScanYear1970(rawDate, today) !== rawDate } : { date: rawDate || "", yearAdjusted: false };
    return { date: adjusted.date || null, yearAdjusted: !!adjusted.yearAdjusted, yearExplicit: false };
  }

  const writtenYear = french?.year ?? null;
  // Only a year written on the entry is explicit. A model-filled current year is not.
  const yearExplicit = writtenYear != null && writtenYear !== 1970
    || (row.yearExplicit === true && isoYear && isoYear !== 1970);

  if (isoYear === 1970 || writtenYear === 1970) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate) && !isScanCalendarDate(rawDate)) {
      return { date: rawDate, yearAdjusted: false, yearExplicit: false, invalid: true };
    }
    const rewritten = rollForwardIfPast(month, day, Number(today.slice(0, 4)), today);
    if (!rewritten) return { date: rawDate, yearAdjusted: false, yearExplicit: false, invalid: true };
    return { date: rewritten, yearAdjusted: rewritten !== rawDate, yearExplicit: false };
  }

  if (yearExplicit) {
    const year = writtenYear || isoYear;
    const date = isoDate(year, month, day);
    return { date: isScanCalendarDate(date) ? date : rawDate, yearAdjusted: false, yearExplicit: true };
  }

  const pageYear = parseScanPageYear(row.pageYear) || parseScanPageYear(row.pageHeader) || parseScanPageYear(row.header);
  const weekday = parseScanWeekday(row.pageWeekday) ?? parseScanWeekday(row.pageHeader) ?? parseScanWeekday(row.header) ?? parseScanWeekday(dateText);
  let year = null;
  if (pageYear) year = pageYear;
  else if (weekday != null) {
    const matched = nearestWeekdayDate(month, day, weekday, today);
    if (matched) year = Number(matched.slice(0, 4));
  }
  if (!year) year = isoYear && isoYear !== 1970 ? isoYear : Number(today.slice(0, 4));

  let date = isoDate(year, month, day);
  if (!isScanCalendarDate(date)) {
    return { date: rawDate || null, yearAdjusted: false, yearExplicit: false };
  }
  if (date < today) {
    const rolled = rollForwardIfPast(month, day, year + 1, today);
    if (rolled) date = rolled;
  }
  return {
    date,
    yearAdjusted: !isoYear || date !== rawDate,
    yearExplicit: false,
  };
}

function readScanPageContext(parsed) {
  const source = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  const header = source.pageHeader || source.header || source.pageDateText || "";
  return {
    pageYear: parseScanPageYear(source.pageYear) || parseScanPageYear(header),
    pageMonth: parseScanPageMonth(source.pageMonth) || parseScanPageMonth(header),
    pageWeekday: source.pageWeekday || (parseScanWeekday(header) != null ? header : ""),
    pageHeader: header,
  };
}

// Page header such as "Samedi 26 déc 2026" -> "2026-12-26". ISO dates pass through.
function normalizeScanDate(value) {
  const date = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const text = date.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const match = /(?:^|\b)(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})\b/.exec(text);
  if (!match) return "";
  const month = SCAN_MONTHS[match[2]];
  const day = Number(match[1]);
  if (!month || day < 1 || day > 31) return "";
  return `${match[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const SCAN_TABLE_SET = new Set(TABLE_IDS);

// "#12" -> "12", "#04" -> "4". One model value may hold several tables ("#4 #5", "#12/#14").
// Lettered labels ("#4A") are parsed but dropped unless they are in the 26-table list.
function normalizeScanTableValue(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return [];
  const parts = text.split(/[,\/;|+&]+|\s+/).map((part) => part.trim()).filter(Boolean);
  const ids = [];
  for (const part of parts) {
    const cleaned = part.replace(/^#+/, "").replace(/^tables?\s*/i, "").trim();
    const match = /^(\d{1,2})\s*([ab])?$/.exec(cleaned);
    if (!match) continue;
    const id = String(Number(match[1])) + (match[2] || "");
    if (SCAN_TABLE_SET.has(id)) ids.push(id);
  }
  return ids;
}

function extractHashTablesFromNotes(notes) {
  const ids = [];
  const re = /#\s*(\d{1,2})\s*([ab])?\b/gi;
  let match;
  const text = String(notes ?? "");
  while ((match = re.exec(text))) {
    const id = String(Number(match[1])) + (match[2] ? match[2].toLowerCase() : "");
    if (SCAN_TABLE_SET.has(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function normalizeScanTables(rawTables, notes) {
  const source = Array.isArray(rawTables)
    ? rawTables
    : rawTables != null && rawTables !== ""
      ? [rawTables]
      : [];
  const tables = [];
  for (const item of source) {
    for (const id of normalizeScanTableValue(item)) {
      if (!tables.includes(id)) tables.push(id);
    }
  }
  // If the model left tables empty, or wrote a #table only in notes, recover explicit #N / #Na / #Nb.
  for (const id of extractHashTablesFromNotes(notes)) {
    if (!tables.includes(id)) tables.push(id);
  }
  return tables.slice(0, 10);
}

function normalizeScanRow(raw, page = {}) {
  if (!raw || typeof raw !== "object") return null;
  const date = String(raw.date ?? "").trim();
  const partyRaw = raw.party ?? raw.party_size ?? raw.partySize ?? raw.guests;
  const party = Math.min(30, Math.max(1, parseInt(partyRaw, 10) || 2));
  const notes = cleanText(raw.notes, 500);
  const tables = normalizeScanTables(raw.tables, notes);
  let confidence = typeof raw.confidence === "number" ? raw.confidence : Number(raw.confidence);
  if (!Number.isFinite(confidence)) confidence = 0.5;
  if (confidence > 1 && confidence <= 100) confidence = confidence / 100;
  confidence = Math.min(1, Math.max(0, confidence));
  const inferred = inferScannedDate({ ...raw, ...page }, torontoToday());
  const parsedDate = inferred.date || normalizeScanDate(date);
  const rewrittenDate = rewriteScanYear1970(parsedDate);
  const row = {
    name: cleanText(raw.name, 80),
    date: rewrittenDate,
    yearAdjusted: !!(inferred.yearAdjusted || (parsedDate && rewrittenDate && parsedDate !== rewrittenDate)),
    time: normalizeScanTime(raw.time),
    party,
    phone: cleanText(raw.phone, 30),
    tables,
    notes,
    confidence,
  };
  if (!row.name && !row.date && !row.time && !row.phone && !row.notes) return null;
  return row;
}

async function scanReservations(env, req) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  let body;
  try {
    body = await readJson(req, SCAN_MAX_BODY_BYTES);
  } catch (error) {
    if (error?.status === 413) return json(413, { error: "image_too_large" });
    return json(400, { error: "invalid_json" });
  }
  const parsed = parseScanImage(body && typeof body === "object" ? body.image : undefined);
  if (parsed.error) return parsed.error;
  if (!(await rateLimit(env, `scan:${clientIp(req)}`, SCAN_RATE_LIMIT, SCAN_RATE_WINDOW_MS))) {
    return json(429, { error: "rate_limited" });
  }
  if (!env?.AI || typeof env.AI.run !== "function") {
    console.error("scan_ai_binding_missing");
    return scanUnavailable();
  }
  let result;
  try {
    result = await env.AI.run(SCAN_MODEL, {
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: scanPrompt() },
            { type: "image_url", image_url: { url: parsed.dataUrl } },
          ],
        },
      ],
      max_tokens: 4096,
      temperature: 0,
    });
  } catch (error) {
    // Log only the error message, never the image or extracted content.
    console.error("scan_ai_failed", error?.message || String(error));
    return scanUnavailable();
  }
  const data = parseScanJson(extractScanText(result));
  const rawRows = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.reservations) ? data.reservations : null;
  if (!rawRows) {
    console.error("scan_ai_unparseable");
    return json(502, { error: "scan_unavailable" });
  }
  const page = readScanPageContext(data);
  const rows = rawRows.map((row) => normalizeScanRow(row, page)).filter(Boolean).slice(0, SCAN_MAX_ROWS);
  return json(200, { rows });
}

// ---------------------------------------------------------------------------
// v14: admin blocked dates / Fermetures (PR #13, 7e1f1b6). Requires migration 009.
// Online bookings are refused on a blocked date; staff manual reservations are not.
// The internal "reason" is staff-only and is never returned on public endpoints.
// ---------------------------------------------------------------------------
const BLOCKED_DATE_TEXT_MAX = 200;

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Returns the blocked_dates row, or null. A missing table (migration 009 not yet
// applied) behaves as "no blocked dates" so the rest of the API keeps working.
function parseBlockedTimes(value) {
  if (value == null || value === "") return null;
  let parsed = value;
  if (typeof value === "string") {
    try { parsed = JSON.parse(value); } catch { return null; }
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const times = [...new Set(parsed.map((item) => String(item).trim()).filter((item) => /^\d{2}:\d{2}$/.test(item)))].sort();
  return times.length ? times : null;
}

function blockedSlotTimes(row) {
  return row ? parseBlockedTimes(row.times) : null;
}

function isWholeDayBlocked(row) {
  return !!row && !blockedSlotTimes(row);
}

function allOnlineSlotsBlocked(date, row) {
  const times = blockedSlotTimes(row);
  if (!row) return false;
  if (!times) return true;
  const slots = slotsForDate(date).slots || [];
  return slots.length > 0 && slots.every((slot) => times.includes(slot));
}

function normalizeBlockedTimes(date, times) {
  if (times == null) return { ok: true, times: null };
  if (!Array.isArray(times)) return { ok: false };
  if (times.length === 0) return { ok: true, times: null };
  const allowed = slotsForDate(date).slots || [];
  const unique = [...new Set(times.map((item) => String(item).trim()))];
  if (!unique.length || unique.some((time) => !allowed.includes(time))) return { ok: false };
  unique.sort();
  return { ok: true, times: unique };
}

function blockedSlotRejection() {
  return json(409, {
    error: "blocked_slot",
    field: "time",
    message: {
      fr: "Cette heure n'est plus disponible. Veuillez en choisir une autre ou appeler le 418 656-6667.",
      en: "That time is no longer available. Please choose another time or call 418 656-6667.",
    },
  });
}

async function blockedDateRow(env, date) {
  if (!isCalendarDate(date)) return null;
  try {
    const rows = await all(env, "select date, reason, guest_message, created_at, times from blocked_dates where date = ?", [date]);
    return rows[0] || null;
  } catch (error) {
    const message = String(error?.message || error);
    if (/no such table/i.test(message)) return null;
    if (/no such column/i.test(message)) {
      const rows = await all(env, "select date, reason, guest_message, created_at from blocked_dates where date = ?", [date]);
      return rows[0] || null;
    }
    throw error;
  }
}

function adminBlockedDate(row) {
  return {
    date: row.date,
    reason: row.reason ?? "",
    guestMessage: row.guest_message ?? "",
    createdAt: isoFromStored(row.created_at),
    times: blockedSlotTimes(row),
  };
}

function blockedDateGuestMessage(row) {
  return String(row?.guest_message ?? "");
}

function blockedDateRejection(row) {
  const guestMessage = blockedDateGuestMessage(row);
  return json(409, {
    error: "blocked_date",
    field: "date",
    guestMessage,
    message: guestMessage
      ? { fr: guestMessage, en: guestMessage }
      : {
          fr: "Fermé exceptionnellement ce jour-là. Veuillez choisir une autre date ou appeler au 418 656-6667.",
          en: "Exceptionally closed that day. Please choose another date or call 418 656-6667.",
        },
  });
}

async function listPublicBlockedDates(env) {
  let rows = [];
  try {
    rows = await all(env, "select date, guest_message, times from blocked_dates order by date asc");
  } catch (error) {
    const message = String(error?.message || error);
    if (/no such column/i.test(message)) {
      rows = await all(env, "select date, guest_message from blocked_dates order by date asc");
    } else if (!/no such table/i.test(message)) {
      throw error;
    }
  }
  return json(200, { blockedDates: rows.filter((row) => isWholeDayBlocked(row)).map((row) => ({ date: row.date, guestMessage: row.guest_message ?? "" })) });
}

async function listAdminBlockedDates(env, req) {
  const denied = await requireStaff(env, req);
  if (denied) return denied;
  let rows;
  try {
    rows = await all(env, "select date, reason, guest_message, created_at, times from blocked_dates order by date asc");
  } catch (error) {
    if (!/no such column/i.test(String(error?.message || error))) throw error;
    rows = await all(env, "select date, reason, guest_message, created_at from blocked_dates order by date asc");
  }
  return json(200, { blockedDates: rows.map(adminBlockedDate) });
}

function blockedDateText(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  return cleanText(value, BLOCKED_DATE_TEXT_MAX);
}

async function saveAdminBlockedDate(env, req) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    // Router returns handler promises without await, so map body errors here.
    const status = error?.status || 400;
    return json(status, { error: status === 413 ? "too_large" : "invalid_json" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, { error: "invalid_json" });
  const date = typeof body.date === "string" ? body.date.trim() : "";
  if (!isCalendarDate(date)) {
    return json(400, { error: "invalid_date", field: "date", message: { fr: "Date invalide (AAAA-MM-JJ).", en: "Invalid date (YYYY-MM-DD)." } });
  }
  const reason = blockedDateText(body.reason);
  const guestMessage = blockedDateText(body.guestMessage !== undefined ? body.guestMessage : body.guest_message);
  if (reason === null) return json(400, { error: "invalid_reason", field: "reason" });
  if (guestMessage === null) return json(400, { error: "invalid_guest_message", field: "guestMessage" });
  const normalized = normalizeBlockedTimes(date, body.times === undefined ? null : body.times);
  if (!normalized.ok) return json(400, { error: "invalid_times", field: "times" });
  const storedTimes = normalized.times == null ? null : JSON.stringify(normalized.times);
  const before = await blockedDateRow(env, date);
  const createdAt = nowIso();
  await run(
    env,
    "insert into blocked_dates (date, reason, guest_message, created_at, times) values (?, ?, ?, ?, ?) on conflict(date) do update set reason = excluded.reason, guest_message = excluded.guest_message, times = excluded.times",
    [date, reason, guestMessage, createdAt, storedTimes],
  );
  const saved = await blockedDateRow(env, date);
  await writeAudit(env, {
    reservationId: "blocked-date:" + date,
    reference: date,
    action: before ? "block_date_update" : "block_date",
    actor: "staff",
    source: "admin",
    snapshot: { date, reason, guest_message: guestMessage, created_at: saved?.created_at ?? createdAt, times: normalized.times },
    changedFields: before
      ? { reason: { from: before.reason ?? "", to: reason }, guest_message: { from: before.guest_message ?? "", to: guestMessage }, times: { from: blockedSlotTimes(before), to: normalized.times } }
      : null,
    createdAt,
  });
  return json(before ? 200 : 201, { ok: true, blockedDate: adminBlockedDate(saved) });
}

async function deleteAdminBlockedDate(env, req, rawDate) {
  const denied = await requireStaffWrite(env, req);
  if (denied) return denied;
  let date = rawDate;
  try { date = decodeURIComponent(rawDate); } catch { /* keep raw */ }
  if (!isCalendarDate(date)) {
    return json(400, { error: "invalid_date", field: "date", message: { fr: "Date invalide (AAAA-MM-JJ).", en: "Invalid date (YYYY-MM-DD)." } });
  }
  const before = await blockedDateRow(env, date);
  // Idempotent: unblocking a date that is not blocked still succeeds (admin only checks res.ok).
  if (!before) return json(200, { ok: true, date, deleted: false });
  await run(env, "delete from blocked_dates where date = ?", [date]);
  await writeAudit(env, {
    reservationId: "blocked-date:" + date,
    reference: date,
    action: "unblock_date",
    actor: "staff",
    source: "admin",
    snapshot: { date, reason: before.reason ?? "", guest_message: before.guest_message ?? "", created_at: before.created_at ?? null },
    changedFields: null,
    createdAt: nowIso(),
  });
  return json(200, { ok: true, date, deleted: true });
}

export default {
  async fetch(req, env, ctx) {
    try {
      const url = new URL(req.url);
      const path = url.pathname;
      const method = req.method;

      if ((method === "GET" || method === "HEAD") && (path === "/admin" || path === "/admin/")) {
        return serveAdmin(req);
      }
      if (method === "GET" && path === "/api/health") return json(200, { ok: true });
      if (method === "GET" && path === "/api/reservations/challenge") return issueChallenge(env, req);
      if (method === "GET" && path === "/api/availability") {
        const date = url.searchParams.get("date") || "";
        const now = new Date();
        const info = slotsForDate(date);
        const today = torontoToday(now);
        const cutoff = isSameDayOnlineCutoff(date, now);
        const tooFar = isBeyondOnlineWindow(date, now);
        const blocked = info.ok ? await blockedDateRow(env, date) : null;
        if (isWholeDayBlocked(blocked)) {
          return json(200, {
            date,
            today,
            maxDate: maxOnlineDate(now),
            closed: true,
            reason: "blocked_date",
            guestMessage: blockedDateGuestMessage(blocked),
            slots: [],
          });
        }
        const blockedTimes = blockedSlotTimes(blocked);
        let slots = info.closed || cutoff || tooFar ? [] : info.slots.filter((slot) => isBookableSlot(date, slot, now));
        if (blockedTimes) slots = slots.filter((slot) => !blockedTimes.includes(slot));
        const fullyBlocked = allOnlineSlotsBlocked(date, blocked) && !info.closed && date >= today && !cutoff && !tooFar;
        return json(200, {
          date,
          today,
          maxDate: maxOnlineDate(now),
          closed: fullyBlocked || info.closed || date < today || cutoff || tooFar,
          reason: fullyBlocked ? "blocked_slots" : date < today ? "past" : tooFar ? "too_far_ahead" : cutoff && !info.closed ? "same_day_cutoff" : info.reason,
          guestMessage: fullyBlocked ? blockedDateGuestMessage(blocked) : undefined,
          slots: fullyBlocked ? [] : slots,
        });
      }
      if (method === "POST" && path === "/api/reservations") return createReservation(env, req, ctx);
      if (method === "GET" && path === "/api/reservations") return listReservations(env, req, url);
      if (method === "GET" && path === "/api/reservations/history") return reservationHistory(env, req, url);
      const auditItem = path.match(/^\/api\/reservations\/([^/]+)\/audit$/);
      if (auditItem && method === "GET") return reservationAudit(env, req, auditItem[1]);
      const restoreItem = path.match(/^\/api\/reservations\/([^/]+)\/restore$/);
      if (restoreItem && method === "POST") return restoreReservation(env, req, restoreItem[1]);
      if (method === "GET" && path === "/api/blocked-dates") return listPublicBlockedDates(env);
      if (path === "/api/admin/blocked-dates") {
        if (method === "GET") return listAdminBlockedDates(env, req);
        if (method === "POST") return saveAdminBlockedDate(env, req);
      }
      const blockedItem = path.match(/^\/api\/admin\/blocked-dates\/([^/]+)$/);
      if (blockedItem && method === "DELETE") return deleteAdminBlockedDate(env, req, blockedItem[1]);
      if (method === "POST" && path === "/api/admin/reservations") return createManualReservation(env, req);
      if (method === "POST" && path === "/api/scan-reservations") return scanReservations(env, req);
      const item = path.match(/^\/api\/reservations\/([^/]+)$/);
      if (item && method === "PATCH") return updateReservation(env, req, item[1]);
      if (item && method === "DELETE") return deleteReservation(env, req, item[1]);
      if (path === "/api/push/vapid-public-key" && method === "GET") return getPushVapidPublicKey(env, req);
      if (path === "/api/push/subscribe" && method === "POST") return subscribePush(env, req);
      if (path === "/api/push/subscribe" && method === "DELETE") return unsubscribePush(env, req);
      if (method === "POST" && path === "/api/staff/login") return login(env, req);
      if (method === "POST" && path === "/api/staff/logout") return logout(env, req);
      if (method === "GET" && path === "/api/staff/session") {
        return json(200, { authenticated: await staffSession(env, req) });
      }
      if (path.startsWith("/api/")) return json(404, { error: "not_found" });
      return text(404, "Not found");
    } catch (error) {
      const status = error?.status || 500;
      return json(status, { error: status === 413 ? "too_large" : status === 400 ? "invalid_json" : "server_error" });
    }
  },
};

// Named exports for local unit tests only (Cloudflare uses the default export).
export {
  signVapidJwt,
  buildVapidAuthorization,
  encryptWebPushPayload,
  buildPushPayload,
  notifyPushOfReservation,
  parseScanImage,
  parseScanJson,
  normalizeScanRow,
  normalizeScanTime,
  normalizeScanDate,
  normalizeScanTables,
  parseRequestOrigin,
  rejectBadOrigin,
  validateGuestFields,
  isValidNanpPhone,
  hasDisallowedMarkup,
  checkRateLimit,
  rateLimit,
  writeRequestAudit,
  getAdminAlertRecipients,
  hasUrlLikeText,
  slotsForDate,
  parseBlockedTimes,
  normalizeBlockedTimes,
  isWholeDayBlocked,
  allOnlineSlotsBlocked,
  isBookableSlot,
  isManualSlot,
  SAME_DAY_CUTOFF,
  isSameDayOnlineCutoff,
  sameDayCutoffSubmitError,
  torontoToday,
  isOutsideOnlineSlots,
  ONLINE_RESERVATION_SLOTS_BY_WEEKDAY,
  inferScannedDate,
  readScanPageContext,
  parseFrenchDayMonth,
  rewriteScanYear1970,
  isScanCalendarDate,
};
