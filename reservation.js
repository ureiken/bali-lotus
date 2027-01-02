(function () {
  "use strict";

  var section = document.getElementById("reservation");
  if (!section) return;

  var state = { party: null, date: "", time: "", slots: [], closed: false, reason: null, reservation: null, calYear: 0, calMonth: 0 };
  var HOLIDAYS = { "2026-12-23": true, "2026-12-24": true, "2026-12-25": true };
  var blockedDates = {}; // date -> guestMessage ("" if none); from GET /api/blocked-dates
  var els = {
    party: document.getElementById("party-row"),
    booking: document.getElementById("booking-panel"),
    call: document.getElementById("call-panel"),
    date: document.getElementById("res-date"),
    calendar: document.getElementById("res-calendar"),
    slots: document.getElementById("slot-row"),
    closed: document.getElementById("closed-note"),
    form: document.getElementById("res-form"),
    error: document.getElementById("res-error"),
    confirm: document.getElementById("confirm-card"),
    submit: document.getElementById("res-submit"),
    turnstileBox: document.getElementById("challenge-box"),
    turnstile: document.getElementById("turnstile-container"),
  };

  function lang() { return document.documentElement.lang === "en" ? "en" : "fr"; }
  function t(fr, en) { return lang() === "en" ? en : fr; }

  // GA4 funnel events via consent.js: no-op unless consent accepted + GA loaded.
  // Params are non-personal only (party size / date / time) — never name/phone/email.
  var startTracked = false;
  function track(name, params) {
    if (window.BLConsent && typeof window.BLConsent.track === "function") {
      window.BLConsent.track(name, params || {});
    }
  }
  function funnelParams(extra) {
    var p = {};
    if (typeof state.party === "number") p.party_size = state.party;
    if (state.date) p.reservation_date = state.date;
    if (state.time) p.reservation_time = state.time;
    if (extra) for (var k in extra) p[k] = extra[k];
    return p;
  }
  function trackStart() {
    if (startTracked) return;
    startTracked = true;
    track("reservation_start", funnelParams());
  }

  function nationalDigits(phone) {
    var value = String(phone || "").replace(/\D/g, "");
    if (value.length === 11 && value.charAt(0) === "1") value = value.slice(1);
    return value;
  }

  function formatPhoneGroups(digits) {
    var head = digits.slice(0, 10);
    var extra = digits.slice(10);
    var out = head;
    if (head.length > 3 && head.length <= 6) out = head.slice(0, 3) + " " + head.slice(3);
    else if (head.length > 6) out = head.slice(0, 3) + " " + head.slice(3, 6) + "-" + head.slice(6);
    return out + extra;
  }

  function formatPhoneDisplay(phone) {
    var value = nationalDigits(phone);
    if (value.length !== 10) return String(phone || "");
    return formatPhoneGroups(value);
  }

  var CONTROL_OR_ZERO_WIDTH_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u200B-\u200D\uFEFF]/;
  var HTML_OR_SCRIPT_RE = /[<>]|<\s*\/?\s*[a-z]|javascript\s*:|data\s*:\s*text\/html|\bon[a-z]+\s*=/i;
  var EXPLICIT_URL_RE = /(?:https?:\/\/|www\.)\S+/i;
  var BARE_URL_LONG_TLD_RE = /(?:^|[\s([{"'])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]+)*\.(?:com|net|org|info|biz|xyz|top|click|link)(?:\/[^\s]*)?(?=$|[\s)\]}"',;:!?])/;
  var BARE_URL_SHORT_TLD_RE = /(?:^|[\s([{"'])(?:[a-z0-9-]+\.[a-z0-9-]+\.(?:ca|io|co|ru|cn|me|gg|ly)(?:\/[^\s]*)?|[a-z0-9-]+\.(?:ca|io|co|ru|cn|me|gg|ly)\/[^\s]+)(?=$|[\s)\]}"',;:!?])/;

  function hasUrlLikeText(raw) {
    var s = String(raw || "");
    return EXPLICIT_URL_RE.test(s) || BARE_URL_LONG_TLD_RE.test(s) || BARE_URL_SHORT_TLD_RE.test(s);
  }
  var GUEST_NAME_ALLOWED_RE = /^[A-Za-z\u00C0-\u024F\s'.\u2019-]+$/;
  var JUNK_NAME_TOKENS = {
    asdf: 1, asdfg: 1, asdfgh: 1, qwerty: 1, qwert: 1, azerty: 1, zxcv: 1, zxcvb: 1,
    fake: 1, spam: 1, bot: 1, admin: 1, root: 1, "null": 1, "undefined": 1,
    none: 1, "n/a": 1, na: 1, foo: 1, bar: 1, baz: 1, abc: 1, abcd: 1, abcde: 1, xyz: 1, xxx: 1, xxxx: 1
  };
  var SEQUENTIAL_DIGITS = {
    "0123456789": 1, "1234567890": 1, "9876543210": 1, "0987654321": 1,
    "0123456": 1, "1234567": 1, "2345678": 1, "3456789": 1, "7654321": 1, "9876543": 1
  };

  function hasDisallowedMarkup(raw) {
    var s = String(raw || "");
    return CONTROL_OR_ZERO_WIDTH_RE.test(s) || HTML_OR_SCRIPT_RE.test(s);
  }

  function isValidGuestName(raw) {
    var name = String(raw || "").replace(/\s+/g, " ").trim();
    if (name.length < 2 || hasDisallowedMarkup(raw) || hasUrlLikeText(name)) return false;
    if (!GUEST_NAME_ALLOWED_RE.test(name)) return false;
    var letters = (name.match(/[A-Za-z\u00C0-\u024F]/g) || []).join("").toLowerCase();
    if (letters.length < 2) return false;
    var uniq = {};
    for (var i = 0; i < letters.length; i++) uniq[letters.charAt(i)] = 1;
    if (Object.keys(uniq).length < 2) return false;
    if (/(.)\1{3,}/.test(letters)) return false;
    var tokens = name.toLowerCase().split(/[\s'.\u2019-]+/).filter(Boolean);
    if (!tokens.length) return false;
    var allJunk = tokens.every(function (tok) { return !!JUNK_NAME_TOKENS[tok]; });
    return !allJunk;
  }

  function isValidNanpPhone(raw) {
    if (hasDisallowedMarkup(raw)) return false;
    var d = nationalDigits(raw);
    if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) return false;
    if (/^(\d)\1{9}$/.test(d)) return false;
    var local = d.slice(3);
    if (/^(\d)\1{6}$/.test(local)) return false;
    if (SEQUENTIAL_DIGITS[d] || SEQUENTIAL_DIGITS[local]) return false;
    if (/^\d{3}55501\d{2}$/.test(d)) return false;
    if (/^\d{3}5555555$/.test(d)) return false;
    return true;
  }

  function isValidEmail(raw) {
    var s = String(raw || "").trim();
    if (!s) return true;
    return !hasDisallowedMarkup(raw) && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(s);
  }

  function isValidNotes(raw) {
    var s = String(raw || "").trim();
    if (!s) return true;
    return !hasDisallowedMarkup(raw) && !hasUrlLikeText(s);
  }

  var fieldErrors = {};
  var fieldOrder = ["date", "time", "name", "phone", "email", "notes", "verification"];

  function fieldMessage(key) {
    if (key === "name") return t("Veuillez entrer votre nom complet (au moins 2 lettres, sans lien ni balise).", "Please enter your full name (at least 2 letters, no links or markup).");
    if (key === "name-markup") return t("Veuillez entrer un nom valide (lettres uniquement, sans lien ni balise).", "Please enter a valid name (letters only, no links or markup).");
    if (key === "phone-missing") return t("Veuillez entrer votre numéro de téléphone (10 chiffres, ex. 418 656-6667).", "Please enter your phone number (10 digits, e.g. 418 656-6667).");
    if (key === "phone-invalid") return t("Numéro de téléphone invalide : veuillez entrer un numéro nord-américain valide à 10 chiffres (ex. 418 656-6667).", "Invalid phone number: please enter a valid 10-digit North American phone number (e.g. 418 656-6667).");
    if (key === "email-invalid") return t("Veuillez indiquer une adresse courriel valide.", "Please enter a valid email address.");
    if (key === "notes-invalid") return t("Les notes ne peuvent pas contenir de liens ni de balises HTML.", "Notes cannot contain links or HTML markup.");
    if (key === "verification-missing") return t("Veuillez compléter la vérification de sécurité.", "Please complete the security verification.");
    if (key === "verification-wrong" || key === "turnstile_failed" || key === "turnstile_missing") return t("La vérification de sécurité a échoué. Veuillez la refaire et réessayer.", "The security verification failed. Please complete it again and retry.");
    if (key === "date") return t("Veuillez choisir une date.", "Please choose a date.");
    if (key === "date_blocked" || key === "blocked_date") return closedMessage("blocked_date");
    if (key === "time") return t("Veuillez choisir une heure.", "Please choose a time.");
    if (key === "blocked_slot") return t("Cette heure n'est plus disponible. Veuillez en choisir une autre ou appeler le 418 656-6667.", "That time is no longer available. Please choose another time or call 418 656-6667.");
    if (key === "challenge_missing") return t("La question de vérification est manquante. Actualisez-la et réessayez.", "The verification question is missing. Refresh it and try again.");
    if (key === "challenge_expired") return t("La question de vérification a expiré. Actualisez-la et réessayez.", "The verification question has expired. Refresh it and try again.");
    if (key === "challenge_too_fast") return t("Veuillez patienter un instant avant d'envoyer la demande.", "Please wait a moment before sending the request.");
    if (key === "challenge_invalid") return t("La vérification a échoué. Actualisez la question et réessayez.", "The check failed. Refresh the question and try again.");
    if (key === "challenge_replayed") return t("Cette question de vérification a déjà été utilisée. Actualisez-la et réessayez.", "This verification question was already used. Refresh it and try again.");
    return key || "";
  }

  function fieldControl(field) {
    if (field === "date") return els.calendar;
    if (field === "time") return els.slots;
    if (field === "name") return document.getElementById("res-name");
    if (field === "phone") return document.getElementById("res-phone");
    if (field === "email") return document.getElementById("res-email");
    if (field === "notes") return document.getElementById("res-notes");
    return els.turnstileBox;
  }

  function fieldErrorEl(field) {
    if (field === "date") return document.getElementById("res-date-error");
    if (field === "time") return document.getElementById("res-time-error");
    if (field === "name") return document.getElementById("res-name-error");
    if (field === "phone") return document.getElementById("res-phone-error");
    if (field === "email") return document.getElementById("res-email-error");
    if (field === "notes") return document.getElementById("res-notes-error");
    return document.getElementById("turnstile-error");
  }

  function renderFieldError(field) {
    var key = fieldErrors[field];
    var control = fieldControl(field);
    var errorEl = fieldErrorEl(field);
    if (!control || !errorEl) return;
    control.classList.toggle("is-invalid", !!key);
    if (control.matches("input, textarea")) control.setAttribute("aria-invalid", key ? "true" : "false");
    errorEl.hidden = !key;
    if (key === "same_day_cutoff") fillCutoffMessage(errorEl);
    else errorEl.textContent = key ? fieldMessage(key) : "";
  }

  function setFieldError(field, key) {
    fieldErrors[field] = key;
    renderFieldError(field);
  }

  function clearFieldError(field) {
    if (!fieldErrors[field]) return;
    delete fieldErrors[field];
    renderFieldError(field);
  }

  function clearFieldErrors() {
    fieldOrder.forEach(function (field) {
      delete fieldErrors[field];
      renderFieldError(field);
    });
  }

  function refreshFieldErrors() {
    fieldOrder.forEach(renderFieldError);
  }

  function focusField(field) {
    var control = fieldControl(field);
    if (!control) return;
    var target = control;
    if (field === "date") target = control.querySelector(".cal-day:not(:disabled)") || control;
    if (field === "time") target = control.querySelector(".slot-btn:not(:disabled)") || control;
    var scrollTarget = field === "name" || field === "phone" || field === "verification"
      ? (control.closest("label") || control)
      : (control.closest(".res-block") || control);
    scrollBelowHeader(scrollTarget);
    if (target && target.focus) target.focus({ preventScroll: true });
  }

  function showFieldErrors(errors) {
    clearFieldErrors();
    errors.forEach(function (item) { setFieldError(item.field, item.key); });
    if (errors.length) focusField(errors[0].field);
  }

  function formatPhoneField() {
    var input = document.getElementById("res-phone");
    var raw = input.value;
    var start = input.selectionStart;
    if (start == null) start = raw.length;
    var digitsBefore = raw.slice(0, start).replace(/\D/g, "").length;
    var all = raw.replace(/\D/g, "");
    if (all.length === 11 && all.charAt(0) === "1") {
      all = all.slice(1);
      if (digitsBefore > 0) digitsBefore -= 1;
    }
    var formatted = formatPhoneGroups(all);
    input.value = formatted;
    var pos = 0;
    var seen = 0;
    while (pos < formatted.length && seen < digitsBefore) {
      if (/\d/.test(formatted.charAt(pos))) seen += 1;
      pos += 1;
    }
    try { input.setSelectionRange(pos, pos); } catch (e) {}
  }

  function torontoClock() {
    var parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date());
    var get = function (type) { return parts.find(function (p) { return p.type === type; }).value; };
    return {
      date: get("year") + "-" + get("month") + "-" + get("day"),
      time: get("hour") + ":" + get("minute"),
    };
  }

  function torontoToday() {
    return torontoClock().date;
  }

  function torontoNowTime() {
    return torontoClock().time;
  }

  // Last online slot by day: Wednesday, Thursday and Sunday close at 9 PM (last slot 19:00);
  // Friday and Saturday close at 10 PM (last slot 20:00). The server enforces the same rule.
  function lastOnlineSlot(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "")) return "20:00";
    var day = weekdayIndex(dateStr);
    return day === 5 || day === 6 ? "20:00" : "19:00";
  }

  function isDiningDay(dateStr) {
    if (!dateStr || HOLIDAYS[dateStr]) return false;
    var day = weekdayIndex(dateStr);
    return day !== 1 && day !== 2;
  }

  function sameDayCutoffTime() {
    var cfg = window.BL_CONFIG && window.BL_CONFIG.sameDayCutoff;
    return typeof cfg === "string" && /^\d{2}:\d{2}$/.test(cfg) ? cfg : "16:30";
  }

  function sameDayCutoffActive() {
    var today = torontoToday();
    return isDiningDay(today) && torontoNowTime() >= sameDayCutoffTime();
  }

  function fillCutoffMessage(el) {
    if (!el) return;
    el.textContent = "";
    el.appendChild(document.createTextNode(t(
      "Pour une réservation ce soir, veuillez appeler le restaurant directement. ",
      "For a reservation tonight, please call the restaurant directly. "
    )));
    var link = document.createElement("a");
    link.href = "tel:+14186566667";
    link.textContent = "418-656-6667";
    el.appendChild(link);
  }

  function formatTime(hhmm) {
    var bits = hhmm.split(":");
    var h = Number(bits[0]);
    var m = bits[1];
    if (lang() === "fr") return h + " h " + m;
    var suffix = h >= 12 ? "PM" : "AM";
    var hour = h % 12 || 12;
    return hour + ":" + m + " " + suffix;
  }

  function formatDate(dateStr) {
    var bits = dateStr.split("-").map(Number);
    var date = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2], 17));
    return new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA", {
      timeZone: "America/Toronto", weekday: "long", year: "numeric", month: "long", day: "numeric",
    }).format(date);
  }

  function addCalendarMonths(dateStr, months) {
    var bits = dateStr.split("-").map(Number);
    var targetIndex = bits[1] - 1 + months; // target month, 0-based
    var year = bits[0] + Math.floor(targetIndex / 12);
    var month = (targetIndex % 12) + 1;
    var lastDay = new Date(Date.UTC(year, month, 0, 17)).getUTCDate();
    var day = Math.min(bits[2], lastDay);
    return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }

  // Public online booking window: up to 2 calendar months ahead (America/Toronto), inclusive.
  function maxOnlineDate() {
    return addCalendarMonths(torontoToday(), 2);
  }

  function addDays(dateStr, days) {
    var bits = dateStr.split("-").map(Number);
    var date = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2] + days, 17));
    return date.toISOString().slice(0, 10);
  }

  function weekdayIndex(dateStr) {
    var bits = dateStr.split("-").map(Number);
    return new Date(Date.UTC(bits[0], bits[1] - 1, bits[2], 17)).getUTCDay();
  }

  function isClosedDay(dateStr) {
    if (!dateStr || dateStr < torontoToday()) return true;
    if (dateStr > maxOnlineDate()) return true;
    if (!isDiningDay(dateStr)) return true;
    if (Object.prototype.hasOwnProperty.call(blockedDates, dateStr)) return true;
    return dateStr === torontoToday() && torontoNowTime() >= sameDayCutoffTime();
  }

  function nextOpenDay() {
    var date = torontoToday();
    for (var i = 0; i < 62; i++) {
      if (!isClosedDay(date)) return date;
      date = addDays(date, 1);
    }
    return torontoToday();
  }

  function monthLabel(year, month) {
    return new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA", {
      month: "long", year: "numeric", timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month, 1)));
  }

  function renderCalendar() {
    if (!els.calendar) return;
    if (!state.calYear) {
      var seed = (state.date || nextOpenDay()).split("-").map(Number);
      state.calYear = seed[0];
      state.calMonth = seed[1] - 1;
    }
    var today = torontoToday();
    var first = new Date(Date.UTC(state.calYear, state.calMonth, 1, 17));
    var startPad = (first.getUTCDay() + 6) % 7;
    var daysInMonth = new Date(Date.UTC(state.calYear, state.calMonth + 1, 0, 17)).getUTCDate();
    var weekdays = lang() === "fr" ? ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var todayBits = today.split("-").map(Number);
    var atFirstMonth = state.calYear < todayBits[0] || (state.calYear === todayBits[0] && state.calMonth <= todayBits[1] - 1);
    var maxBits = maxOnlineDate().split("-").map(Number);
    var atLastMonth = state.calYear > maxBits[0] || (state.calYear === maxBits[0] && state.calMonth >= maxBits[1] - 1);
    els.calendar.innerHTML = "";
    var head = document.createElement("div");
    head.className = "cal-head";
    var prev = document.createElement("button");
    prev.type = "button";
    prev.className = "cal-nav";
    prev.textContent = "‹";
    prev.setAttribute("aria-label", t("Mois précédent", "Previous month"));
    prev.disabled = atFirstMonth;
    prev.addEventListener("click", function () {
      state.calMonth -= 1;
      if (state.calMonth < 0) { state.calMonth = 11; state.calYear -= 1; }
      renderCalendar();
    });
    var title = document.createElement("p");
    title.className = "cal-title";
    title.textContent = monthLabel(state.calYear, state.calMonth);
    var next = document.createElement("button");
    next.type = "button";
    next.className = "cal-nav";
    next.textContent = "›";
    next.setAttribute("aria-label", t("Mois suivant", "Next month"));
    next.disabled = atLastMonth;
    next.addEventListener("click", function () {
      state.calMonth += 1;
      if (state.calMonth > 11) { state.calMonth = 0; state.calYear += 1; }
      renderCalendar();
    });
    head.appendChild(prev);
    head.appendChild(title);
    head.appendChild(next);
    var week = document.createElement("div");
    week.className = "cal-week";
    weekdays.forEach(function (label) {
      var span = document.createElement("span");
      span.textContent = label;
      week.appendChild(span);
    });
    var grid = document.createElement("div");
    grid.className = "cal-grid";
    for (var pad = 0; pad < startPad; pad++) {
      var empty = document.createElement("span");
      empty.className = "cal-day is-empty";
      grid.appendChild(empty);
    }
    for (var day = 1; day <= daysInMonth; day++) {
      var dateStr = state.calYear + "-" + String(state.calMonth + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day";
      btn.textContent = String(day);
      btn.setAttribute("data-date", dateStr);
      var closed = isClosedDay(dateStr);
      if (closed) {
        btn.disabled = true;
        btn.classList.add("is-closed");
        btn.setAttribute("aria-disabled", "true");
        if (Object.prototype.hasOwnProperty.call(blockedDates, dateStr)) {
          btn.classList.add("is-blocked");
          btn.title = closedMessage("blocked_date", dateStr);
          btn.setAttribute("aria-label", formatDate(dateStr) + " — " + closedMessage("blocked_date", dateStr));
        }
      }
      btn.setAttribute("aria-pressed", state.date === dateStr ? "true" : "false");
      btn.addEventListener("click", function (event) {
        selectDate(event.currentTarget.getAttribute("data-date"));
      });
      grid.appendChild(btn);
    }
    els.calendar.appendChild(head);
    els.calendar.appendChild(week);
    els.calendar.appendChild(grid);
    renderCutoffNotice();
  }

  function renderCutoffNotice() {
    var note = document.getElementById("cutoff-note");
    if (!note) return;
    var show = sameDayCutoffActive();
    note.hidden = !show;
    note.textContent = "";
    if (!show) return;
    fillCutoffMessage(note);
  }

  function syncCutoff() {
    renderCutoffNotice();
    if (!state.party || state.party === "5+" || els.booking.hidden) {
      if (els.calendar && els.calendar.childNodes.length) renderCalendar();
      return;
    }
    if (!state.date || isClosedDay(state.date)) selectDate(nextOpenDay());
    else renderCalendar();
  }

  function selectDate(dateStr) {
    if (isClosedDay(dateStr)) return;
    state.date = dateStr;
    els.date.value = dateStr;
    var bits = dateStr.split("-").map(Number);
    state.calYear = bits[0];
    state.calMonth = bits[1] - 1;
    renderCalendar();
    loadSlots();
  }

  function closedMessage(reason, dateStr) {
    if (reason === "blocked_date" || reason === "date_blocked") {
      var guest = dateStr ? blockedDates[dateStr] : "";
      if (guest) return guest;
      return t("Fermé exceptionnellement ce jour-là. Veuillez choisir une autre date ou appeler au 418 656-6667.",
        "Exceptionally closed that day. Please choose another date or call 418 656-6667.");
    }
    if (reason === "blocked_slots") {
      return t("Aucune heure n'est disponible ce jour-là. Veuillez choisir une autre date ou appeler au 418 656-6667.",
        "No times are available that day. Please choose another date or call 418 656-6667.");
    }
    if (reason === "holiday") return t("Fermé pour les Fêtes.", "Closed for the holidays.");
    if (reason === "weekly_closed") return t("Fermé le lundi et le mardi.", "Closed Mondays & Tuesdays.");
    if (reason === "past") return t("Cette date est déjà passée.", "That date has already passed.");
    if (reason === "too_far_ahead") return t(
      "Les réservations en ligne se font au maximum 2 mois à l'avance. Pour une date plus éloignée, veuillez appeler le 418 656-6667.",
      "Online reservations can be made up to 2 months in advance. For a later date, please call 418 656-6667."
    );
    if (reason === "same_day_cutoff") return t(
      "Pour une réservation ce soir, veuillez appeler le restaurant directement. 418-656-6667",
      "For a reservation tonight, please call the restaurant directly. 418-656-6667"
    );
    return t("Aucun service ce jour-là.", "No seating that day.");
  }

  function setParty(value) {
    state.party = value;
    state.reservation = null;
    els.confirm.hidden = true;
    Array.prototype.forEach.call(els.party.querySelectorAll("button"), function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-party") === String(value) ? "true" : "false");
    });
    var large = value === "5+";
    els.call.hidden = !large;
    els.booking.hidden = large || !value;
    if (!large && value) {
      if (!state.date || isClosedDay(state.date)) selectDate(nextOpenDay());
      else {
        renderCalendar();
        loadSlots();
      }
      renderTurnstile(false);
    }
  }

  var turnstileWidgetId = null;
  var turnstileToken = "";
  var turnstileLang = null;
  var turnstileTries = 0;

  function renderTurnstile(force) {
    if (!els.turnstile) return;
    if (!window.turnstile || typeof window.turnstile.render !== "function") {
      if (turnstileTries++ < 100) setTimeout(function () { renderTurnstile(force); }, 150);
      return;
    }
    var current = lang();
    if (!force && turnstileWidgetId !== null && turnstileLang === current) return;
    if (turnstileWidgetId !== null) {
      try { window.turnstile.remove(turnstileWidgetId); } catch (e) {}
      turnstileWidgetId = null;
    }
    turnstileToken = "";
    els.turnstile.innerHTML = "";
    turnstileLang = current;
    try {
      turnstileWidgetId = window.turnstile.render(els.turnstile, {
        sitekey: "0x4AAAAAAHBfOxkgtehFj9zy",
        theme: "dark",
        action: "reservation",
        language: current,
        callback: function (token) {
          turnstileToken = typeof token === "string" ? token : "";
          if (turnstileToken) clearFieldError("verification");
        },
        "expired-callback": function () { turnstileToken = ""; },
        "error-callback": function () { turnstileToken = ""; },
      });
    } catch (e) {
      turnstileWidgetId = null;
    }
  }

  function resetTurnstile() {
    turnstileToken = "";
    if (window.turnstile && turnstileWidgetId !== null) {
      try { window.turnstile.reset(turnstileWidgetId); } catch (e) {}
    }
  }

  function setBookingLocked(locked) {
    els.booking.classList.toggle("is-closed", locked);
    ["res-name", "res-phone", "res-email", "res-notes"].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.disabled = locked;
    });
    els.submit.disabled = locked;
    Array.prototype.forEach.call(els.slots.querySelectorAll("button"), function (btn) {
      btn.disabled = locked;
    });
  }

  function renderSlots() {
    els.slots.innerHTML = "";
    els.closed.hidden = true;
    if (!state.date) {
      setBookingLocked(false);
      return;
    }
    if (state.closed || !state.slots.length) {
      els.closed.hidden = false;
      if (state.reason === "same_day_cutoff") fillCutoffMessage(els.closed);
      else els.closed.textContent = closedMessage(state.reason, state.date);
      state.time = "";
      setBookingLocked(true);
      return;
    }
    state.slots.forEach(function (slot) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slot-btn";
      btn.textContent = formatTime(slot);
      btn.setAttribute("data-time", slot);
      btn.setAttribute("aria-pressed", state.time === slot ? "true" : "false");
      btn.addEventListener("click", function () {
        state.time = slot;
        clearFieldError("time");
        renderSlots();
      });
      els.slots.appendChild(btn);
    });
    setBookingLocked(false);
  }

  function loadSlots() {
    state.date = els.date.value;
    state.time = "";
    var requested = state.date;
    if (!state.date) { state.slots = []; state.closed = false; renderSlots(); return; }
    fetch("/api/availability?date=" + encodeURIComponent(requested))
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (state.date !== requested) return;
        var lastSlot = lastOnlineSlot(requested);
        state.slots = (data.slots || []).filter(function (slot) { return slot <= lastSlot; });
        // If a previously selected time is no longer offered for this date, clear it.
        if (state.time && state.slots.indexOf(state.time) === -1) state.time = "";
        state.closed = !!data.closed || !state.slots.length;
        state.reason = data.reason || (state.slots.length ? null : "weekly_closed");
        if (data.reason === "blocked_date" || data.reason === "date_blocked") { state.closed = true; if (data.guestMessage != null) blockedDates[requested] = data.guestMessage || ""; renderCalendar(); }
        if (data.reason === "blocked_slots") state.closed = true;
        if (data.reason === "holiday" || data.reason === "weekly_closed" || data.reason === "past" || data.reason === "same_day_cutoff" || data.reason === "too_far_ahead") state.closed = true;
        renderSlots();
      })
      .catch(function () {
        if (state.date !== requested) return;
        state.slots = [];
        state.closed = true;
        state.reason = null;
        els.closed.hidden = false;
        els.closed.textContent = t("Impossible de charger les heures. Réessayez.", "Could not load times. Please try again.");
        setBookingLocked(true);
      });
  }

  function showError(message) {
    els.error.hidden = !message;
    els.error.textContent = message || "";
  }

  function icsStamp(dateStr, timeStr) {
    return dateStr.replace(/-/g, "") + "T" + timeStr.replace(":", "") + "00";
  }

  function downloadIcs(resv) {
    var endMinutes = Number(resv.time.slice(0, 2)) * 60 + Number(resv.time.slice(3)) + 90;
    var end = String(Math.floor(endMinutes / 60)).padStart(2, "0") + ":" + String(endMinutes % 60).padStart(2, "0");
    var body = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Bali Lotus//Reservation//FR",
      "BEGIN:VEVENT",
      "UID:" + resv.confirmationCode + "@bali-lotus",
      "DTSTAMP:" + icsStamp(torontoToday(), "12:00") ,
      "DTSTART;TZID=America/Toronto:" + icsStamp(resv.date, resv.time),
      "DTEND;TZID=America/Toronto:" + icsStamp(resv.date, end),
      "SUMMARY:Bali Lotus — " + t("demande en attente ", "pending request ") + resv.confirmationCode,
      "DESCRIPTION:" + t("Demande en attente, non confirmée tant que le restaurant n'a pas envoyé un SMS ou rappelé. Référence ", "Pending request, not confirmed until the restaurant sends an SMS or calls back. Reference ") + resv.confirmationCode,
      "LOCATION:3185 chemin Sainte-Foy\\, Québec",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    var blob = new Blob([body], { type: "text/calendar;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = resv.confirmationCode + ".ics";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function scrollBelowHeader(el) {
    if (!el) return;
    var header = document.querySelector(".site-header");
    var offset = (header ? header.getBoundingClientRect().height : 68) + 12;
    var top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  function renderConfirm(resv) {
    els.booking.hidden = true;
    els.call.hidden = true;
    els.confirm.hidden = false;
    els.confirm.innerHTML = "";
    var title = document.createElement("h3");
    title.textContent = t("Demande reçue — en attente de confirmation", "Request received — pending confirmation");
    var pending = document.createElement("p");
    pending.className = "pending-note";
    pending.textContent = t(
      "Votre demande est en attente et n'est pas confirmée tant que nous ne vous avons pas envoyé un SMS ou rappelé pour confirmer.",
      "Your request is pending and is not confirmed until we send you an SMS or call you back to confirm."
    );
    var codeLabel = document.createElement("p");
    codeLabel.className = "confirm-code-label";
    codeLabel.textContent = t("Référence de la demande en attente", "Pending request reference");
    var code = document.createElement("p");
    code.className = "confirm-code";
    code.textContent = resv.confirmationCode;
    var list = document.createElement("dl");
    [
      [t("Date", "Date"), formatDate(resv.date)],
      [t("Heure", "Time"), formatTime(resv.time)],
      [t("Personnes", "Guests"), String(resv.partySize)],
      [t("Nom", "Name"), resv.name],
      [t("Téléphone", "Phone"), formatPhoneDisplay(resv.phone)],
      [t("Adresse", "Address"), "3185, chemin Sainte-Foy, Québec"],
      [t("Restaurant", "Restaurant"), "418 656-6667"],
    ].forEach(function (pair) {
      var dt = document.createElement("dt");
      var dd = document.createElement("dd");
      dt.textContent = pair[0];
      dd.textContent = pair[1];
      list.appendChild(dt);
      list.appendChild(dd);
    });
    var actions = document.createElement("div");
    actions.className = "confirm-actions";
    var cal = document.createElement("button");
    cal.type = "button";
    cal.className = "btn btn-primary";
    cal.textContent = t("Ajouter la demande en attente au calendrier", "Add pending request to calendar");
    cal.addEventListener("click", function () { downloadIcs(resv); });
    var again = document.createElement("button");
    again.type = "button";
    again.className = "btn btn-ghost";
    again.textContent = t("Faire une autre réservation", "Make another reservation");
    again.addEventListener("click", resetForm);
    actions.appendChild(cal);
    actions.appendChild(again);
    els.confirm.appendChild(title);
    els.confirm.appendChild(pending);
    els.confirm.appendChild(codeLabel);
    els.confirm.appendChild(code);
    els.confirm.appendChild(list);
    els.confirm.appendChild(actions);
  }

  function resetForm() {
    startTracked = false;
    state.party = null;
    state.time = "";
    state.reservation = null;
    els.form.reset();
    els.date.value = "";
    state.date = "";
    state.calYear = 0;
    state.calMonth = 0;
    if (els.calendar) els.calendar.innerHTML = "";
    els.confirm.hidden = true;
    els.booking.hidden = true;
    els.call.hidden = true;
    els.slots.innerHTML = "";
    els.closed.hidden = true;
    showError("");
    clearFieldErrors();
    resetTurnstile();
    Array.prototype.forEach.call(els.party.querySelectorAll("button"), function (btn) {
      btn.setAttribute("aria-pressed", "false");
    });
    requestAnimationFrame(function () {
      scrollBelowHeader(section.querySelector(".res-card") || section);
    });
  }

  els.party.addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-party]");
    if (btn) {
      setParty(btn.getAttribute("data-party") === "5+" ? "5+" : Number(btn.getAttribute("data-party")));
      trackStart();
    }
  });
  els.date.addEventListener("change", function () {
    state.date = els.date.value;
    if (state.date) clearFieldError("date");
    if (state.date) {
      var bits = state.date.split("-").map(Number);
      state.calYear = bits[0];
      state.calMonth = bits[1] - 1;
    }
    renderCalendar();
    loadSlots();
    if (state.date) trackStart();
  });
  els.calendar.addEventListener("click", function (e) {
    if (e.target.closest(".cal-day:not(:disabled)")) { clearFieldError("date"); trackStart(); }
  });
  document.getElementById("res-name").addEventListener("input", function () { clearFieldError("name"); });
  document.getElementById("res-phone").addEventListener("input", function () {
    formatPhoneField();
    clearFieldError("phone");
  });
  var resEmailEl = document.getElementById("res-email");
  if (resEmailEl) resEmailEl.addEventListener("input", function () { clearFieldError("email"); });
  var resNotesEl = document.getElementById("res-notes");
  if (resNotesEl) resNotesEl.addEventListener("input", function () { clearFieldError("notes"); });
  document.getElementById("res-phone").addEventListener("blur", function () {
    var formatted = formatPhoneDisplay(this.value);
    if (nationalDigits(this.value).length === 10) this.value = formatted;
  });

  function sendBooking() {
    var name = document.getElementById("res-name").value.trim();
    var phone = formatPhoneDisplay(document.getElementById("res-phone").value);
    var token = turnstileToken;
    els.submit.disabled = true;
    track("reservation_submit", funnelParams());
    fetch("/api/reservations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        partySize: state.party,
        date: state.date,
        time: state.time,
        name: name,
        phone: phone,
        email: document.getElementById("res-email").value.trim(),
        notes: document.getElementById("res-notes").value.trim(),
        website: document.getElementById("res-website").value,
        turnstileToken: token,
      }),
    }).then(function (res) { return res.json().then(function (data) { return { ok: res.ok, status: res.status, data: data }; }); })
      .then(function (result) {
        setBookingLocked(!!state.closed);
        if (!result.ok) {
          var data = result.data || {};
          track("reservation_error", funnelParams({ error_code: data.error || ("http_" + result.status) }));
          var serverField = data.field;
          if (data.error === "same_day_cutoff") {
            state.closed = true;
            state.reason = "same_day_cutoff";
            state.slots = [];
            state.time = "";
            renderCalendar();
            renderSlots();
            showFieldErrors([{ field: "date", key: "same_day_cutoff" }]);
            resetTurnstile();
            return;
          }
          if (serverField === "name" || serverField === "phone" || serverField === "email" || serverField === "notes" || serverField === "verification" || serverField === "date" || serverField === "time") {
            var key = serverField;
            if (serverField === "date" && (data.error === "blocked_date" || data.error === "date_blocked")) {
              key = "blocked_date";
              if (data.guestMessage != null) blockedDates[state.date] = data.guestMessage || "";
              state.closed = true; state.reason = "blocked_date"; state.slots = [];
              renderCalendar(); renderSlots();
            }
            if (serverField === "time" && data.error === "blocked_slot") {
              key = "blocked_slot";
              loadSlots();
            }
            if (serverField === "phone") key = data.error === "missing_phone" ? "phone-missing" : "phone-invalid";
            if (serverField === "email") key = "email-invalid";
            if (serverField === "notes") key = "notes-invalid";
            if (serverField === "verification") {
              key = data.error === "turnstile_missing" ? "verification-missing" : "turnstile_failed";
            }
            showFieldErrors([{ field: serverField, key: key }]);
          } else {
            var msg = data.message;
            showError(msg ? msg[lang()] : t("La réservation n'a pas pu être enregistrée.", "The reservation could not be saved."));
          }
          resetTurnstile();
          return;
        }
        resetTurnstile();
        state.reservation = result.data.reservation;
        track("reservation_success", funnelParams());
        renderConfirm(state.reservation);
        requestAnimationFrame(function () { scrollBelowHeader(els.confirm); });
      })
      .catch(function () {
        setBookingLocked(!!state.closed);
        track("reservation_error", funnelParams({ error_code: "network" }));
        showError(t("La réservation n'a pas pu être enregistrée.", "The reservation could not be saved."));
        resetTurnstile();
      });
  }

  els.form.addEventListener("submit", function (e) {
    e.preventDefault();
    showError("");
    if (!state.party || state.party === "5+") return;
    if (state.closed) {
      clearFieldErrors();
      if (state.reason === "same_day_cutoff") {
        els.error.hidden = false;
        fillCutoffMessage(els.error);
      } else {
        showError(closedMessage(state.reason, state.date));
      }
      return;
    }
    var errors = [];
    if (!state.date) errors.push({ field: "date", key: "date" });
    if (!state.time) errors.push({ field: "time", key: "time" });
    var nameRaw = document.getElementById("res-name").value;
    var phoneRaw = document.getElementById("res-phone").value;
    var emailRaw = document.getElementById("res-email").value;
    var notesRaw = document.getElementById("res-notes").value;
    var phone = phoneRaw.trim();
    if (hasDisallowedMarkup(nameRaw) || hasUrlLikeText(nameRaw)) errors.push({ field: "name", key: "name-markup" });
    else if (!isValidGuestName(nameRaw)) errors.push({ field: "name", key: "name" });
    if (!phone) errors.push({ field: "phone", key: "phone-missing" });
    else if (!isValidNanpPhone(phoneRaw)) errors.push({ field: "phone", key: "phone-invalid" });
    if (!isValidEmail(emailRaw)) errors.push({ field: "email", key: "email-invalid" });
    if (!isValidNotes(notesRaw)) errors.push({ field: "notes", key: "notes-invalid" });
    if (!turnstileToken) errors.push({ field: "verification", key: "verification-missing" });
    if (errors.length) {
      showFieldErrors(errors);
      return;
    }
    clearFieldErrors();
    sendBooking();
  });

  new MutationObserver(function () {
    if (state.reservation) renderConfirm(state.reservation);
    else {
      renderCalendar();
      renderSlots();
      renderTurnstile(false);
      renderCutoffNotice();
      refreshFieldErrors();
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  function handleHash() {
    if (location.hash === "#reserver") {
      history.replaceState(null, "", "#reservation");
      section.scrollIntoView();
    }
  }
  window.addEventListener("hashchange", handleHash);
  handleHash();
  renderTurnstile(false);
  // Blocked/closure dates (admin-set). Graceful until backend live:
  // failure just leaves the calendar as-is; Worker still enforces on POST.
  fetch("/api/blocked-dates")
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (data) {
      if (!data) return;
      var rows = data.blockedDates || data.dates || data.rows || [];
      rows.forEach(function (row) {
        var d = typeof row === "string" ? row : row && row.date;
        if (d) blockedDates[d] = (row && (row.guestMessage || row.guest_message)) || "";
      });
      if (state.date && isClosedDay(state.date) && state.party && state.party !== "5+") selectDate(nextOpenDay());
      else renderCalendar();
    })
    .catch(function () {});
  setInterval(syncCutoff, 30000);
})();
