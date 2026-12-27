(function () {
  "use strict";
  var focusSms = false;
  var latestRows = [];
  var renderedFingerprint = "";
  var knownIds = null;
  var pendingRender = false;
  var highlightIds = {};
  var pollTimer = 0;
  var loadInFlight = false;
  var queuedLoad = null;
  var toastTimer = 0;
  var lastUpdatedAt = 0;
  var reservationPollOk = true;
  var takeoutPollOk = true;
  var dataEpoch = 0;
  var statusActionInFlight = {};
  var restoreInFlight = {};
  var takeoutActionInFlight = {};
  var renderedTakeoutFingerprint = "";
  var openEmailPreviews = {};
  var pendingAllCount = null;
  var takeoutOrders = [];
  var takeoutPendingCount = 0;
  var adminMode = "reservations";
  var TAKEOUT_ADMIN_ON = !!(window.BL_CONFIG && window.BL_CONFIG.takeoutEnabled === true);
  var pendingFetchInFlight = false;
  var loginForm = document.getElementById("staff-login");
  var panel = document.getElementById("staff-panel");
  var list = document.getElementById("admin-list");
  var tableView = document.getElementById("admin-tableview");
  var viewMode = "table";
  try { viewMode = localStorage.getItem("bl-admin-view-v2") === "cards" ? "cards" : "table"; } catch (e) {}
  var empty = document.getElementById("admin-empty");
  var loginError = document.getElementById("login-error");

  function lang() { return document.documentElement.lang === "en" ? "en" : "fr"; }
  function t(fr, en) { return lang() === "en" ? en : fr; }

  function setLang(next) {
    document.documentElement.lang = next;
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-lang") === next ? "true" : "false");
    });
    try { localStorage.setItem("bl-lang", next); } catch (e) {}
    syncStatusFilter();
    syncViewToggle();
    syncKpiButtons();
    syncManualStatus();
    fillManualTimes();
    renderManualCalendar();
    if (manualTables) renderManualTables(manualTables.getSelected());
    syncAdminAria();
    syncAdminHeading();
    syncLiveState();
    if (typeof syncPushState === "function") syncPushState();
    if (typeof syncVoice === "function") syncVoice();
    if (typeof syncScan === "function") syncScan();
    if (typeof syncHistory === "function") syncHistory();
    if (typeof syncClosures === "function") syncClosures();
    if (typeof renderPendingBanner === "function") renderPendingBanner();
    if (TAKEOUT_ADMIN_ON && typeof renderTakeoutOrders === "function") renderTakeoutOrders();
    if (typeof renderScanRows === "function" && scanRows && scanRows.length) renderScanRows();
    if (!panel.hidden) load({ forceRender: true });
  }

  function syncStatusFilter() {
    var select = document.getElementById("filter-status");
    var labels = {
      "": t("Tous", "All"),
      pending: t("En attente", "Pending"),
      confirmed: t("Confirmée", "Confirmed"),
      cancelled: t("Refusée", "Declined"),
    };
    Array.prototype.forEach.call(select.options, function (option) {
      option.textContent = labels[option.value] || option.value;
    });
    var row = document.getElementById("kpi-row");
    if (row) row.setAttribute("aria-label", t("Filtrer par statut", "Filter by status"));
  }

  function syncKpiButtons() {
    var status = document.getElementById("filter-status").value;
    document.querySelectorAll(".kpi-card").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-status") === status ? "true" : "false");
    });
  }

  function setStatusFilter(value) {
    document.getElementById("filter-status").value = value;
    syncKpiButtons();
    load({ forceRender: true });
  }

  function syncManualStatus() {
    var select = document.getElementById("manual-status");
    if (!select) return;
    Array.prototype.forEach.call(select.options, function (option) {
      option.textContent = option.value === "pending" ? t("En attente", "Pending") : t("Confirmée", "Confirmed");
    });
  }

  function statusLabel(status) {
    if (status === "confirmed") return "✓ " + t("CONFIRMÉE", "CONFIRMED");
    if (status === "cancelled") return "✕ " + t("REFUSÉE", "DECLINED");
    return t("EN ATTENTE", "PENDING");
  }

  function statusClass(status) {
    if (status === "confirmed") return "is-confirmed";
    if (status === "cancelled") return "is-declined";
    return "is-pending";
  }

  function createdMs(row) {
    var ms = Date.parse(row.createdAt);
    return Number.isNaN(ms) ? 0 : ms;
  }

  function sortReservations(rows) {
    var rank = { pending: 0, confirmed: 1, cancelled: 2 };
    return rows.slice().sort(function (a, b) {
      var statusOrder = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (statusOrder) return statusOrder;
      if (a.status === "pending") return createdMs(a) - createdMs(b);
      return String(a.date).localeCompare(String(b.date))
        || String(a.time).localeCompare(String(b.time))
        || createdMs(a) - createdMs(b);
    });
  }

  function submittedLabel(row) {
    var date = new Date(row.createdAt);
    if (Number.isNaN(date.getTime())) return "";
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Toronto",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    var get = function (type) { return parts.find(function (part) { return part.type === type; }).value; };
    var month = Number(get("month"));
    var day = get("day");
    var hour = Number(get("hour"));
    var minute = get("minute");
    var manual = row.source === "manual";
    if (lang() === "fr") {
      var months = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
      return (manual ? "Ajoutée le " : "Demandée le ") + day + " " + months[month - 1] + " à " + hour + " h " + minute;
    }
    var monthsEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var suffix = hour >= 12 ? "PM" : "AM";
    var hour12 = hour % 12 || 12;
    return (manual ? "Added " : "Requested ") + monthsEn[month - 1] + " " + day + ", " + hour12 + ":" + minute + " " + suffix;
  }

  var manualCalYear = 0;
  var manualCalMonth = 0;
  var editingId = "";
  var tablePickerId = "";
  // Canonical fallback; GET /api/reservations returns the authoritative list
  // in `tables`, which replaces this when present (see load()).
  var TABLES = ["1","2","3","4","5","6","8","9","10","11","12","14","15","16","17","18","19","20","21","24","25","22","27","28","29","30"];
  var manualTables = null;
  var editCalYear = 0;
  var editCalMonth = 0;
  var MANUAL_HOLIDAYS = { "2026-12-23": true, "2026-12-24": true, "2026-12-25": true };

  var saved = "fr";
  try { saved = localStorage.getItem("bl-lang") || "fr"; } catch (e) {}
  if (saved !== "en") saved = "fr";
  setLang(saved);
  document.querySelectorAll("[data-lang]").forEach(function (btn) {
    btn.addEventListener("click", function () { setLang(btn.getAttribute("data-lang")); });
  });
  syncAdminAria();
  var viewCardsBtn = document.getElementById("view-cards");
  var viewTableBtn = document.getElementById("view-table");
  if (viewCardsBtn) viewCardsBtn.addEventListener("click", function () { setViewMode("cards"); });
  if (viewTableBtn) viewTableBtn.addEventListener("click", function () { setViewMode("table"); });
  syncViewToggle();

  function formatTime(hhmm) {
    if (typeof hhmm !== "string") return "";
    var match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
    if (!match) return "";
    var h = Number(match[1]);
    return (h % 12 || 12) + ":" + match[2];
  }

  function formatSmsDate(dateStr) {
    if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || "";
    var bits = dateStr.split("-").map(Number);
    var day = weekdayIndex(dateStr);
    if (lang() === "fr") {
      var wd = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
      var mo = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
      return wd[day] + " " + bits[2] + " " + mo[bits[1] - 1];
    }
    var wdEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var moEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return wdEn[day] + ", " + moEn[bits[1] - 1] + " " + bits[2];
  }

  function formatDateShort(dateStr) {
    if (!dateStr || dateStr.length < 10) return dateStr || "";
    var bits = dateStr.split("-").map(Number);
    var day = weekdayIndex(dateStr);
    if (lang() === "fr") {
      var wd = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
      var mo = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
      return wd[day] + " " + bits[2] + " " + mo[bits[1] - 1];
    }
    var wdEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var moEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return wdEn[day] + " " + moEn[bits[1] - 1] + " " + bits[2];
  }

  function formatOrderDate(dateStr) {
    if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
    var bits = dateStr.split("-").map(Number);
    var day = weekdayIndex(dateStr);
    if (lang() === "fr") {
      var wd = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
      var mo = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
      return wd[day] + " " + bits[2] + " " + mo[bits[1] - 1];
    }
    var wdEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var moEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return wdEn[day] + ", " + moEn[bits[1] - 1] + " " + bits[2];
  }

  function torontoDateTimeParts(iso) {
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    var parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date);
    var get = function (type) { return (parts.find(function (part) { return part.type === type; }) || {}).value || ""; };
    return { date: get("year") + "-" + get("month") + "-" + get("day"), time: get("hour") + ":" + get("minute") };
  }

  function formatOrderStamp(iso) {
    if (!iso) return "";
    var parts = torontoDateTimeParts(iso);
    if (!parts) return "";
    var dateLabel = formatOrderDate(parts.date);
    var timeLabel = formatTime(parts.time);
    return [dateLabel, timeLabel].filter(Boolean).join(" · ");
  }

  function formatPickupWhen(dateStr, timeStr) {
    return [formatOrderDate(dateStr), formatTime(timeStr)].filter(Boolean).join(" · ");
  }

  function syncAdminHeading() {
    var orders = adminMode === "orders";
    var heading = document.querySelector("h1.section-title");
    if (heading) {
      var fr = heading.querySelector('[data-l="fr"]');
      var en = heading.querySelector('[data-l="en"]');
      if (fr) fr.textContent = orders ? "Commandes" : "Réservations";
      if (en) en.textContent = orders ? "Orders" : "Reservations";
    }
    document.title = (orders ? t("Commandes", "Orders") : t("Réservations", "Reservations")) + " — Bali Lotus";
  }

  function torontoToday() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
  }

  function weekdayIndex(dateStr) {
    var bits = dateStr.split("-").map(Number);
    return new Date(Date.UTC(bits[0], bits[1] - 1, bits[2], 17)).getUTCDay();
  }

  function isManualClosedDay(dateStr) {
    if (!dateStr || dateStr < torontoToday()) return true;
    if (MANUAL_HOLIDAYS[dateStr]) return true;
    var day = weekdayIndex(dateStr);
    return day === 1 || day === 2;
  }

  function nextOpenManualDay(fromDate) {
    var date = fromDate && fromDate > torontoToday() ? fromDate : torontoToday();
    for (var i = 0; i < 62; i++) {
      if (!isManualClosedDay(date)) return date;
      date = addDays(date, 1);
    }
    return torontoToday();
  }

  function addDays(dateStr, days) {
    var bits = dateStr.split("-").map(Number);
    var date = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2] + days, 17));
    return date.toISOString().slice(0, 10);
  }

  /*NEXT-OPEN-DAY-BEGIN*/
  // Restaurant closed Monday/Tuesday: middle date button jumps to the next
  // open day. Label is Demain/Tomorrow when that is literally tomorrow,
  // otherwise the weekday name (e.g. Sunday -> Mercredi/Wednesday).
  function nextOpenDay(todayStr) {
    var date = addDays(todayStr, 1);
    while (weekdayIndex(date) === 1 || weekdayIndex(date) === 2) date = addDays(date, 1);
    return date;
  }

  function nextOpenDayInfo(todayStr) {
    var date = nextOpenDay(todayStr);
    if (date === addDays(todayStr, 1)) return { date: date, fr: "Demain", en: "Tomorrow" };
    var fr = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
    var en = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    var day = weekdayIndex(date);
    return { date: date, fr: fr[day], en: en[day] };
  }
  /*NEXT-OPEN-DAY-END*/

  function syncDateButtons() {
    var value = document.getElementById("filter-date").value;
    var today = torontoToday();
    var next = nextOpenDayInfo(today);
    var nextBtn = document.getElementById("date-tomorrow");
    nextBtn.querySelector('[data-l="fr"]').textContent = next.fr;
    nextBtn.querySelector('[data-l="en"]').textContent = next.en;
    document.getElementById("date-today").setAttribute("aria-pressed", value === today ? "true" : "false");
    nextBtn.setAttribute("aria-pressed", value === next.date ? "true" : "false");
    document.getElementById("date-all").setAttribute("aria-pressed", value ? "false" : "true");
  }

  function setDateFilter(value) {
    document.getElementById("filter-date").value = value;
    syncDateButtons();
    knownIds = null;
    load({ forceRender: true });
  }

  function emptyBucket() {
    return { guests: 0, count: 0 };
  }

  function addToBucket(bucket, row) {
    bucket.guests += Number(row.partySize) || 0;
    bucket.count += 1;
  }

  function statusBucket(row) {
    if (row.status === "confirmed") return "confirmed";
    if (row.status === "cancelled") return "declined";
    return "pending";
  }

  function renderSummary(rows) {
    var totals = { confirmed: emptyBucket(), pending: emptyBucket(), declined: emptyBucket() };
    rows.forEach(function (row) { addToBucket(totals[statusBucket(row)], row); });
    ["confirmed", "pending", "declined"].forEach(function (key) {
      document.getElementById("kpi-" + key + "-guests").textContent = String(totals[key].guests);
      document.getElementById("kpi-" + key + "-count").textContent = String(totals[key].count);
    });
  }

  function phoneDigits(phone) {
    var value = String(phone || "").replace(/\D/g, "");
    if (value.length === 11 && value.charAt(0) === "1") value = value.slice(1);
    return value;
  }

  function formatPhone(phone) {
    var value = phoneDigits(phone);
    if (value.length !== 10) return String(phone || "");
    return value.slice(0, 3) + " " + value.slice(3, 6) + "-" + value.slice(6);
  }

  function formatPhoneGroups(digits) {
    var head = digits.slice(0, 10);
    var extra = digits.slice(10);
    var out = head;
    if (head.length > 3 && head.length <= 6) out = head.slice(0, 3) + " " + head.slice(3);
    else if (head.length > 6) out = head.slice(0, 3) + " " + head.slice(3, 6) + "-" + head.slice(6);
    return out + extra;
  }

  function formatManualPhone() {
    var input = document.getElementById("manual-phone");
    var all = input.value.replace(/\D/g, "");
    if (all.length === 11 && all.charAt(0) === "1") all = all.slice(1);
    input.value = formatPhoneGroups(all);
  }

  function fillManualTimes() {
    var select = document.getElementById("manual-time");
    var current = select.value || "17:00";
    select.innerHTML = "";
    for (var minutes = 17 * 60; minutes <= 20 * 60; minutes += 15) {
      var hh = String(Math.floor(minutes / 60)).padStart(2, "0");
      var mm = String(minutes % 60).padStart(2, "0");
      var value = hh + ":" + mm;
      var option = document.createElement("option");
      option.value = value;
      option.textContent = formatTime(value);
      select.appendChild(option);
    }
    select.value = current;
    if (!select.value) select.value = "17:00";
  }

  function renderManualCalendar() {
    var calendar = document.getElementById("manual-calendar");
    if (!calendar) return;
    var selected = document.getElementById("manual-date").value;
    if (!manualCalYear) {
      var seed = (selected || nextOpenManualDay()).split("-").map(Number);
      manualCalYear = seed[0];
      manualCalMonth = seed[1] - 1;
    }
    var today = torontoToday();
    var first = new Date(Date.UTC(manualCalYear, manualCalMonth, 1, 17));
    var startPad = (first.getUTCDay() + 6) % 7;
    var daysInMonth = new Date(Date.UTC(manualCalYear, manualCalMonth + 1, 0, 17)).getUTCDate();
    var weekdays = lang() === "fr" ? ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var todayBits = today.split("-").map(Number);
    var atFirstMonth = manualCalYear < todayBits[0] || (manualCalYear === todayBits[0] && manualCalMonth <= todayBits[1] - 1);
    calendar.innerHTML = "";
    var head = document.createElement("div");
    head.className = "cal-head";
    var prev = document.createElement("button");
    prev.type = "button";
    prev.className = "cal-nav";
    prev.textContent = "‹";
    prev.setAttribute("aria-label", t("Mois précédent", "Previous month"));
    prev.disabled = atFirstMonth;
    prev.addEventListener("click", function () {
      manualCalMonth -= 1;
      if (manualCalMonth < 0) { manualCalMonth = 11; manualCalYear -= 1; }
      renderManualCalendar();
    });
    var title = document.createElement("p");
    title.className = "cal-title";
    title.textContent = new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA", {
      month: "long", year: "numeric", timeZone: "UTC",
    }).format(new Date(Date.UTC(manualCalYear, manualCalMonth, 1)));
    var next = document.createElement("button");
    next.type = "button";
    next.className = "cal-nav";
    next.textContent = "›";
    next.setAttribute("aria-label", t("Mois suivant", "Next month"));
    next.addEventListener("click", function () {
      manualCalMonth += 1;
      if (manualCalMonth > 11) { manualCalMonth = 0; manualCalYear += 1; }
      renderManualCalendar();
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
      var dateStr = manualCalYear + "-" + String(manualCalMonth + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day";
      btn.textContent = String(day);
      btn.setAttribute("data-date", dateStr);
      if (isManualClosedDay(dateStr)) {
        btn.disabled = true;
        btn.classList.add("is-closed");
        btn.setAttribute("aria-disabled", "true");
      } else if (typeof isBlockedDate === "function" && isBlockedDate(dateStr)) {
        // Blocked for online bookings; staff may still book manually.
        btn.classList.add("is-blocked");
        btn.title = t("Date bloquée en ligne — réservation manuelle possible", "Blocked online — manual reservation still possible");
      }
      btn.setAttribute("aria-pressed", selected === dateStr ? "true" : "false");
      btn.addEventListener("click", function (event) {
        var dateStr = event.currentTarget.getAttribute("data-date");
        if (isManualClosedDay(dateStr)) return;
        document.getElementById("manual-date").value = dateStr;
        renderManualCalendar();
      });
      grid.appendChild(btn);
    }
    calendar.appendChild(head);
    calendar.appendChild(week);
    calendar.appendChild(grid);
    if (typeof syncManualBlockedWarn === "function") syncManualBlockedWarn();
  }

  function openManualForm() {
    var form = document.getElementById("manual-form");
    var filterDate = document.getElementById("filter-date").value;
    var preferred = filterDate || torontoToday();
    document.getElementById("manual-date").value = isManualClosedDay(preferred) ? nextOpenManualDay(preferred) : preferred;
    var bits = document.getElementById("manual-date").value.split("-").map(Number);
    manualCalYear = bits[0];
    manualCalMonth = bits[1] - 1;
    fillManualTimes();
    renderManualCalendar();
    document.getElementById("manual-party").value = "2";
    document.getElementById("manual-name").value = "";
    document.getElementById("manual-phone").value = "";
    document.getElementById("manual-notes").value = "";
    document.getElementById("manual-status").value = "confirmed";
    document.getElementById("manual-error").hidden = true;
    document.getElementById("voice-transcript").hidden = true;
    document.getElementById("voice-panel").hidden = true;
    if (typeof syncVoice === "function") syncVoice();
    renderManualTables([]);
    syncManualStatus();
    form.hidden = false;
    // Scroll to form top so Dicter stays visible; do not autofocus an input
    // (mobile browsers scroll past Dicter and open the keyboard).
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function closeManualForm() {
    if (typeof cancelVoice === "function") cancelVoice();
    document.getElementById("manual-form").hidden = true;
    document.getElementById("manual-error").hidden = true;
    flushDeferredRender();
  }


  /*VOICE-PARSER-START*/
  // Pure transcript parser (FR+EN), no DOM: unit-tested by extracting this block.
  function parseVoiceReservation(text, opts) {
    opts = opts || {};
    var tables = opts.tables || [];
    var today = opts.today || "";
    var raw = String(text || "").trim();
    var out = { name: "", date: "", time: "", partySize: 0, phone: "", tables: [], notes: "", transcript: raw };
    if (!raw) return out;
    var accent = {"à":"a","á":"a","â":"a","ä":"a","è":"e","é":"e","ê":"e","ë":"e","î":"i","ï":"i","ô":"o","ö":"o","ù":"u","ú":"u","û":"u","ü":"u","ç":"c","ÿ":"y","ñ":"n"};
    var s = raw.toLowerCase().split("").map(function (c) { return accent[c] || c; }).join("");
    function blank(m) { s = s.slice(0, m.index) + " ".repeat(m[0].length) + s.slice(m.index + m[0].length); }
    function addDays(iso, n) {
      var b = iso.split("-").map(Number);
      var d = new Date(Date.UTC(b[0], b[1] - 1, b[2] + n));
      return d.toISOString().slice(0, 10);
    }
    var words = {zero:0,un:1,une:1,deux:2,trois:3,quatre:4,cinq:5,six:6,sept:7,huit:8,neuf:9,dix:10,onze:11,douze:12,treize:13,quatorze:14,quinze:15,seize:16,"dix-sept":17,"dix-huit":18,"dix-neuf":19,vingt:20,trente:30,one:1,two:2,three:3,four:4,five:5,six_:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,twenty:20,thirty:30};
    function num(v) {
      v = String(v).trim().toLowerCase();
      if (/^\d+$/.test(v)) return Number(v);
      var parts = v.split(/[\s\-]+/).filter(function (x) { return x && x !== "et"; });
      if (parts[0] === "vingt" && parts.length > 1) return 20 + (words[parts[1]] || 0);
      if (parts[0] === "trente" && parts.length > 1) return 30 + (words[parts[1]] || 0);
      return words[v] || words[v + "_"] || 0;
    }
    var numPat = "(vingt\\s+et\\s+(?:un|une)|vingt[\\s\\-](?:deux|trois|quatre|cinq|six|sept|huit|neuf)|trente|\\d{1,2}|dix-sept|dix-huit|dix-neuf|quatorze|quinze|seize|treize|douze|onze|quatre|trois|deux|cinq|sept|huit|neuf|vingt|dix|une|un|thirty|twenty|twelve|eleven|seven|eight|three|four|five|nine|ten|two|one|six)";
    var m;
    // Notes: everything after "note:" / "notes"
    m = s.match(/\bnotes?\s*[:\-]?\s+(.+)$/);
    if (m) { out.notes = raw.slice(m.index + m[0].length - m[1].length).trim(); blank(m); }
    // Phone: grouped or spaced digits, 10 digits (optional leading 1)
    m = s.match(/(?:\+?1[\s.\-]?)?(?:\(?\d{3}\)?[\s.\-]?)\d{3}[\s.\-]?\d{4}\b/) ||
        s.match(/(?:\d[\s.\-]){9}\d\b/);
    if (m) {
      var digits = m[0].replace(/\D/g, "");
      if (digits.length === 11 && digits.charAt(0) === "1") digits = digits.slice(1);
      if (digits.length === 10) { out.phone = digits; blank(m); }
    }
    // Phone spoken digit by digit: "quatre un huit cinq cinq cinq ..."
    if (!out.phone) {
      m = s.match(/(?:\b(?:telephone|phone)\s+)?((?:zero|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|\d)(?:[\s\-]+(?:zero|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|\d)){9})\b/);
      if (m) {
        out.phone = m[1].split(/[\s\-]+/).map(function (tok) { return /^\d$/.test(tok) ? tok : String(words[tok]); }).join("");
        blank(m);
      }
    }
    // Tables: "table 12", "tables 4 et 5", "table douze"
    var tableItem = numPat + "\\s*([ab])?";
    m = s.match(new RegExp("\\btables?\\s+(" + tableItem + "(?:\\s*(?:,|et|and|\\+)\\s*" + tableItem + ")*)"));
    if (m) {
      var itemRe = new RegExp(tableItem, "g");
      var im;
      while ((im = itemRe.exec(m[1])) !== null) {
        var id = String(num(im[1])) + (im[2] || "");
        if (tables.indexOf(id) !== -1 && out.tables.indexOf(id) === -1) out.tables.push(id);
        if (itemRe.lastIndex === im.index) itemRe.lastIndex++;
      }
      out.tables.sort(function (a, b) { return tables.indexOf(a) - tables.indexOf(b); });
      blank(m);
    }
    // Date
    var months = {janvier:1,january:1,fevrier:2,february:2,mars:3,march:3,avril:4,april:4,mai:5,may:5,juin:6,june:6,juillet:7,july:7,aout:8,august:8,septembre:9,september:9,octobre:10,october:10,novembre:11,november:11,decembre:12,december:12};
    var monthPat = Object.keys(months).join("|");
    if (today) {
      if (/\bapres[-\s]demain\b/.test(s)) { out.date = addDays(today, 2); }
      else if (/\b(demain|tomorrow)\b/.test(s)) { out.date = addDays(today, 1); }
      else if (/\b(aujourd'?hui|today|ce soir|tonight)\b/.test(s)) { out.date = today; }
      else if ((m = s.match(new RegExp("\\b(\\d{1,2})(?:er)?\\s+(" + monthPat + ")\\b"))) ||
               (m = s.match(new RegExp("\\b(" + monthPat + ")\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b")))) {
        var day = /^\d/.test(m[1]) ? Number(m[1]) : Number(m[2]);
        var mon = months[/^\d/.test(m[1]) ? m[2] : m[1]];
        var year = Number(today.slice(0, 4));
        var iso = year + "-" + String(mon).padStart(2, "0") + "-" + String(day).padStart(2, "0");
        if (iso < today) iso = (year + 1) + iso.slice(4);
        out.date = iso; blank(m);
      } else {
        var weekdays = {dimanche:0,sunday:0,lundi:1,monday:1,mardi:2,tuesday:2,mercredi:3,wednesday:3,jeudi:4,thursday:4,vendredi:5,friday:5,samedi:6,saturday:6};
        m = s.match(new RegExp("\\b(?:next\\s+)?(" + Object.keys(weekdays).join("|") + ")(\\s+prochaine?)?\\b"));
        if (m) {
          var tb = today.split("-").map(Number);
          var dow = new Date(Date.UTC(tb[0], tb[1] - 1, tb[2])).getUTCDay();
          var delta = (weekdays[m[1]] - dow + 7) % 7;
          if ((m[2] || /^next\s/.test(m[0])) && delta === 0) delta = 7; // "samedi prochain" on a Saturday = next week
          out.date = addDays(today, delta);
          blank(m);
        }
      }
      // Length-preserving blank so offsets in s still line up with raw.
      s = s.replace(/\b(aujourd'?hui|today|ce soir|tonight|demain|tomorrow|apres[-\s]demain)\b/g, function (mm) { return " ".repeat(mm.length); });
    }
    // Party size
    m = s.match(new RegExp("\\b" + numPat + "\\s*(?:personnes?|people|persons?|guests?|pers\\.?|convives?)\\b")) ||
        s.match(new RegExp("\\b(?:pour|for|party of|groupe de)\\s+" + numPat + "\\b(?!\\s*(?:h\\b|heures?\\b|:|am|pm))"));
    if (m) { var p = num(m[1]); if (p >= 1 && p <= 30) out.partySize = p; blank(m); }
    // Time: 19h, 19 h 30, dix-neuf heures trente, sept heures et demie,
    // six heures du soir, huit heures moins quart, 7pm, 7:30, 19:30
    m = s.match(new RegExp("\\b" + numPat + "\\s*(?:h|heures?)\\s*(et\\s+demie?|et\\s+quart|moins\\s+quart|moins\\s+vingt|moins\\s+dix|quarante[\\s\\-]cinq|trente|quinze|vingt|\\d{2})?\\b(\\s+du\\s+soir)?")) ||
        s.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/) ||
        s.match(/\b(\d{1,2})\s*(am|pm)\b/);
    if (m) {
      var hour = num(m[1]);
      var minWord = (m[2] || "").toLowerCase().replace(/[\s\-]+/g, " ");
      var minMap = {"et demie":30,"et demi":30,"et quart":15,"trente":30,"quinze":15,"vingt":20,"quarante cinq":45};
      var min = /^\d{2}$/.test(minWord) ? Number(minWord) : (minMap[minWord] || 0);
      if (minWord.indexOf("moins") === 0) { // "huit heures moins quart" = 19:45
        min = 60 - (minWord === "moins quart" ? 15 : minWord === "moins vingt" ? 20 : 10);
        hour -= 1;
      }
      var ap = ((m[3] || m[2] || "").toLowerCase() === "am" || (m[3] || m[2] || "").toLowerCase() === "pm") ? (m[3] || m[2]).toLowerCase() : "";
      if (ap === "pm" && hour < 12) hour += 12;
      else if (ap === "am" && hour === 12) hour = 0;
      else if (!ap && hour >= 5 && hour <= 11) hour += 12; // dinner service (incl. "du soir")
      if (hour >= 0 && hour <= 23 && min <= 59) {
        out.time = String(hour).padStart(2, "0") + ":" + String(min).padStart(2, "0");
      }
      blank(m);
    }
    // Name: speech recognition returns lowercase, so don't rely on capitals.
    // Explicit markers first ("au nom de X", "c'est X", "nom: X", "pour X"),
    // else whatever alphabetic words remain once parsed fields/filler are gone.
    var filler = {reservation:1,reservations:1,pour:1,for:1,table:1,tables:1,note:1,notes:1,personne:1,personnes:1,people:1,person:1,persons:1,guest:1,guests:1,convive:1,convives:1,pers:1,a:1,at:1,le:1,la:1,les:1,the:1,de:1,du:1,des:1,et:1,and:1,ce:1,soir:1,tonight:1,today:1,tomorrow:1,demain:1,telephone:1,phone:1,heure:1,heures:1,h:1,am:1,pm:1,nom:1,name:1,est:1,is:1,je:1,veux:1,voudrais:1,aimerais:1,bonjour:1,merci:1,svp:1,please:1,groupe:1,party:1,of:1,au:1,aux:1,en:1,sur:1,prochain:1,prochaine:1,next:1,quart:1,demie:1,demi:1,moins:1,zero:1,trente:1,dimanche:1,lundi:1,mardi:2,mercredi:1,jeudi:1,vendredi:1,samedi:1,sunday:1,monday:1,tuesday:1,wednesday:1,thursday:1,friday:1,saturday:1,janvier:1,fevrier:1,mars:1,avril:1,mai:1,juin:1,juillet:1,aout:1,septembre:1,octobre:1,novembre:1,decembre:1,january:1,february:1,march:1,april:1,may:1,june:1,july:1,august:1,september:1,october:1,november:1,december:1};
    function isFiller(w) {
      return !!filler[w] || !!words[w] || /^aujourd/.test(w) || /^apres/.test(w) || /\d/.test(w);
    }
    function titleCase(w) {
      return w.split("-").map(function (part) {
        return part.split("'").map(function (p) {
          return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p;
        }).join("'");
      }).join("-");
    }
    // Common QC surname mis-hearings; applied to the last name token only.
    // Ambiguous ones (gagnant, boulanger, roi) need a first name before them.
    var surnames = {tremble:"Tremblay",trembler:"Tremblay",tremblay:"Tremblay",gagnon:"Gagnon",cote:"Côté",coter:"Côté",cotes:"Côté",roy:"Roy",bouchard:"Bouchard",fortin:"Fortin",ouellette:"Ouellette",ouellet:"Ouellette",pelletier:"Pelletier",belanger:"Bélanger",morin:"Morin",lavoie:"Lavoie",bergeron:"Bergeron",proulx:"Proulx",prou:"Proulx",proux:"Proulx",simard:"Simard",couture:"Couture",grenier:"Grenier",thibault:"Thibault",tibault:"Thibault",thibeault:"Thibault",charbonneau:"Charbonneau"};
    var surnamesAmbiguous = {gagnant:"Gagnon",boulanger:"Bélanger",roi:"Roy"};
    function nameFrom(str) {
      var parts = String(str).replace(/[,.;:!?()]+/g, " ").trim().split(/\s+/).filter(Boolean);
      var kept = [], keptLow = [];
      for (var i = 0; i < parts.length && kept.length < 3; i++) {
        var low = parts[i].toLowerCase().split("").map(function (c) { return accent[c] || c; }).join("");
        if (!/^[a-z][a-z'\-]*$/.test(low) || isFiller(low)) break;
        kept.push(titleCase(parts[i])); keptLow.push(low);
      }
      if (kept.length) {
        var last = keptLow[keptLow.length - 1];
        if (surnames[last]) kept[kept.length - 1] = surnames[last];
        else if (kept.length >= 2 && surnamesAmbiguous[last]) kept[kept.length - 1] = surnamesAmbiguous[last];
      }
      return kept.join(" ");
    }
    m = s.match(/\b(?:au nom de|nom\s*[:\-]|c'est|name is|name\s*[:\-]|pour|for)\s+([a-z][a-z'\-]*(?:\s+[a-z][a-z'\-]*){0,2})/);
    if (m) out.name = nameFrom(raw.slice(m.index + m[0].length - m[1].length, m.index + m[0].length));
    if (!out.name) {
      // Leftover words: skip leading filler, take first 1-3 alphabetic words.
      // Token offsets in s match raw (blanking is length-preserving), so the
      // name keeps its original accents even when the date is said first:
      // "demain, marcel dionne, 19 h, 4 personnes, table 12".
      var tokenRe = /[^\s,.;:!?()]+/g;
      var tokens = [], tm;
      while ((tm = tokenRe.exec(s)) !== null) tokens.push({ text: tm[0], index: tm.index });
      var start = 0;
      while (start < tokens.length && (isFiller(tokens[start].text) || !/^[a-z][a-z'\-]*$/.test(tokens[start].text))) start++;
      if (start < tokens.length) {
        out.name = nameFrom(tokens.slice(start).map(function (tk) {
          return raw.slice(tk.index, tk.index + tk.text.length);
        }).join(" "));
      }
    }
    return out;
  }
  /*VOICE-PARSER-END*/
  if (typeof window !== "undefined") window.__blParseVoice = parseVoiceReservation;

  var voiceRec = null;
  var voiceListening = false;
  function voiceSupported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
  function syncVoice() {
    var btn = document.getElementById("voice-dictate");
    var hint = document.getElementById("voice-hint");
    if (!btn) return;
    if (!voiceSupported()) {
      btn.disabled = true;
      hint.hidden = false;
      hint.textContent = t("🎙️ Dictée non supportée par ce navigateur. Essayez Chrome ou Safari récent.",
        "🎙️ Dictation isn't supported in this browser. Try recent Chrome or Safari.");
    } else if (!voiceListening) {
      btn.disabled = false;
      hint.hidden = true;
    }
  }
  function voiceMessage(msg) {
    var hint = document.getElementById("voice-hint");
    hint.hidden = false;
    hint.textContent = msg;
  }
  function markFilled(el) {
    if (!el) return;
    el.classList.add("voice-filled");
    var clear = function () { el.classList.remove("voice-filled"); };
    el.addEventListener("input", clear, { once: true });
    el.addEventListener("change", clear, { once: true });
    el.addEventListener("click", clear, { once: true });
  }
  function applyVoiceResult(parsed) {
    document.getElementById("manual-form").hidden = false;
    var transcript = document.getElementById("voice-transcript");
    transcript.hidden = false;
    transcript.textContent = "🎙️ « " + parsed.transcript + " » — " +
      t("vérifiez les champs surlignés, puis Enregistrer. Rien n'est enregistré automatiquement.",
        "check the highlighted fields, then Save. Nothing is saved automatically.");
    if (parsed.name) { var n = document.getElementById("manual-name"); n.value = parsed.name; markFilled(n); }
    if (parsed.date) {
      document.getElementById("manual-date").value = parsed.date;
      var bits = parsed.date.split("-").map(Number);
      manualCalYear = bits[0]; manualCalMonth = bits[1] - 1;
      renderManualCalendar();
      markFilled(document.getElementById("manual-calendar"));
    }
    if (parsed.time) {
      var sel = document.getElementById("manual-time");
      var mins = Number(parsed.time.slice(0, 2)) * 60 + Number(parsed.time.slice(3));
      mins = Math.max(17 * 60, Math.min(20 * 60, Math.round(mins / 15) * 15));
      sel.value = String(Math.floor(mins / 60)).padStart(2, "0") + ":" + String(mins % 60).padStart(2, "0");
      markFilled(sel);
    }
    if (parsed.partySize) { var p = document.getElementById("manual-party"); p.value = String(parsed.partySize); markFilled(p); }
    if (parsed.phone) {
      var ph = document.getElementById("manual-phone");
      ph.value = parsed.phone; formatManualPhone(); markFilled(ph);
    }
    if (parsed.notes) { var nt = document.getElementById("manual-notes"); nt.value = parsed.notes; markFilled(nt); }
    if (parsed.tables.length) { renderManualTables(parsed.tables); markFilled(document.getElementById("manual-tables")); }
    document.getElementById("manual-form").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  var voiceSession = null;
  function voiceJoin(a, b) {
    a = (a || "").trim(); b = (b || "").trim();
    return a && b ? a + " " + b : a || b;
  }
  function voiceText(s) { return voiceJoin(voiceJoin(s.baseText, s.recFinal), s.interim); }
  function clearVoiceTimers(s) {
    if (s.silenceTimer) clearTimeout(s.silenceTimer);
    if (s.maxTimer) clearTimeout(s.maxTimer);
    if (s.restartTimer) clearTimeout(s.restartTimer);
    if (s.stopTimer) clearTimeout(s.stopTimer);
    s.silenceTimer = s.maxTimer = s.restartTimer = s.stopTimer = null;
  }
  function finishVoice(s, apply) {
    if (!s || s.finished) return;
    s.finished = true;
    clearVoiceTimers(s);
    if (voiceSession === s) voiceSession = null;
    voiceRec = null;
    voiceListening = false;
    var btn = document.getElementById("voice-dictate");
    btn.classList.remove("is-listening");
    btn.setAttribute("aria-pressed", "false");
    document.getElementById("voice-panel").hidden = true;
    var text = voiceText(s);
    if (apply && text) {
      applyVoiceResult(parseVoiceReservation(text, { today: torontoToday(), tables: TABLES }));
    } else if (apply && !s.fatal) {
      voiceMessage(t("🎙️ Rien entendu. Touchez Dicter et parlez près du micro.",
        "🎙️ Nothing heard. Tap Dictate and speak close to the microphone."));
    }
    btn.disabled = false;
  }
  function stopVoice() {
    var s = voiceSession;
    if (!s) return;
    s.userStop = true;
    if (s.silenceTimer) clearTimeout(s.silenceTimer);
    if (s.maxTimer) clearTimeout(s.maxTimer);
    if (s.restartTimer) clearTimeout(s.restartTimer);
    if (s.running && s.rec) {
      try { s.rec.stop(); } catch (e) { finishVoice(s, true); return; }
      // Some browsers never fire onend after stop(); don't hang.
      s.stopTimer = setTimeout(function () { finishVoice(s, true); }, 900);
    } else {
      finishVoice(s, true);
    }
  }
  function cancelVoice() {
    var s = voiceSession;
    if (!s) return;
    s.cancelled = true;
    clearVoiceTimers(s);
    if (s.rec) { try { s.rec.abort(); } catch (e) {} }
    finishVoice(s, false);
  }
  function armSilenceTimer(s) {
    if (s.silenceTimer) clearTimeout(s.silenceTimer);
    // 5s of silence after last speech finalizes; before any speech give 9s to start talking.
    var wait = voiceText(s) ? 5000 : 9000;
    s.silenceTimer = setTimeout(function () {
      if (s.finished || s.userStop || s.cancelled) return;
      stopVoice();
    }, wait);
  }
  function launchVoiceRec(s) {
    if (s.finished || s.userStop || s.cancelled) return;
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = new Rec();
    s.rec = rec;
    voiceRec = rec;
    s.recFinal = "";
    s.interim = "";
    rec.lang = lang() === "en" ? "en-CA" : "fr-CA";
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    rec.onstart = function () { s.running = true; };
    rec.onresult = function (event) {
      if (s.finished) return;
      var interim = "";
      var finals = [];
      for (var i = 0; i < event.results.length; i++) {
        // continuous results are cumulative per recognition session; rebuild each time
        if (event.results[i].isFinal) finals.push(event.results[i][0].transcript.trim());
        else interim += event.results[i][0].transcript;
      }
      s.recFinal = finals.filter(Boolean).join(" ");
      s.interim = interim.trim();
      var text = voiceText(s);
      if (text) {
        s.lastSpeechAt = Date.now();
        document.getElementById("voice-live").textContent = text;
        armSilenceTimer(s);
      }
    };
    rec.onerror = function (event) {
      if (s.finished || s.cancelled) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        s.fatal = true;
        voiceMessage(t("🎙️ Micro refusé. Autorisez le micro pour ce site dans les réglages du navigateur, puis réessayez.",
          "🎙️ Microphone blocked. Allow microphone access for this site in browser settings, then try again."));
        finishVoice(s, false);
      } else if (event.error === "audio-capture") {
        s.fatal = true;
        voiceMessage(t("🎙️ Aucun micro détecté. Vérifiez le micro, puis réessayez.",
          "🎙️ No microphone found. Check the microphone, then try again."));
        finishVoice(s, false);
      }
      // no-speech / network / aborted: onend decides whether to restart.
    };
    rec.onend = function () {
      s.running = false;
      if (s.finished) return;
      // Preserve anything heard, including a not-yet-final interim, across restarts.
      s.baseText = voiceText(s);
      s.recFinal = "";
      s.interim = "";
      if (s.cancelled || s.fatal) { finishVoice(s, false); return; }
      if (s.userStop) { finishVoice(s, true); return; }
      var elapsed = Date.now() - s.startedAt;
      var silence = Date.now() - s.lastSpeechAt;
      if (elapsed >= 30000) { finishVoice(s, true); return; }
      if (s.baseText && silence >= 5000) { finishVoice(s, true); return; }
      if (!s.baseText && elapsed >= 9000) { finishVoice(s, true); return; }
      // Browser ended the session at a pause: restart and keep listening.
      s.restarts++;
      if (s.restarts > 25) { finishVoice(s, true); return; }
      s.restartTimer = setTimeout(function () {
        try { launchVoiceRec(s); } catch (e) { finishVoice(s, true); }
      }, 250);
    };
    rec.start();
  }
  function startVoice() {
    if (voiceSession) { stopVoice(); return; }
    if (!voiceSupported()) { syncVoice(); return; }
    var btn = document.getElementById("voice-dictate");
    var panelEl = document.getElementById("voice-panel");
    var live = document.getElementById("voice-live");
    var status = document.getElementById("voice-status");
    var s = {
      rec: null, running: false, finished: false, userStop: false, cancelled: false,
      fatal: false, baseText: "", recFinal: "", interim: "",
      startedAt: Date.now(), lastSpeechAt: Date.now(), restarts: 0,
      silenceTimer: null, maxTimer: null, restartTimer: null, stopTimer: null
    };
    voiceSession = s;
    voiceListening = true;
    btn.classList.add("is-listening");
    btn.setAttribute("aria-pressed", "true");
    panelEl.hidden = false;
    live.textContent = "";
    status.textContent = t("🎙️ Écoute… dites date, nom, heure, personnes, table, puis touchez Arrêter quand terminé. Ex. : « Demain, Marcel Dionne, 19 h, 4 personnes, table 12 »",
      "🎙️ Listening… say date, name, time, party size, table, then tap Stop when done. E.g. \"Tomorrow, John Smith, 7pm, 4 people, table 12\"");
    armSilenceTimer(s);
    s.maxTimer = setTimeout(function () { stopVoice(); }, 30000);
    try { launchVoiceRec(s); } catch (e) {
      s.fatal = true;
      voiceMessage(t("🎙️ Impossible de démarrer la dictée. Réessayez.",
        "🎙️ Couldn't start dictation. Please try again."));
      finishVoice(s, false);
    }
  }

  function showManualError(message) {
    var error = document.getElementById("manual-error");
    error.hidden = !message;
    error.textContent = message || "";
  }

  function smsBody(row) {
    var when = formatSmsDate(row.date);
    var time = formatTime(row.time);
    if (row.status === "cancelled") {
      return lang() === "fr"
        ? "Bonjour " + row.name + ", votre demande de réservation au Restaurant Bali-Lotus pour le " + when + " à " + time + " a dû être refusée car nous n'avons plus de table disponible à cette heure. N'hésitez pas à nous appeler au 418 656-6667 pour trouver un autre moment."
        : "Hi " + row.name + ", your reservation request at Restaurant Bali-Lotus for " + when + " at " + time + " had to be declined because we no longer have a table available at that time. Please feel free to call us at 418 656-6667 to find another time.";
    }
    return lang() === "fr"
      ? "Bonjour " + row.name + ", votre réservation Bali Lotus " + row.confirmationCode + " est acceptée pour le " + when + " à " + time + ", " + row.partySize + " personne(s)."
      : "Hello " + row.name + ", your Bali Lotus reservation " + row.confirmationCode + " is accepted for " + when + " at " + time + ", party of " + row.partySize + ".";
  }

  function smsHref(row) {
    var digits = phoneDigits(row.phone);
    var body = encodeURIComponent(smsBody(row));
    var ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return "sms:+1" + digits + (ios ? "&body=" : "?body=") + body;
  }

  function isMobileSmsDevice() {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function openSms(row) {
    if (!isMobileSmsDevice() || phoneDigits(row.phone).length !== 10) return;
    var link = document.createElement("a");
    link.href = smsHref(row);
    link.setAttribute("aria-hidden", "true");
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }


  // Normalize to the API contract: strings, trimmed/lowercased, deduplicated,
  // canonical order, only allowed ids.
  function normalizeTables(raw) {
    var arr = [];
    if (Array.isArray(raw)) arr = raw;
    else if (typeof raw === "string" && raw.trim()) {
      try { var parsed = JSON.parse(raw); if (Array.isArray(parsed)) arr = parsed; } catch (e) {}
      if (!arr.length) arr = raw.split(/[,\s]+/);
    }
    var seen = {};
    return arr.map(function (x) { return String(x).trim().toLowerCase(); }).filter(function (x) {
      if (TABLES.indexOf(x) === -1 || seen[x]) return false;
      seen[x] = true; return true;
    }).sort(function (a, b) { return TABLES.indexOf(a) - TABLES.indexOf(b); });
  }
  function storedTables(row) {
    var raw = row && row.tables;
    var arr = [];
    if (Array.isArray(raw)) arr = raw;
    else if (typeof raw === "string" && raw.trim()) {
      try { var parsed = JSON.parse(raw); if (Array.isArray(parsed)) arr = parsed; } catch (e) {}
    }
    var seen = {};
    return arr.map(function (x) { return String(x).trim().toLowerCase(); }).filter(function (x) {
      if (!x || seen[x]) return false;
      seen[x] = true;
      return true;
    });
  }
  function rowTables(row) {
    return storedTables(row);
  }
  function tablesForSave(row, selector) {
    var selected = selector.getSelected();
    if (!selector.isDirty()) {
      var stored = storedTables(row);
      if (stored.some(function (id) { return TABLES.indexOf(id) === -1; })) return stored;
    }
    return selected;
  }
  function tablesLabel(row) {
    var tables = rowTables(row);
    if (!tables.length) return t("Tables : aucune", "Tables: none");
    return t("Tables : ", "Tables: ") + tables.join(", ");
  }
  // Server soft warnings (staff responses only, never block):
  // [{ table, reservationId, confirmationCode, name, time, status }]
  function rowWarnings(row) {
    var raw = row && row.tableWarnings;
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (w) { return w && typeof w === "object"; }).map(function (w) {
      return {
        table: String(w.table == null ? "" : w.table).trim().toLowerCase(),
        reservationId: String(w.reservationId == null ? "" : w.reservationId),
        confirmationCode: String(w.confirmationCode || ""),
        name: String(w.name || ""),
        time: String(w.time || ""),
        status: String(w.status || ""),
      };
    }).sort(function (a, b) {
      return (TABLES.indexOf(a.table) - TABLES.indexOf(b.table))
        || a.time.localeCompare(b.time)
        || a.confirmationCode.localeCompare(b.confirmationCode);
    });
  }
  function warningsText(row) {
    var warnings = rowWarnings(row);
    if (!warnings.length) return "";
    var parts = warnings.map(function (w) {
      var who = [w.confirmationCode, w.name].filter(Boolean).join(" · ");
      var when = w.time ? formatTime(w.time) : "";
      return t("table ", "table ") + w.table
        + (who ? " (" + who + (when ? ", " + when : "") + ")" : when ? " (" + when + ")" : "");
    });
    return t("⚠ Même table à une heure qui se chevauche : ", "⚠ Same table at an overlapping time: ")
      + parts.join("; ")
      + t(". Avertissement seulement — l'enregistrement reste permis.", ". Warning only — saving is still allowed.");
  }
  function apiErrorMessage(data, fallbackFr, fallbackEn) {
    var msg = data && data.message;
    if (msg && typeof msg === "object" && msg[lang()]) return msg[lang()];
    if (data && data.error === "invalid_tables") {
      return t("Tables invalides. Choisissez parmi les tables proposées.", "Invalid tables. Please choose from the tables shown.");
    }
    return t(fallbackFr, fallbackEn);
  }
  // Reusable multi-select table grid. Returns { element, getSelected, clear }.
  function buildTableSelector(initial, onChange) {
    var selected = normalizeTables(initial || []);
    var dirty = false;
    var wrap = document.createElement("div");
    wrap.className = "table-selector";
    var head = document.createElement("p");
    head.className = "table-picker-title";
    head.textContent = t("Tables (facultatif)", "Tables (optional)");
    var hint = document.createElement("p");
    hint.className = "table-picker-hint";
    hint.textContent = t("Touchez une ou plusieurs tables. Une même table peut servir aux 2 services.", "Tap one or more tables. The same table can be reused for both seatings.");
    var grid = document.createElement("div");
    grid.className = "table-grid";
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", t("Tables", "Tables"));
    TABLES.forEach(function (table) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "table-btn";
      btn.textContent = table;
      btn.setAttribute("aria-pressed", selected.indexOf(table) !== -1 ? "true" : "false");
      btn.addEventListener("click", function () {
        dirty = true;
        var i = selected.indexOf(table);
        if (i === -1) selected.push(table); else selected.splice(i, 1);
        selected = normalizeTables(selected);
        btn.setAttribute("aria-pressed", selected.indexOf(table) !== -1 ? "true" : "false");
        if (onChange) onChange(selected.slice());
      });
      grid.appendChild(btn);
    });
    wrap.appendChild(head);
    wrap.appendChild(hint);
    wrap.appendChild(grid);
    return {
      element: wrap,
      getSelected: function () { return selected.slice(); },
      isDirty: function () { return dirty; },
      clear: function () {
        dirty = true;
        selected = [];
        grid.querySelectorAll(".table-btn").forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
        if (onChange) onChange([]);
      },
    };
  }
  function renderManualTables(initial) {
    var host = document.getElementById("manual-tables");
    if (!host) return;
    host.innerHTML = "";
    manualTables = buildTableSelector(initial || [], null);
    host.appendChild(manualTables.element);
  }
  function timeMinutes(hhmm) {
    var bits = String(hhmm || "").split(":").map(Number);
    return (bits[0] || 0) * 60 + (bits[1] || 0);
  }
  // Soft warning only: same table, same date, overlapping seating window (~2h).
  // Tables are reusable across the 2 seatings (first out ~8pm), never block.
  function tableConflicts(row, selected) {
    var start = timeMinutes(row.time);
    var conflicts = [];
    latestRows.forEach(function (other) {
      if (!other || other.id === row.id || other.date !== row.date) return;
      if (other.status === "cancelled") return;
      var otherStart = timeMinutes(other.time);
      if (Math.abs(otherStart - start) >= 120) return;
      rowTables(other).forEach(function (table) {
        if (selected.indexOf(table) !== -1 && conflicts.indexOf(table) === -1) conflicts.push(table);
      });
    });
    return conflicts.sort(function (a, b) { return TABLES.indexOf(a) - TABLES.indexOf(b); });
  }
  function buildTablePicker(row, onDone) {
    var wrap = document.createElement("div");
    wrap.className = "table-picker";
    var warning = document.createElement("p");
    warning.className = "table-warning";
    warning.setAttribute("role", "status");
    var error = document.createElement("p");
    error.className = "res-error table-error";
    error.hidden = true;
    function refreshWarning(selected) {
      // Instant feedback while choosing (client-side, same 120-minute rule);
      // the server's tableWarnings on the card remain authoritative after save.
      var conflicts = tableConflicts(row, selected);
      warning.hidden = !conflicts.length;
      warning.textContent = conflicts.length
        ? t("⚠ Table(s) " + conflicts.join(", ") + " déjà assignée(s) à une heure qui se chevauche ce soir-là. Vous pouvez quand même enregistrer.", "⚠ Table(s) " + conflicts.join(", ") + " already assigned at an overlapping time that evening. You can still save.")
        : "";
    }
    var selector = buildTableSelector(rowTables(row), refreshWarning);
    var actions = document.createElement("div");
    actions.className = "manual-actions table-actions";
    var save = document.createElement("button");
    save.type = "button";
    save.className = "btn btn-primary";
    save.textContent = t("Enregistrer les tables", "Save tables");
    var clear = document.createElement("button");
    clear.type = "button";
    clear.className = "btn btn-ghost";
    clear.textContent = t("Tout effacer", "Clear");
    clear.addEventListener("click", function () { selector.clear(); });
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-ghost";
    cancel.textContent = t("Annuler", "Cancel");
    cancel.addEventListener("click", function () {
      tablePickerId = "";
      pendingRender = false;
      renderedFingerprint = rowsFingerprint(latestRows);
      if (onDone) onDone();
      renderCurrent();
    });
    save.addEventListener("click", function () {
      var selected = tablesForSave(row, selector);
      save.disabled = true;
      error.hidden = true;
      // Tables-only PATCH: leaves status and every other field untouched.
      // An empty array clears the assignment.
      fetch("/api/reservations/" + row.id, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tables: selected }),
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, data: data }; });
      }).then(function (result) {
        if (!result.ok) {
          save.disabled = false;
          error.hidden = false;
          error.textContent = apiErrorMessage(result.data,
            "Les tables n'ont pas pu être enregistrées. Le reste de l'admin fonctionne normalement.",
            "Tables could not be saved. The rest of admin still works normally.");
          showBanner(error.textContent);
          return;
        }
        var savedRow = result.data && (result.data.reservation || result.data);
        // If the backend ignores tables, the returned row won't match: warn, don't pretend.
        if (savedRow && typeof savedRow === "object" && "tables" in savedRow
            && JSON.stringify(rowTables(savedRow)) !== JSON.stringify(selected)) {
          save.disabled = false;
          error.hidden = false;
          error.textContent = t("Le serveur n'a pas conservé les tables (fonction pas encore activée côté serveur).", "The server did not keep the tables (backend not enabled yet).");
          showBanner(error.textContent);
          load({ forceRender: true });
          return;
        }
        tablePickerId = "";
        dataEpoch += 1;
        latestRows = latestRows.map(function (item) {
          if (item.id !== row.id) return item;
          return Object.assign({}, item, {
            tables: selected.slice(),
            tableWarnings: savedRow && Array.isArray(savedRow.tableWarnings) ? savedRow.tableWarnings : item.tableWarnings,
          });
        });
        renderedFingerprint = rowsFingerprint(latestRows);
        if (onDone) onDone();
        var warn = savedRow ? warningsText(savedRow) : "";
        showBanner(t("Tables enregistrées : ", "Tables saved: ")
          + (selected.length ? selected.join(", ") : t("aucune", "none"))
          + (warn ? " " + warn : ""));
        renderCurrent();
        load({ forceRender: true });
      }).catch(function () {
        save.disabled = false;
        error.hidden = false;
        error.textContent = t("Les tables n'ont pas pu être enregistrées. Le reste de l'admin fonctionne normalement.", "Tables could not be saved. The rest of admin still works normally.");
        showBanner(error.textContent);
      });
    });
    actions.appendChild(save);
    actions.appendChild(clear);
    actions.appendChild(cancel);
    refreshWarning(selector.getSelected());
    wrap.appendChild(selector.element);
    wrap.appendChild(warning);
    wrap.appendChild(error);
    wrap.appendChild(actions);
    return wrap;
  }


  // Quick table assignment from Tableau (Van, 2026-12-26): tap the Tables
  // cell (pink dash when unassigned) -> bottom sheet, no need to open card.
  var quickTablesOpen = false;
  function closeQuickTables() {
    var old = document.getElementById("quick-tables-overlay");
    if (old) old.remove();
    quickTablesOpen = false;
    document.body.classList.remove("quick-tables-lock");
  }
  function openQuickTables(row) {
    closeQuickTables();
    quickTablesOpen = true;
    var overlay = document.createElement("div");
    overlay.id = "quick-tables-overlay";
    overlay.className = "quick-tables-overlay";
    var sheet = document.createElement("div");
    sheet.className = "quick-tables-sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    var title = document.createElement("h2");
    title.className = "quick-tables-title";
    title.textContent = (row.name || "") + " · " + formatTime(row.time)
      + " · " + row.partySize + " " + t("pers.", "guests");
    sheet.setAttribute("aria-label", t("Assigner une table", "Assign a table") + " · " + title.textContent);
    var close = document.createElement("button");
    close.type = "button";
    close.className = "quick-tables-close";
    close.textContent = "✕";
    close.setAttribute("aria-label", t("Fermer", "Close"));
    close.addEventListener("click", closeQuickTables);
    sheet.appendChild(close);
    sheet.appendChild(title);
    sheet.appendChild(buildTablePicker(row, closeQuickTables));
    overlay.appendChild(sheet);
    overlay.addEventListener("click", function (e) { if (e.target === overlay) closeQuickTables(); });
    overlay.addEventListener("keydown", function (e) { if (e.key === "Escape") closeQuickTables(); });
    document.body.appendChild(overlay);
    document.body.classList.add("quick-tables-lock");
    var first = sheet.querySelector(".table-btn[aria-pressed='true']") || sheet.querySelector(".table-btn");
    if (first) first.focus();
  }

  function syncViewToggle() {
    var cardsBtn = document.getElementById("view-cards");
    var tableBtn = document.getElementById("view-table");
    if (cardsBtn) cardsBtn.setAttribute("aria-pressed", viewMode === "cards" ? "true" : "false");
    if (tableBtn) tableBtn.setAttribute("aria-pressed", viewMode === "table" ? "true" : "false");
    var toggle = document.querySelector(".admin-view-toggle");
    if (toggle) toggle.setAttribute("aria-label", t("Affichage", "View"));
  }
  function setViewMode(next) {
    viewMode = next === "table" ? "table" : "cards";
    try { localStorage.setItem("bl-admin-view-v2", viewMode); } catch (e) {}
    syncViewToggle();
    renderCurrent();
  }
  function openCard(rowId) {
    viewMode = "cards";
    syncViewToggle();
    highlightIds[rowId] = true;
    renderCurrent();
    var card = list.querySelector('[data-id="' + CSS.escape(String(rowId)) + '"]');
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(function () { delete highlightIds[rowId]; card.classList.remove("is-new"); }, 2000);
    }
  }


  // Arrived: one tap, arrived or not (Van, 2026-12-26). No no-show state.
  // Backend contract: GET includes arrived (bool) and/or arrived_at
  // (null/timestamp); PATCH {arrived:true/false} touches nothing else.
  var arrivedInFlight = {};
  function rowArrived(row) {
    if (!row) return false;
    if (row.arrived === true || row.arrived === 1 || row.arrived === "true") return true;
    var at = row.arrived_at != null ? row.arrived_at : row.arrivedAt;
    return !!(at && at !== "null");
  }
  function setRowArrived(id, arrived, savedRow) {
    latestRows = latestRows.map(function (item) {
      if (item.id !== id) return item;
      var next = Object.assign({}, item, { arrived: arrived });
      if (savedRow && typeof savedRow === "object") {
        if ("arrived_at" in savedRow) next.arrived_at = savedRow.arrived_at;
        if ("arrivedAt" in savedRow) next.arrivedAt = savedRow.arrivedAt;
      } else if (!arrived) { next.arrived_at = null; next.arrivedAt = null; }
      return next;
    });
    renderedFingerprint = rowsFingerprint(latestRows);
  }
  function toggleArrived(row) {
    if (arrivedInFlight[row.id]) return;
    var next = !rowArrived(row);
    arrivedInFlight[row.id] = true;
    dataEpoch += 1;
    setRowArrived(row.id, next, null);
    renderCurrent();
    fetch("/api/reservations/" + encodeURIComponent(row.id), {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ arrived: next }),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      delete arrivedInFlight[row.id];
      var savedRow = result.data && (result.data.reservation || result.data);
      var kept = result.ok && savedRow && typeof savedRow === "object"
        && ("arrived" in savedRow || "arrived_at" in savedRow || "arrivedAt" in savedRow)
        && rowArrived(savedRow) === next;
      if (!kept) {
        // Backend ignored/refused it: revert, don't pretend (same as tables).
        setRowArrived(row.id, !next, null);
        showBanner(result.ok
          ? t("Le serveur n'a pas conservé l'arrivée (fonction pas encore activée côté serveur).", "The server did not keep the arrival mark (backend not enabled yet).")
          : t("L'arrivée n'a pas pu être enregistrée.", "The arrival mark could not be saved."));
        renderCurrent();
        load({ forceRender: true });
        return;
      }
      setRowArrived(row.id, next, savedRow);
      showBanner(next
        ? t("Arrivé ✓ — ", "Arrived ✓ — ") + (row.name || "")
        : t("Arrivée annulée — ", "Arrival mark removed — ") + (row.name || ""));
      renderCurrent();
      load({ forceRender: true });
    }).catch(function () {
      delete arrivedInFlight[row.id];
      setRowArrived(row.id, !next, null);
      showBanner(t("L'arrivée n'a pas pu être enregistrée.", "The arrival mark could not be saved."));
      renderCurrent();
    });
  }
  function arrivedCheckButton(row) {
    var arrived = rowArrived(row);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "arrived-check" + (arrived ? " is-on" : "");
    btn.textContent = "✓";
    btn.setAttribute("aria-pressed", arrived ? "true" : "false");
    if (arrivedInFlight[row.id]) btn.disabled = true;
    var label = arrived
      ? t("Arrivé — touchez pour annuler", "Arrived — tap to undo")
      : t("Marquer comme arrivé", "Mark as arrived");
    btn.title = label;
    btn.setAttribute("aria-label", label + (row.name ? " · " + row.name : ""));
    btn.addEventListener("click", function (event) {
      event.stopPropagation();
      toggleArrived(row);
    });
    btn.addEventListener("keydown", function (event) { event.stopPropagation(); });
    return btn;
  }

  function sourceIcon(row) {
    var src = String(row.source == null ? "" : row.source).toLowerCase();
    var manual = src === "manual";
    var online = src === "" || src === "online" || src === "web" || src === "website" || src === "public";
    if (!manual && !online) return null;
    var label = manual ? t("Par téléphone", "By phone") : t("En ligne", "Online");
    var span = document.createElement("span");
    span.className = "source-icon " + (manual ? "is-manual" : "is-online");
    span.title = label;
    span.setAttribute("role", "img");
    span.setAttribute("aria-label", label);
    span.innerHTML = manual
      ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>'
      : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
    return span;
  }

  function renderTableView(rows) {
    tableView.innerHTML = "";
    var sorted = rows.slice().sort(function (a, b) {
      return String(a.date).localeCompare(String(b.date))
        || String(a.time).localeCompare(String(b.time))
        || String(a.name || "").localeCompare(String(b.name || ""))
        || createdMs(a) - createdMs(b);
    });
    var showDate = !document.getElementById("filter-date").value;
    var table = document.createElement("table");
    table.className = "res-table";
    var colgroup = document.createElement("colgroup");
    var narrow = window.matchMedia && window.matchMedia("(max-width: 380px)").matches;
    (narrow ? ["14%","22%","36%","12%","16%"] : ["12%","16%","46%","10%","16%"]).forEach(function (w) {
      var col = document.createElement("col");
      col.style.width = w;
      colgroup.appendChild(col);
    });
    table.appendChild(colgroup);
    var thead = document.createElement("thead");
    var headRow = document.createElement("tr");
    [t("✓", "✓"), t("Heure", "Time"), t("Nom", "Name"), t("Pers.", "Guests"), t("Tables", "Tables")].forEach(function (label, i) {
      var th = document.createElement("th");
      th.scope = "col";
      th.textContent = label;
      if (i === 0) { th.className = "res-arrived-head"; th.title = t("Arrivé", "Arrived"); th.setAttribute("aria-label", t("Arrivé", "Arrived")); }
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    sorted.forEach(function (row) {
      var tr = document.createElement("tr");
      tr.className = "res-row " + statusClass(row.status) + (rowArrived(row) ? " is-arrived" : "") + (highlightIds[row.id] ? " is-new" : "");
      tr.setAttribute("data-id", row.id);
      tr.setAttribute("tabindex", "0");
      tr.setAttribute("role", "button");
      tr.setAttribute("aria-label", (row.name || "") + " · " + formatTime(row.time) + " · " + statusLabel(row.status) + (rowArrived(row) ? " · " + t("Arrivé", "Arrived") : ""));
      function cell(className, text) {
        var td = document.createElement("td");
        td.className = className;
        td.textContent = text;
        tr.appendChild(td);
        return td;
      }
      var arrivedCell = cell("res-arrived", "");
      arrivedCell.appendChild(arrivedCheckButton(row));
      var timeCell = cell("res-time", "");
      var dot = document.createElement("span");
      dot.className = "status-dot " + statusClass(row.status);
      dot.title = statusLabel(row.status);
      timeCell.appendChild(dot);
      timeCell.appendChild(document.createTextNode(formatTime(row.time)));
      if (showDate && row.date) {
        var dateLine = document.createElement("span");
        dateLine.className = "res-date";
        dateLine.textContent = formatDateShort(row.date);
        timeCell.appendChild(dateLine);
      }
      var nameCell = cell("res-name", "");
      var rowSourceIcon = sourceIcon(row);
      if (rowSourceIcon) nameCell.appendChild(rowSourceIcon);
      nameCell.appendChild(document.createTextNode(row.name || ""));
      if (row.name) nameCell.title = row.name;
      cell("res-party", String(row.partySize == null ? "" : row.partySize));
      var tables = rowTables(row);
      var tablesCell = cell("res-tables" + (tables.length ? "" : " is-unassigned"), "");
      var tablesBtn = document.createElement("button");
      tablesBtn.type = "button";
      tablesBtn.className = "res-tables-btn";
      tablesBtn.textContent = tables.length ? tables.join(", ") + (rowWarnings(row).length ? " ⚠" : "") : "—";
      var tablesLabel2 = tables.length
        ? t("Tables ", "Tables ") + tables.join(", ") + t(" — touchez pour changer", " — tap to change")
        : t("Aucune table assignée — touchez pour assigner", "No table assigned — tap to assign");
      tablesBtn.title = tablesLabel2;
      tablesBtn.setAttribute("aria-label", tablesLabel2 + (row.name ? " · " + row.name : ""));
      tablesBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        openQuickTables(row);
      });
      tablesBtn.addEventListener("keydown", function (event) { event.stopPropagation(); });
      tablesCell.appendChild(tablesBtn);
      tr.addEventListener("click", function () { openCard(row.id); });
      tr.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openCard(row.id); }
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tableView.appendChild(table);
  }

  function renderCurrent() {
    var status = document.getElementById("filter-status").value;
    renderSummary(latestRows);
    syncKpiButtons();
    var visible = status ? latestRows.filter(function (row) { return row.status === status; }) : latestRows;
    syncViewToggle();
    if (viewMode === "table") {
      list.innerHTML = "";
      list.hidden = true;
      tableView.hidden = false;
      empty.hidden = visible.length > 0;
      empty.textContent = t("Aucune réservation pour ce filtre.", "No reservations for this filter.");
      renderTableView(visible);
    } else {
      tableView.innerHTML = "";
      tableView.hidden = true;
      list.hidden = false;
      render(visible);
    }
  }

  function render(rows) {
    list.innerHTML = "";
    empty.hidden = rows.length > 0;
    empty.textContent = t("Aucune réservation pour ce filtre.", "No reservations for this filter.");
    var ordered = document.getElementById("filter-status").value === "pending"
      ? rows.slice().sort(function (a, b) {
          return String(a.date).localeCompare(String(b.date))
            || String(a.time).localeCompare(String(b.time))
            || String(a.name || "").localeCompare(String(b.name || ""));
        })
      : sortReservations(rows);
    ordered.forEach(function (row) {
      var card = document.createElement("article");
      card.className = "admin-card " + statusClass(row.status) + (rowArrived(row) ? " is-arrived" : "") + (highlightIds[row.id] ? " is-new" : "");
      card.setAttribute("data-id", row.id);
      var title = document.createElement("h2");
      title.textContent = row.confirmationCode + " · " + row.name;
      var meta = document.createElement("p");
      meta.className = "admin-meta";
      meta.textContent = row.date + " · " + formatTime(row.time) + " · " + row.partySize + (row.phone ? " · " + formatPhone(row.phone) : "") + (row.notes ? " · " + row.notes : "");
      var tablesLine = document.createElement("p");
      tablesLine.className = "admin-tables" + (rowTables(row).length ? " has-tables" : "");
      tablesLine.textContent = tablesLabel(row);
      var warnText = warningsText(row);
      var warningsLine = document.createElement("p");
      warningsLine.className = "table-warning admin-table-warning";
      warningsLine.setAttribute("role", "status");
      warningsLine.hidden = !warnText;
      warningsLine.textContent = warnText;
      var submitted = document.createElement("p");
      submitted.className = "admin-submitted";
      submitted.textContent = submittedLabel(row);
      var badges = document.createElement("div");
      badges.className = "admin-badges";
      var status = document.createElement("div");
      status.className = "admin-status " + statusClass(row.status);
      status.textContent = statusLabel(row.status);
      badges.appendChild(status);
      var sourceBadge = sourceIcon(row);
      if (sourceBadge) {
        sourceBadge.classList.add("admin-source");
        badges.appendChild(sourceBadge);
      }
      var actions = document.createElement("div");
      actions.className = "admin-actions";

      function addButton(label, className, onClick) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn " + className;
        btn.textContent = label;
        if (statusActionInFlight[row.id] || arrivedInFlight[row.id] || deleteInFlightId === row.id) btn.disabled = true;
        btn.addEventListener("click", onClick);
        actions.appendChild(btn);
      }
      function addLink(label, href) {
        var a = document.createElement("a");
        a.className = "btn btn-ghost";
        a.href = href;
        if (href.indexOf("sms:") === 0) a.setAttribute("data-sms", "1");
        a.textContent = label;
        actions.appendChild(a);
      }

      var arrivedBtn = document.createElement("button");
      arrivedBtn.type = "button";
      arrivedBtn.className = "btn btn-arrived" + (rowArrived(row) ? " is-on" : "");
      arrivedBtn.textContent = t("Arrivé ✓", "Arrived ✓");
      arrivedBtn.setAttribute("aria-pressed", rowArrived(row) ? "true" : "false");
      if (arrivedInFlight[row.id] || statusActionInFlight[row.id]) arrivedBtn.disabled = true;
      arrivedBtn.addEventListener("click", function () { clearPendingDelete(); toggleArrived(row); });
      actions.appendChild(arrivedBtn);
      addButton(t("Tables", "Tables"), "btn-ghost", function () {
        clearPendingDelete();
        tablePickerId = tablePickerId === row.id ? "" : row.id;
        render(rows);
      });
      addButton(t("Modifier", "Edit"), "btn-ghost", function () {
        clearPendingDelete();
        editingId = row.id;
        editCalYear = 0;
        editCalMonth = 0;
        render(rows);
      });
      addButton(t("Confirmer", "Confirm"), "btn-primary", function () { clearPendingDelete(); updateStatusAndSms(row, "confirmed"); });
      addButton(t("Refuser", "Decline"), "btn-ghost", function () { clearPendingDelete(); updateStatusAndSms(row, "cancelled"); });
      if (phoneDigits(row.phone)) {
        addLink(t("Envoyer un SMS", "Send SMS"), smsHref(row));
        addLink(t("Appeler", "Call"), "tel:" + phoneDigits(row.phone));
      }
      actions.appendChild(addDeleteButton(row));
      addButton(t("Historique", "History"), "btn-ghost", function () { clearPendingDelete(); openHistoryAudit(row); });

      card.appendChild(title);
      card.appendChild(meta);
      card.appendChild(tablesLine);
      card.appendChild(warningsLine);
      card.appendChild(submitted);
      card.appendChild(badges);
      card.appendChild(actions);
      if (tablePickerId === row.id) card.appendChild(buildTablePicker(row));
      if (editingId === row.id) card.appendChild(buildEditForm(row));
      list.appendChild(card);
    });
    if (focusSms) {
      focusSms = false;
      var smsLink = list.querySelector('a[data-sms="1"]');
      if (smsLink) smsLink.focus();
    }
  }

  // Inline two-step delete confirmation. Avoids window.confirm(), which some
  // embedded / home-screen / automated browsers suppress (returning false silently).
  var pendingDeleteId = "";
  var pendingDeleteTimer = 0;
  var deleteInFlightId = "";
  var pendingTakeoutDeleteId = "";
  var pendingTakeoutDeleteTimer = 0;
  var takeoutDeleteInFlightId = "";

  function clearPendingDelete() {
    if (pendingDeleteTimer) clearTimeout(pendingDeleteTimer);
    pendingDeleteTimer = 0;
    pendingDeleteId = "";
  }

  function addDeleteButton(row) {
    var btn = document.createElement("button");
    btn.type = "button";
    var confirming = pendingDeleteId === row.id;
    var busy = deleteInFlightId === row.id;
    btn.className = "btn btn-ghost danger" + (confirming ? " is-confirming" : "");
    btn.setAttribute("data-delete-id", row.id);
    btn.setAttribute("aria-pressed", confirming ? "true" : "false");
    if (busy) {
      btn.disabled = true;
      btn.textContent = t("Suppression…", "Deleting…");
    } else {
      btn.textContent = confirming ? t("Confirmer ?", "Confirm?") : t("Supprimer", "Delete");
    }
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      if (deleteInFlightId) return;
      if (pendingDeleteId === row.id) {
        clearPendingDelete();
        remove(row.id);
        return;
      }
      clearPendingDelete();
      pendingDeleteId = row.id;
      pendingDeleteTimer = setTimeout(function () {
        pendingDeleteTimer = 0;
        if (pendingDeleteId !== row.id) return;
        pendingDeleteId = "";
        if (!formBusy()) renderCurrent();
      }, 5000);
      renderCurrent();
    });
    return btn;
  }

  function showBanner(message) {
    var banner = document.getElementById("admin-banner");
    banner.hidden = !message;
    banner.textContent = message || "";
  }

  function fillTimeSelect(select, current) {
    select.innerHTML = "";
    for (var minutes = 17 * 60; minutes <= 20 * 60; minutes += 15) {
      var hh = String(Math.floor(minutes / 60)).padStart(2, "0");
      var mm = String(minutes % 60).padStart(2, "0");
      var value = hh + ":" + mm;
      var option = document.createElement("option");
      option.value = value;
      option.textContent = formatTime(value);
      select.appendChild(option);
    }
    if (current && ![...select.options].some(function (option) { return option.value === current; })) {
      var extra = document.createElement("option");
      extra.value = current;
      extra.textContent = formatTime(current);
      select.appendChild(extra);
    }
    select.value = current || "17:00";
    if (!select.value) select.value = "17:00";
  }

  function renderEditCalendar(form) {
    var calendar = form.querySelector(".edit-calendar");
    var input = form.querySelector(".edit-date");
    var selected = input.value;
    if (!editCalYear) {
      var seed = (selected || nextOpenManualDay()).split("-").map(Number);
      editCalYear = seed[0];
      editCalMonth = seed[1] - 1;
    }
    var today = torontoToday();
    var first = new Date(Date.UTC(editCalYear, editCalMonth, 1, 17));
    var startPad = (first.getUTCDay() + 6) % 7;
    var daysInMonth = new Date(Date.UTC(editCalYear, editCalMonth + 1, 0, 17)).getUTCDate();
    var weekdays = lang() === "fr" ? ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var todayBits = today.split("-").map(Number);
    var atFirstMonth = editCalYear < todayBits[0] || (editCalYear === todayBits[0] && editCalMonth <= todayBits[1] - 1);
    calendar.innerHTML = "";
    var head = document.createElement("div");
    head.className = "cal-head";
    var prev = document.createElement("button");
    prev.type = "button";
    prev.className = "cal-nav";
    prev.textContent = "‹";
    prev.disabled = atFirstMonth;
    prev.addEventListener("click", function () {
      editCalMonth -= 1;
      if (editCalMonth < 0) { editCalMonth = 11; editCalYear -= 1; }
      renderEditCalendar(form);
    });
    var title = document.createElement("p");
    title.className = "cal-title";
    title.textContent = new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA", {
      month: "long", year: "numeric", timeZone: "UTC",
    }).format(new Date(Date.UTC(editCalYear, editCalMonth, 1)));
    var next = document.createElement("button");
    next.type = "button";
    next.className = "cal-nav";
    next.textContent = "›";
    next.addEventListener("click", function () {
      editCalMonth += 1;
      if (editCalMonth > 11) { editCalMonth = 0; editCalYear += 1; }
      renderEditCalendar(form);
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
      var dateStr = editCalYear + "-" + String(editCalMonth + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day";
      btn.textContent = String(day);
      btn.setAttribute("data-date", dateStr);
      if (isManualClosedDay(dateStr)) {
        btn.disabled = true;
        btn.classList.add("is-closed");
      }
      btn.setAttribute("aria-pressed", selected === dateStr ? "true" : "false");
      btn.addEventListener("click", function (event) {
        var nextDate = event.currentTarget.getAttribute("data-date");
        if (isManualClosedDay(nextDate)) return;
        input.value = nextDate;
        renderEditCalendar(form);
      });
      grid.appendChild(btn);
    }
    calendar.appendChild(head);
    calendar.appendChild(week);
    calendar.appendChild(grid);
  }

  function buildEditForm(row) {
    var form = document.createElement("form");
    form.className = "edit-form";
    form.setAttribute("data-edit-id", row.id);

    var dateBlock = document.createElement("div");
    dateBlock.className = "manual-date-block";
    var dateLabel = document.createElement("p");
    dateLabel.className = "manual-date-label";
    dateLabel.textContent = t("Date", "Date");
    var dateInput = document.createElement("input");
    dateInput.type = "hidden";
    dateInput.className = "edit-date";
    dateInput.value = row.date;
    var calendar = document.createElement("div");
    calendar.className = "cal edit-calendar";
    var legend = document.createElement("p");
    legend.className = "cal-legend";
    legend.textContent = t("Les jours fermés sont grisés et ne peuvent pas être choisis.", "Closed days are greyed out and cannot be selected.");
    dateBlock.appendChild(dateLabel);
    dateBlock.appendChild(dateInput);
    dateBlock.appendChild(calendar);
    dateBlock.appendChild(legend);

    function field(labelText, control) {
      var label = document.createElement("label");
      var span = document.createElement("span");
      span.textContent = labelText;
      label.appendChild(span);
      label.appendChild(control);
      return label;
    }

    var time = document.createElement("select");
    time.className = "edit-time";
    fillTimeSelect(time, row.time);
    var party = document.createElement("input");
    party.className = "edit-party";
    party.type = "number";
    party.min = "1";
    party.max = "30";
    party.step = "1";
    party.value = String(row.partySize);
    var name = document.createElement("input");
    name.className = "edit-name";
    name.type = "text";
    name.value = row.name;
    var phone = document.createElement("input");
    phone.className = "edit-phone";
    phone.type = "tel";
    phone.placeholder = "418 555-1234";
    phone.value = row.phone ? formatPhone(row.phone) : "";
    phone.addEventListener("input", function () {
      var all = phone.value.replace(/\D/g, "");
      if (all.length === 11 && all.charAt(0) === "1") all = all.slice(1);
      phone.value = formatPhoneGroups(all);
    });
    var notes = document.createElement("textarea");
    notes.className = "edit-notes";
    notes.rows = 3;
    notes.value = row.notes || "";
    var error = document.createElement("p");
    error.className = "res-error edit-error";
    error.hidden = true;
    var actions = document.createElement("div");
    actions.className = "manual-actions";
    var save = document.createElement("button");
    save.type = "submit";
    save.className = "btn btn-primary";
    save.textContent = t("Enregistrer", "Save");
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-ghost";
    cancel.textContent = t("Annuler", "Cancel");
    cancel.addEventListener("click", function () {
      editingId = "";
      pendingRender = false;
      renderedFingerprint = rowsFingerprint(latestRows);
      renderCurrent();
      load({ forceRender: true });
    });
    actions.appendChild(save);
    actions.appendChild(cancel);

    form.appendChild(dateBlock);
    form.appendChild(field(t("Heure", "Time"), time));
    form.appendChild(field(t("Personnes", "Party size"), party));
    form.appendChild(field(t("Nom", "Name"), name));
    form.appendChild(field(t("Téléphone (facultatif)", "Phone (optional)"), phone));
    form.appendChild(field(t("Notes (facultatif)", "Notes (optional)"), notes));
    var editTables = buildTableSelector(rowTables(row), null);
    form.appendChild(editTables.element);
    form.appendChild(error);
    form.appendChild(actions);
    renderEditCalendar(form);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      error.hidden = true;
      var nextDate = dateInput.value;
      var partySize = Number(party.value);
      var nextName = name.value.trim();
      var nextPhone = phone.value.trim();
      if (!nextDate || isManualClosedDay(nextDate)) {
        error.hidden = false;
        error.textContent = t("Cette date est fermée. Choisissez un jour d'ouverture.", "That date is closed. Choose an open day.");
        return;
      }
      if (!nextName) {
        error.hidden = false;
        error.textContent = t("Veuillez entrer le nom.", "Please enter the name.");
        return;
      }
      if (!Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
        error.hidden = false;
        error.textContent = t("Le nombre de personnes doit être entre 1 et 30.", "Party size must be between 1 and 30.");
        return;
      }
      if (nextPhone && phoneDigits(nextPhone).length !== 10) {
        error.hidden = false;
        error.textContent = t(
          "Format de téléphone invalide : veuillez entrer 10 chiffres (indicatif régional + 7 chiffres, ex. 418 555-1234).",
          "Invalid phone format: please enter 10 digits (area code + 7 digits, e.g. 418 555-1234)."
        );
        return;
      }
      fetch("/api/reservations/" + row.id, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: nextDate,
          time: time.value,
          partySize: partySize,
          name: nextName,
          phone: nextPhone,
          notes: notes.value.trim(),
          tables: tablesForSave(row, editTables),
        }),
      }).then(function (res) {
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      }).then(function (result) {
        if (!result.ok) {
          error.hidden = false;
          error.textContent = apiErrorMessage(result.data,
            "La réservation n'a pas pu être mise à jour.", "The reservation could not be updated.");
          return;
        }
        editingId = "";
        dataEpoch += 1;
        var savedRow = result.data && result.data.reservation;
        var warn = savedRow ? warningsText(savedRow) : "";
        showBanner(t("Réservation mise à jour.", "Reservation updated.") + (warn ? " " + warn : ""));
        if (nextDate) {
          document.getElementById("filter-date").value = nextDate;
          syncDateButtons();
        }
        load({ forceRender: true });
      }).catch(function () {
        error.hidden = false;
        error.textContent = t("La réservation n'a pas pu être mise à jour.", "The reservation could not be updated.");
      });
    });
    return form;
  }

  function rowsFingerprint(rows) {
    return JSON.stringify(rows.slice().sort(function (a, b) {
      return String(a.id).localeCompare(String(b.id));
    }).map(function (row) {
      return [row.id, row.status, row.date, row.time, row.partySize, row.name, row.phone, row.notes, row.source, row.confirmationCode, row.createdAt, rowTables(row), rowWarnings(row), rowArrived(row), row.arrived_at || row.arrivedAt || "", row.deleted_at || row.deletedAt || ""];
    }));
  }

  function formBusy() {
    var manual = document.getElementById("manual-form");
    if (manual && !manual.hidden) return true;
    var scan = document.getElementById("scan-panel");
    if (scan && !scan.hidden) return true;
    if (editingId) return true;
    if (tablePickerId) return true;
    if (typeof quickTablesOpen !== "undefined" && quickTablesOpen) return true;
    var active = document.activeElement;
    if (!active || !active.closest) return false;
    var editForm = active.closest(".edit-form");
    var manualForm = active.closest("#manual-form");
    return !!(editForm || (manualForm && !manualForm.hidden));
  }

  function updatedLabel() {
    if (!lastUpdatedAt) return "";
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Toronto",
      hour: "numeric",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(lastUpdatedAt));
    var hour = Number(parts.find(function (part) { return part.type === "hour"; }).value);
    var minute = parts.find(function (part) { return part.type === "minute"; }).value;
    if (lang() === "fr") return "En direct · mis à jour à " + hour + " h " + minute;
    var suffix = hour >= 12 ? "PM" : "AM";
    return "Live · updated at " + (hour % 12 || 12) + ":" + minute + " " + suffix;
  }

  function syncLiveState() {
    var live = document.getElementById("admin-live");
    var dot = live ? live.querySelector(".admin-live-dot") : null;
    var label = document.getElementById("admin-updated");
    var ok = reservationPollOk && (!TAKEOUT_ADMIN_ON || takeoutPollOk);
    if (dot) dot.classList.toggle("is-error", !ok);
    if (live) live.classList.toggle("is-error", !ok);
    if (!label) return;
    if (!ok) label.textContent = t("Connexion interrompue…", "Connection lost…");
    else label.textContent = updatedLabel();
  }

  function syncAdminAria() {
    var tabs = document.querySelector(".admin-mode-tabs");
    if (tabs) tabs.setAttribute("aria-label", t("Réservations et commandes", "Reservations and orders"));
    var manualCal = document.getElementById("manual-calendar");
    if (manualCal) manualCal.setAttribute("aria-label", t("Date", "Date"));
    var quick = document.querySelector(".admin-quick");
    if (quick) quick.setAttribute("aria-label", t("Date", "Date"));
    var view = document.querySelector(".admin-view-toggle");
    if (view) view.setAttribute("aria-label", t("Affichage", "View"));
    var push = document.getElementById("push-toggle");
    if (push) push.setAttribute("aria-label", t("Notifications", "Notifications"));
  }

  function markUpdated() {
    lastUpdatedAt = Date.now();
    reservationPollOk = true;
    syncLiveState();
  }

  function showToast(message) {
    var toast = document.getElementById("admin-toast");
    toast.hidden = !message;
    toast.textContent = message || "";
    if (toastTimer) clearTimeout(toastTimer);
    if (!message) return;
    toastTimer = setTimeout(function () {
      toast.hidden = true;
      toast.textContent = "";
    }, 6000);
  }

  function rememberIds(rows) {
    var next = {};
    rows.forEach(function (row) { next[row.id] = true; });
    knownIds = next;
  }

  function newPendingIds(rows) {
    if (!knownIds) return [];
    return rows.filter(function (row) {
      return row.status === "pending" && !knownIds[row.id];
    }).map(function (row) { return row.id; });
  }

  function flushDeferredRender() {
    if (!pendingRender || formBusy()) return;
    pendingRender = false;
    renderedFingerprint = rowsFingerprint(latestRows);
    renderCurrent();
  }

  function applyRows(rows, options) {
    options = options || {};
    var fingerprint = rowsFingerprint(rows);
    var arrived = newPendingIds(rows);
    var changed = fingerprint !== renderedFingerprint;
    latestRows = rows;
    rememberIds(rows);
    markUpdated();
    if (!changed && !options.forceRender) return;
    if (formBusy()) {
      renderSummary(latestRows);
      syncKpiButtons();
      pendingRender = true;
      if (arrived.length) showToast(t("Nouvelle demande de réservation reçue", "New reservation request received"));
      return;
    }
    pendingRender = false;
    renderedFingerprint = fingerprint;
    highlightIds = {};
    arrived.forEach(function (id) { highlightIds[id] = true; });
    renderCurrent();
    if (arrived.length) showToast(t("Nouvelle demande de réservation reçue", "New reservation request received"));
    if (arrived.length) {
      setTimeout(function () { highlightIds = {}; }, 2000);
    }
  }

  // Pending across ALL dates, independent of the date filter,
  // so a future-dated request is never hidden by "Aujourd'hui".
  function countPendingAll(rows) {
    return (rows || []).filter(function (row) { return row.status === "pending" && !row.deleted_at && !row.deletedAt; }).length;
  }

  function renderPendingBanner() {
    var banner = document.getElementById("pending-banner");
    if (!banner) return;
    var count = (pendingAllCount || 0) + (TAKEOUT_ADMIN_ON ? (takeoutPendingCount || 0) : 0);
    banner.hidden = !count;
    if (!count) { banner.innerHTML = ""; return; }
    banner.innerHTML = "";
    var left = document.createElement("span");
    var parts = [];
    if (pendingAllCount) parts.push(pendingAllCount + " " + t(pendingAllCount > 1 ? "réservations en attente" : "réservation en attente", pendingAllCount > 1 ? "pending reservations" : "pending reservation"));
    if (TAKEOUT_ADMIN_ON && takeoutPendingCount) parts.push(takeoutPendingCount + " " + t(takeoutPendingCount > 1 ? "commandes en attente" : "commande en attente", takeoutPendingCount > 1 ? "pending orders" : "pending order"));
    left.textContent = "🪷 " + parts.join(" · ");
    var sub = document.createElement("span");
    sub.className = "pending-banner-sub";
    sub.textContent = t("Toutes les dates — touchez pour voir", "All dates — tap to view");
    left.appendChild(sub);
    var badge = document.createElement("span");
    badge.className = "pending-banner-count";
    badge.textContent = String(count);
    var arrow = document.createElement("span");
    arrow.className = "pending-banner-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "›";
    banner.appendChild(left);
    banner.appendChild(badge);
    banner.appendChild(arrow);
    banner.setAttribute("aria-label", left.textContent);
  }

  function refreshPendingBanner(knownRows) {
    if (panel.hidden) return;
    if (knownRows) {
      pendingAllCount = countPendingAll(knownRows);
      renderPendingBanner();
      if (typeof syncTakeoutBadges === "function") syncTakeoutBadges();
      return;
    }
    if (pendingFetchInFlight) return;
    pendingFetchInFlight = true;
    // status=pending if the Worker supports it; client-side filter either way,
    // with a plain all-dates fallback if the param is rejected.
    fetch("/api/reservations?status=pending", { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) { showLogin(); return null; }
        if (!res.ok) return fetch("/api/reservations", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; });
        return res.json();
      })
      .then(function (data) {
        if (!data) return;
        pendingAllCount = countPendingAll(data.reservations || []);
        renderPendingBanner();
        if (typeof syncTakeoutBadges === "function") syncTakeoutBadges();
      })
      .catch(function () {})
      .then(function () { pendingFetchInFlight = false; });
  }

  function showAllPending() {
    document.getElementById("filter-date").value = "";
    document.getElementById("filter-status").value = "pending";
    syncDateButtons();
    syncKpiButtons();
    knownIds = null;
    load({ forceRender: true });
    var target = document.querySelector(".admin-view-toggle");
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function load(options) {
    options = options || {};
    if (panel.hidden) return;
    var date = document.getElementById("filter-date").value;
    if (date && !isCompleteDateFilter(date)) return;
    if (loadInFlight) {
      queuedLoad = options;
      return;
    }
    loadInFlight = true;
    var epoch = dataEpoch;
    var params = new URLSearchParams();
    if (date) params.set("date", date);
    fetch("/api/reservations?" + params.toString(), { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) { showLogin(); return null; }
        if (!res.ok) throw new Error("poll");
        return res.json();
      })
      .then(function (data) {
        if (!data) return;
        if (epoch !== dataEpoch) {
          queuedLoad = options;
          return;
        }
        reservationPollOk = true;
        syncLiveState();
        // Authoritative allowed-table list from the staff endpoint.
        if (Array.isArray(data.tables) && data.tables.length) {
          var allowed = data.tables.map(function (x) { return String(x).trim().toLowerCase(); })
            .filter(function (x, i, arr) { return x && arr.indexOf(x) === i; });
          if (allowed.length) TABLES = allowed;
        }
        applyRows(data.reservations || [], options);
        // No date filter => this response already covers all dates.
        if (!date) refreshPendingBanner(data.reservations || []);
        else refreshPendingBanner();
      })
      .catch(function () {
        reservationPollOk = false;
        syncLiveState();
      })
      .then(function () {
        loadInFlight = false;
        if (queuedLoad) {
          var next = queuedLoad;
          queuedLoad = null;
          load(next);
        }
      });
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(function () {
      if (panel.hidden || document.visibilityState !== "visible") return;
      load();
      if (TAKEOUT_ADMIN_ON && typeof loadTakeoutOrders === "function") loadTakeoutOrders();
    }, 10000);
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = 0;
  }

  function refreshWhenVisible() {
    if (panel.hidden || document.visibilityState !== "visible") return;
    load();
  }

  function updateStatusAndSms(row, status) {
    if (statusActionInFlight[row.id]) return;
    statusActionInFlight[row.id] = true;
    dataEpoch += 1;
    renderCurrent();
    fetch("/api/reservations/" + row.id, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: status }),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      if (!result.ok) throw new Error("patch");
      var saved = result.data && (result.data.reservation || result.data);
      var next = {
        id: row.id,
        name: (saved && saved.name) || row.name,
        phone: (saved && saved.phone) || row.phone,
        date: (saved && saved.date) || row.date,
        time: (saved && saved.time) || row.time,
        partySize: (saved && saved.partySize) || row.partySize,
        confirmationCode: (saved && saved.confirmationCode) || row.confirmationCode,
        status: status,
      };
      latestRows = latestRows.map(function (item) {
        return item.id === row.id ? Object.assign({}, item, saved && typeof saved === "object" ? saved : {}, { status: status }) : item;
      });
      renderedFingerprint = rowsFingerprint(latestRows);
      if (status === "cancelled" && phoneDigits(row.phone).length === 10) focusSms = true;
      openSms(next);
      load();
    }).catch(function () {
      showBanner(t("La réservation n'a pas pu être mise à jour.", "The reservation could not be updated."));
      load();
    }).then(function () {
      delete statusActionInFlight[row.id];
      renderCurrent();
    });
  }

  function remove(id) {
    dataEpoch += 1;
    deleteInFlightId = id;
    renderCurrent();
    fetch("/api/reservations/" + encodeURIComponent(id), { method: "DELETE", credentials: "same-origin" })
      .then(function (res) {
        deleteInFlightId = "";
        if (!res.ok) {
          var err = new Error("delete");
          err.status = res.status;
          throw err;
        }
        showBanner("");
        load({ forceRender: true });
        refreshHistoryIfOpen();
      })
      .catch(function (err) {
        deleteInFlightId = "";
        var status = err && err.status ? " (" + err.status + ")" : "";
        showBanner(t("La réservation n'a pas pu être supprimée.", "The reservation could not be deleted.") + status);
        load({ forceRender: true });
      });
  }

  function showLogin() {
    stopPolling();
    loginForm.hidden = false;
    panel.hidden = true;
  }
  function showPanel() {
    loginForm.hidden = true;
    panel.hidden = false;
    if (!document.getElementById("filter-date").value) {
      document.getElementById("filter-date").value = torontoToday();
    }
    syncDateButtons();
    knownIds = null;
    renderedFingerprint = "";
    load({ forceRender: true });
    if (typeof loadClosures === "function") loadClosures();
    if (TAKEOUT_ADMIN_ON && typeof loadTakeoutOrders === "function") loadTakeoutOrders();
    if (typeof setAdminMode === "function") setAdminMode("reservations");
    startPolling();
  }

  loginForm.addEventListener("submit", function (e) {
    e.preventDefault();
    loginError.hidden = true;
    fetch("/api/staff/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: document.getElementById("staff-key").value }),
    }).then(function (res) {
      if (!res.ok) {
        loginError.hidden = false;
        loginError.textContent = t("Code refusé.", "Access code refused.");
        return;
      }
      document.getElementById("staff-key").value = "";
      showPanel();
    });
  });

  document.getElementById("filter-date").addEventListener("change", function () {
    var value = this.value;
    // Ignore partial/invalid dates while typing (e.g. year 0002) so they never hit the API.
    if (value && !isCompleteDateFilter(value)) return;
    syncDateButtons();
    knownIds = null;
    load({ forceRender: true });
  });
  document.getElementById("date-today").addEventListener("click", function () { setDateFilter(torontoToday()); });
  document.getElementById("date-tomorrow").addEventListener("click", function () { setDateFilter(nextOpenDay(torontoToday())); });
  document.getElementById("date-all").addEventListener("click", function () { setDateFilter(""); });
  var pendingBannerBtn = document.getElementById("pending-banner");
  if (pendingBannerBtn) pendingBannerBtn.addEventListener("click", function () {
    if (TAKEOUT_ADMIN_ON && !pendingAllCount && takeoutPendingCount) { setAdminMode("orders"); loadTakeoutOrders(); return; }
    showAllPending();
  });
  document.getElementById("filter-status").addEventListener("change", function () {
    syncKpiButtons();
    load({ forceRender: true });
  });
  document.querySelectorAll(".kpi-card").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var value = btn.getAttribute("data-status");
      var current = document.getElementById("filter-status").value;
      setStatusFilter(current === value ? "" : value);
    });
  });
  document.getElementById("logout-btn").addEventListener("click", function () {
    stopPolling();
    fetch("/api/staff/logout", { method: "POST", credentials: "same-origin" }).then(showLogin);
  });
  document.addEventListener("visibilitychange", refreshWhenVisible);
  window.addEventListener("focus", refreshWhenVisible);
  document.getElementById("add-reservation").addEventListener("click", function () {
    var form = document.getElementById("manual-form");
    if (form.hidden) openManualForm();
    else closeManualForm();
  });
  document.getElementById("manual-cancel").addEventListener("click", closeManualForm);
  document.getElementById("voice-dictate").addEventListener("click", startVoice);
  document.getElementById("voice-stop").addEventListener("click", stopVoice);
  syncVoice();
  document.getElementById("manual-phone").addEventListener("input", formatManualPhone);
  document.getElementById("manual-form").addEventListener("submit", function (e) {
    e.preventDefault();
    showManualError("");
    var name = document.getElementById("manual-name").value.trim();
    var phone = document.getElementById("manual-phone").value.trim();
    var partySize = Number(document.getElementById("manual-party").value);
    var date = document.getElementById("manual-date").value;
    if (!date || isManualClosedDay(date)) {
      showManualError(t("Cette date est fermée. Choisissez un jour d'ouverture.", "That date is closed. Choose an open day."));
      return;
    }
    if (!name) {
      showManualError(t("Veuillez entrer le nom.", "Please enter the name."));
      return;
    }
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
      showManualError(t("Le nombre de personnes doit être entre 1 et 30.", "Party size must be between 1 and 30."));
      return;
    }
    if (phone && phoneDigits(phone).length !== 10) {
      showManualError(t(
        "Format de téléphone invalide : veuillez entrer 10 chiffres (indicatif régional + 7 chiffres, ex. 418 555-1234).",
        "Invalid phone format: please enter 10 digits (area code + 7 digits, e.g. 418 555-1234)."
      ));
      return;
    }
    var submitBtn = e.target.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = t("Enregistrement…", "Saving…"); }
    fetch("/api/admin/reservations", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        date: date,
        time: document.getElementById("manual-time").value,
        partySize: partySize,
        name: name,
        phone: phone,
        notes: document.getElementById("manual-notes").value.trim(),
        status: document.getElementById("manual-status").value,
        tables: manualTables ? manualTables.getSelected() : [],
      }),
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      if (!result.ok) {
        showManualError(apiErrorMessage(result.data,
          "La réservation n'a pas pu être enregistrée.", "The reservation could not be saved."));
        return;
      }
      var created = result.data && result.data.reservation;
      var warn = created ? warningsText(created) : "";
      if (warn) showBanner(warn);
      closeManualForm();
      dataEpoch += 1;
      if (date) {
        document.getElementById("filter-date").value = date;
        syncDateButtons();
        knownIds = null;
      }
      load({ forceRender: true });
    }).catch(function () {
      showManualError(t("La réservation n'a pas pu être enregistrée.", "The reservation could not be saved."));
    }).then(function () {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = t("Enregistrer", "Save"); }
    });
  });

  /* ---- Photo import: scan the reservation book (Van, 2026-12-26) ----
     Staff snap a page -> POST /api/scan-reservations (vision AI on the
     Worker, extraction only, photo never stored) -> editable review list
     -> staff confirm -> created one by one via POST /api/admin/reservations.
     Never auto-imports. Backend unavailable = FR/EN "coming soon" state. */
  var scanRows = [];
  var scanBusy = false;
  var scanPhase = ""; /* "" | "scanning" | "importing" */
  var scanProgress = { done: 0, total: 0 };
  var scanPanel = document.getElementById("scan-panel");
  var scanStatusEl = document.getElementById("scan-status");
  var scanRowsEl = document.getElementById("scan-rows");
  var scanImportBtn = document.getElementById("scan-import");

  function setScanStatus(text, busy) {
    scanStatusEl.innerHTML = "";
    if (busy) {
      var spin = document.createElement("span");
      spin.className = "scan-spinner";
      spin.setAttribute("aria-hidden", "true");
      scanStatusEl.appendChild(spin);
    }
    scanStatusEl.appendChild(document.createTextNode(text));
    scanStatusEl.classList.toggle("is-busy", !!busy);
  }

  function syncScan() {
    /* setLang() runs on initial load before the scan state below
       (scanRows / scanImportBtn, ~line 2141) has initialized; the
       hoisted vars are still undefined then, so bail out. The
       syncScan() call at the end of the scan section sets the
       correct initial state once everything exists. */
    if (!scanRows || !scanImportBtn) return;
    var n = scanRows.filter(function (r) { return r.checked && !r.done; }).length;
    if (scanPhase === "scanning") {
      scanImportBtn.textContent = t("Analyse en cours…", "Scanning…");
    } else if (scanPhase === "importing") {
      scanImportBtn.textContent = t(
        "Importation en cours… (" + scanProgress.done + "/" + scanProgress.total + ")",
        "Importing… (" + scanProgress.done + "/" + scanProgress.total + ")");
    } else {
      scanImportBtn.textContent = t("Importer (" + n + ")", "Import (" + n + ")");
    }
    scanImportBtn.disabled = scanBusy || n === 0;
    scanImportBtn.setAttribute("aria-busy", scanBusy ? "true" : "false");
    document.getElementById("scan-book").disabled = scanBusy;
    document.getElementById("scan-cancel").disabled = scanBusy;
  }

  function scanNormName(name) {
    return String(name || "").toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/['’`]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  }

  /* Book times are written Quebec-style: 5h00, 6h30, 5h, 17h00, 5:00,
     5pm... Dinner service, so bare 1-11 means PM (5h00 -> 17:00).
     The vision model sometimes returns the written form verbatim;
     normalize here so a valid time is never dropped. Invalid -> "". */
  function scanNormalizeTime(raw) {
    if (raw == null) return "";
    var s = String(raw).trim().toLowerCase().replace(/\s+/g, "");
    if (!s) return "";
    var meridiem = "";
    var m = s.match(/(a\.?m\.?|p\.?m\.?)$/);
    if (m) { meridiem = m[1].charAt(0); s = s.slice(0, -m[1].length); }
    var hour, minute;
    m = s.match(/^(\d{1,2})(?:h|:|\.)(\d{1,2})?(?::\d{2})?$/);
    if (m) { hour = parseInt(m[1], 10); minute = m[2] ? parseInt(m[2], 10) : 0; }
    else if (/^\d{1,2}$/.test(s)) { hour = parseInt(s, 10); minute = 0; }
    else if (/^\d{3,4}$/.test(s)) {
      hour = parseInt(s.slice(0, -2), 10); minute = parseInt(s.slice(-2), 10);
    } else return "";
    if (minute > 59) return "";
    if (meridiem === "a") { if (hour === 12) hour = 0; }
    else if (meridiem === "p") { if (hour >= 1 && hour <= 11) hour += 12; }
    else if (hour >= 1 && hour <= 11) hour += 12; /* dinner: 5h00 = 17:00 */
    if (hour > 23) return "";
    return (hour < 10 ? "0" : "") + hour + ":" + (minute < 10 ? "0" : "") + minute;
  }

  function scanNormalizeRow(raw) {
    var tables = (Array.isArray(raw.tables) ? raw.tables : [])
      .map(function (x) { return String(x).trim().toLowerCase(); })
      .filter(function (x, i, a) { return TABLES.indexOf(x) !== -1 && a.indexOf(x) === i; });
    var conf = typeof raw.confidence === "number" ? raw.confidence : 0.5;
    return {
      name: String(raw.name || "").trim(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date || "") ? raw.date : "",
      time: scanNormalizeTime(raw.time),
      party: Math.min(30, Math.max(1, parseInt(raw.party, 10) || 2)),
      phone: String(raw.phone || "").trim(),
      tables: tables,
      notes: String(raw.notes || "").trim(),
      confidence: Math.min(1, Math.max(0, conf)),
      dup: false, update: false, done: false, result: "", checked: false,
    };
  }

  /* Re-scan dedupe (Van, 2026-12-26): same page scanned again later must
     import only new entries. Exact match (date + normalized name + time +
     party, tables same or not written) = already imported. Same date/name/
     time but party or table changed = possible update: flag, never
     auto-create a duplicate. Both stay unchecked; staff can still check
     manually. Pure function, node-tested. */
  function scanTablesKey(tables) {
    return (Array.isArray(tables) ? tables : [])
      .map(function (x) { return String(x).trim().toLowerCase(); })
      .filter(Boolean).sort().join(",");
  }
  function scanClassify(row, existing) {
    var name = scanNormName(row.name);
    if (!name || !row.date || !row.time) return "";
    var verdict = "";
    (existing || []).forEach(function (ex) {
      if (verdict === "dup") return;
      if (ex.date !== row.date || ex.time !== row.time) return;
      if (scanNormName(ex.name) !== name) return;
      var exParty = Number(ex.partySize != null ? ex.partySize : ex.party);
      var partySame = !exParty || exParty === Number(row.party);
      var rowTables = scanTablesKey(row.tables);
      var exTables = scanTablesKey(ex.tables);
      var tablesSame = !rowTables || !exTables || rowTables === exTables;
      if (partySame && tablesSame) verdict = "dup";
      else verdict = "update";
    });
    return verdict;
  }

  function scanFlagDuplicates() {
    /* duplicates within the scan itself */
    scanRows.forEach(function (r, i) {
      var verdict = scanClassify(r, scanRows.slice(0, i).map(function (o) {
        return { date: o.date, time: o.time, name: o.name, party: o.party, tables: o.tables };
      }));
      if (verdict === "dup") r.dup = true;
      else if (verdict === "update") r.update = true;
    });
    var dates = [];
    scanRows.forEach(function (r) { if (r.date && dates.indexOf(r.date) === -1) dates.push(r.date); });
    return Promise.all(dates.map(function (date) {
      return fetch("/api/reservations?date=" + encodeURIComponent(date), { credentials: "same-origin" })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          var existing = (data && data.reservations) || [];
          scanRows.forEach(function (r) {
            if (r.date !== date) return;
            var verdict = scanClassify(r, existing);
            if (verdict === "dup") { r.dup = true; r.update = false; }
            else if (verdict === "update" && !r.dup) r.update = true;
          });
        }).catch(function () {});
    }));
  }

  function scanField(row, key, labelFr, labelEn, type, attrs) {
    var label = document.createElement("label");
    label.className = "scan-field";
    var span = document.createElement("span");
    span.textContent = t(labelFr, labelEn);
    var input = document.createElement("input");
    input.type = type || "text";
    if (attrs) Object.keys(attrs).forEach(function (k) { input.setAttribute(k, attrs[k]); });
    input.disabled = scanBusy || row.done;
    input.value = key === "tables" ? row.tables.join(", ") : (row[key] == null ? "" : row[key]);
    input.addEventListener("input", function () {
      if (key === "tables") {
        row.tables = input.value.split(/[,\s]+/).map(function (x) { return x.trim().toLowerCase(); })
          .filter(function (x, i, a) { return TABLES.indexOf(x) !== -1 && a.indexOf(x) === i; });
      } else if (key === "party") {
        row.party = Math.min(30, Math.max(1, parseInt(input.value, 10) || 2));
      } else {
        row[key] = input.value.trim();
      }
    });
    label.appendChild(span);
    label.appendChild(input);
    return label;
  }

  function renderScanRows() {
    scanRowsEl.innerHTML = "";
    scanRows.forEach(function (row) {
      var card = document.createElement("div");
      card.className = "scan-row" + (row.confidence < 0.7 ? " is-low" : "") + (row.done ? " is-done" : "");
      var head = document.createElement("label");
      head.className = "scan-row-head";
      var box = document.createElement("input");
      box.type = "checkbox";
      box.checked = row.checked;
      box.disabled = row.done || scanBusy;
      box.addEventListener("change", function () { row.checked = box.checked; syncScan(); });
      var title = document.createElement("strong");
      title.textContent = row.name || t("(nom illisible)", "(unreadable name)");
      head.appendChild(box);
      head.appendChild(title);
      if (row.confidence < 0.7) {
        var badge = document.createElement("span");
        badge.className = "scan-badge is-low";
        badge.textContent = "⚠ " + t("À vérifier", "Check") + " · " + Math.round(row.confidence * 100) + " %";
        head.appendChild(badge);
      }
      if (row.dup) {
        var dup = document.createElement("span");
        dup.className = "scan-badge is-dup";
        dup.textContent = t("Déjà importée", "Already imported");
        head.appendChild(dup);
      }
      if (row.update && !row.dup) {
        var upd = document.createElement("span");
        upd.className = "scan-badge is-low";
        upd.textContent = "⚠ " + t("Changement possible — vérifier (personnes/table)", "Possible change — check (party/table)");
        head.appendChild(upd);
      }
      card.appendChild(head);
      var grid = document.createElement("div");
      grid.className = "scan-grid";
      grid.appendChild(scanField(row, "name", "Nom", "Name"));
      grid.appendChild(scanField(row, "date", "Date", "Date", "date"));
      grid.appendChild(scanField(row, "time", "Heure", "Time", "time"));
      grid.appendChild(scanField(row, "party", "Personnes", "Party", "number", { min: "1", max: "30" }));
      grid.appendChild(scanField(row, "phone", "Téléphone", "Phone", "tel"));
      grid.appendChild(scanField(row, "tables", "Tables", "Tables"));
      grid.appendChild(scanField(row, "notes", "Notes", "Notes"));
      card.appendChild(grid);
      if (row.result) {
        var res = document.createElement("p");
        res.className = "scan-result";
        res.textContent = row.result;
        card.appendChild(res);
      }
      scanRowsEl.appendChild(card);
    });
    syncScan();
  }

  function scanDownscale(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image")); };
      img.src = url;
    });
  }

  function scanUnavailable() {
    setScanStatus(t(
      "Le scan n'est pas encore disponible. Réessayez plus tard ou entrez les réservations manuellement.",
      "Scanning is not available yet. Try again later or enter reservations manually."));
  }

  function handleScanFile(file) {
    if (!file || scanBusy) return;
    scanBusy = true;
    scanPhase = "scanning";
    scanRows = [];
    scanPanel.hidden = false;
    scanRowsEl.innerHTML = "";
    document.getElementById("scan-preview").hidden = true;
    setScanStatus(t("Analyse en cours… lecture de la photo, un instant.", "Scanning… reading the photo, one moment."), true);
    syncScan();
    scanPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    scanDownscale(file).then(function (dataUrl) {
      var preview = document.getElementById("scan-preview");
      preview.src = dataUrl;
      preview.hidden = false;
      return fetch("/api/scan-reservations", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ image: dataUrl }),
      });
    }).then(function (res) {
      if (res.status === 401) { showLogin(); throw new Error("auth"); }
      if (res.status === 404 || res.status === 501 || res.status === 503) {
        scanUnavailable();
        return null;
      }
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      if (!result) return;
      if (!result.ok) {
        if (result.data && result.data.error === "scan_unavailable") { scanUnavailable(); return; }
        setScanStatus(apiErrorMessage(result.data,
          "La photo n'a pas pu être lue. Réessayez avec une photo plus nette.",
          "The photo could not be read. Try again with a clearer photo."));
        return;
      }
      scanRows = (result.data.rows || []).map(scanNormalizeRow);
      if (!scanRows.length) {
        setScanStatus(t(
          "Aucune réservation trouvée sur la photo. Réessayez de plus près, bien éclairé.",
          "No reservations found in the photo. Try closer, with good light."));
        return;
      }
      return scanFlagDuplicates().then(function () {
        scanRows.forEach(function (r) {
          r.checked = r.confidence >= 0.7 && !r.dup && !r.update && !!r.name && !!r.date && !!r.time;
        });
        var newCount = scanRows.filter(function (r) { return r.checked; }).length;
        var dupCount = scanRows.filter(function (r) { return r.dup; }).length;
        var updCount = scanRows.filter(function (r) { return r.update && !r.dup; }).length;
        setScanStatus(t(
          scanRows.length + " réservation(s) trouvée(s) : " + newCount + " nouvelle(s) à importer" +
            (dupCount ? ", " + dupCount + " déjà importée(s)" : "") +
            (updCount ? ", " + updCount + " changement(s) possible(s) à vérifier" : "") +
            ". Rien n'est enregistré automatiquement.",
          scanRows.length + " reservation(s) found: " + newCount + " new to import" +
            (dupCount ? ", " + dupCount + " already imported" : "") +
            (updCount ? ", " + updCount + " possible change(s) to check" : "") +
            ". Nothing is saved automatically."));
        renderScanRows();
      });
    }).catch(function (err) {
      if (err && err.message !== "auth") {
        setScanStatus(t(
          "La photo n'a pas pu être lue. Réessayez avec une photo plus nette.",
          "The photo could not be read. Try again with a clearer photo."));
      }
    }).then(function () {
      scanBusy = false;
      scanPhase = "";
      syncScan();
      if (scanRows.length) renderScanRows();
    });
  }

  function importScanRows() {
    var queue = scanRows.filter(function (r) { return r.checked && !r.done; });
    if (!queue.length || scanBusy) return;
    scanBusy = true;
    scanPhase = "importing";
    scanProgress = { done: 0, total: queue.length };
    setScanStatus(t(
      "Importation en cours… (0/" + queue.length + ")",
      "Importing… (0/" + queue.length + ")"), true);
    syncScan();
    renderScanRows();
    var chain = Promise.resolve();
    queue.forEach(function (row) {
      chain = chain.then(function () {
        if (!row.name || !row.date || !row.time) {
          row.result = "✕ " + t("Nom, date et heure requis.", "Name, date and time required.");
          scanProgress.done += 1;
          setScanStatus(t(
            "Importation en cours… (" + scanProgress.done + "/" + scanProgress.total + ")",
            "Importing… (" + scanProgress.done + "/" + scanProgress.total + ")"), true);
          renderScanRows();
          return;
        }
        return fetch("/api/admin/reservations", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            date: row.date, time: row.time, partySize: row.party, name: row.name,
            phone: row.phone, notes: row.notes, status: "confirmed", tables: row.tables,
          }),
        }).then(function (res) {
          return res.json().then(function (data) { return { ok: res.ok, data: data }; });
        }).then(function (result) {
          if (result.ok) {
            row.done = true;
            row.checked = false;
            row.result = "✓ " + t("Importée", "Imported");
          } else {
            row.result = "✕ " + apiErrorMessage(result.data,
              "Échec de l'import.", "Import failed.");
          }
          scanProgress.done += 1;
          setScanStatus(t(
            "Importation en cours… (" + scanProgress.done + "/" + scanProgress.total + ")",
            "Importing… (" + scanProgress.done + "/" + scanProgress.total + ")"), true);
          renderScanRows();
        }).catch(function () {
          row.result = "✕ " + t("Échec de l'import.", "Import failed.");
          scanProgress.done += 1;
          setScanStatus(t(
            "Importation en cours… (" + scanProgress.done + "/" + scanProgress.total + ")",
            "Importing… (" + scanProgress.done + "/" + scanProgress.total + ")"), true);
          renderScanRows();
        });
      });
    });
    chain.then(function () {
      scanBusy = false;
      scanPhase = "";
      var okCount = scanRows.filter(function (r) { return r.done; }).length;
      setScanStatus(t(
        okCount + " réservation(s) importée(s).",
        okCount + " reservation(s) imported."));
      renderScanRows();
      dataEpoch += 1;
      load({ forceRender: true });
      syncScan();
    });
  }

  document.getElementById("scan-book").addEventListener("click", function () {
    document.getElementById("scan-file").click();
  });
  document.getElementById("scan-file").addEventListener("change", function (e) {
    handleScanFile(e.target.files && e.target.files[0]);
    e.target.value = "";
  });
  document.getElementById("scan-cancel").addEventListener("click", function () {
    if (scanBusy) return;
    scanPanel.hidden = true;
    scanRows = [];
    scanRowsEl.innerHTML = "";
    document.getElementById("scan-preview").hidden = true;
  });
  scanImportBtn.addEventListener("click", importScanRows);
  syncScan();

  /* ---- Web Push notifications (PWA) ---- */
  var pushBox = document.getElementById("admin-push");
  var pushToggle = document.getElementById("push-toggle");
  var pushLabel = document.getElementById("push-label");
  var pushStateEl = document.getElementById("push-state");
  var pushHint = document.getElementById("push-hint");
  var pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  var pushState = "off";

  function syncPushState() {
    if (!pushBox || !pushToggle) return;
    pushBox.hidden = false;
    pushLabel.textContent = "🔔 " + t("Notifications", "Notifications");
    pushToggle.setAttribute("aria-label", t("Notifications", "Notifications"));
    pushToggle.setAttribute("aria-checked", pushState === "on" ? "true" : "false");
    pushToggle.disabled = pushState !== "on" && pushState !== "off";
    pushHint.hidden = true;
    if (pushState === "on") {
      pushStateEl.textContent = t("Activées", "On");
    } else if (pushState === "denied") {
      pushStateEl.textContent = t("Refusées", "Blocked");
      pushHint.hidden = false;
      pushHint.textContent = t(
        "Autorisez les notifications dans les réglages du téléphone pour les recevoir.",
        "Allow notifications in your phone settings to receive them.");
    } else if (pushState === "unsupported") {
      pushStateEl.textContent = t("Non supportées", "Not supported");
      pushHint.hidden = false;
      pushHint.textContent = t(
        "Sur iPhone : ajoutez cette page à l'écran d'accueil (iOS 16.4 ou plus), puis ouvrez-la depuis l'icône.",
        "On iPhone: add this page to your Home Screen (iOS 16.4+), then open it from the icon.");
    } else if (pushState === "unavailable") {
      pushStateEl.textContent = t("Bientôt disponibles", "Coming soon");
    } else if (pushState === "busy") {
      pushStateEl.textContent = t("Un instant…", "Working…");
    } else {
      pushStateEl.textContent = t("Désactivées", "Off");
    }
  }

  function setPushState(state) { pushState = state; syncPushState(); }

  function urlBase64ToUint8Array(base64String) {
    var padding = "=".repeat((4 - base64String.length % 4) % 4);
    var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = window.atob(base64);
    var output = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
    return output;
  }

  function refreshPushState() {
    if (!pushSupported) { setPushState("unsupported"); return; }
    if (Notification.permission === "denied") { setPushState("denied"); return; }
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (sub && Notification.permission === "granted") { setPushState("on"); return null; }
      // Not subscribed: probe backend so toggle shows "Coming soon" until Grok's endpoints are live.
      return fetch("/api/push/vapid-public-key", { credentials: "same-origin" })
        .then(function (res) { setPushState(res.ok ? "off" : "unavailable"); })
        .catch(function () { setPushState("unavailable"); });
    }).catch(function () { setPushState("unavailable"); });
  }

  function enablePush() {
    setPushState("busy");
    Notification.requestPermission().then(function (permission) {
      if (permission !== "granted") {
        setPushState(permission === "denied" ? "denied" : "off");
        return null;
      }
      return fetch("/api/push/vapid-public-key", { credentials: "same-origin" })
        .then(function (res) { if (!res.ok) throw new Error("no-key"); return res.json(); })
        .then(function (data) {
          var key = data && (data.publicKey || data.vapidPublicKey);
          if (!key) throw new Error("no-key");
          return navigator.serviceWorker.ready.then(function (reg) {
            return reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(key)
            });
          });
        })
        .then(function (subscription) {
          return fetch("/api/push/subscribe", {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ subscription: subscription.toJSON() })
          }).then(function (res) { if (!res.ok) throw new Error("subscribe-failed"); });
        })
        .then(function () { setPushState("on"); })
        .catch(function () { setPushState("unavailable"); });
    }).catch(function () { setPushState("off"); });
  }

  function disablePush() {
    setPushState("busy");
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) return null;
      var endpoint = sub.endpoint;
      // Best effort: tell backend, ignore failure (endpoint may not support DELETE yet).
      return fetch("/api/push/subscribe", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: endpoint, subscription: sub.toJSON() })
      }).catch(function () {}).then(function () { return sub.unsubscribe(); });
    }).then(function () { setPushState("off"); })
      .catch(function () { refreshPushState(); });
  }

  if (pushToggle) {
    pushToggle.addEventListener("click", function () {
      if (!pushSupported) { setPushState("unsupported"); return; }
      if (pushState === "on") disablePush();
      else if (pushState === "off") enablePush();
    });
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { scope: "/" })
      .then(refreshPushState)
      .catch(function () { if (pushBox) pushBox.hidden = true; });
  } else if (pushBox) {
    setPushState("unsupported");
  }


  /* Historique / audit trail (Van 2026-12-26). Backend: Grok
     GET /api/reservations/history, GET /api/reservations/:id/audit,
     POST /api/reservations/:id/restore (soft-delete). Graceful until live.
     Init-order: all state declared here at end; syncHistory guards. */
  var historyRows = null;
  var historyAuditRow = null;
  var historyAuditEntries = null;
  var deletedTakeoutOrders = null;
  function isCompleteDateFilter(value) {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var year = Number(value.slice(0, 4));
    if (year < 2020 || year > 2100) return false;
    var bits = value.split("-").map(Number);
    var dt = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2]));
    return dt.getUTCFullYear() === bits[0] && dt.getUTCMonth() === bits[1] - 1 && dt.getUTCDate() === bits[2];
  }
  function historyPanelOpen() {
    var panelEl = document.getElementById("history-panel");
    return !!(panelEl && !panelEl.hidden);
  }
  function refreshHistoryIfOpen() {
    if (historyPanelOpen() && typeof loadHistory === "function") loadHistory();
  }
  function historyEl(id) { return document.getElementById(id); }
  function syncHistory() {
    if (!historyRows && !historyAuditRow) return;
    renderHistoryRows();
    if (deletedTakeoutOrders) renderDeletedTakeoutHistory(deletedTakeoutOrders);
    if (historyAuditRow) renderHistoryAudit();
  }
  function historyUnavailable() {
    var st = historyEl("history-status");
    if (st) st.textContent = t("Historique bientôt disponible.", "History coming soon.");
  }
  function openHistoryPanel() {
    var panelEl = historyEl("history-panel");
    if (!panelEl) return;
    panelEl.hidden = false;
    var toggle = historyEl("history-toggle");
    if (toggle) toggle.setAttribute("aria-expanded", "true");
    var from = historyEl("history-from"), to = historyEl("history-to");
    if (from && !from.value) from.value = addDays(torontoToday(), -30);
    if (to && !to.value) to.value = torontoToday();
    panelEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function loadHistory() {
    var st = historyEl("history-status");
    if (st) st.textContent = t("Recherche en cours…", "Searching…");
    var params = new URLSearchParams();
    var q = historyEl("history-q"), from = historyEl("history-from"), to = historyEl("history-to");
    if (q && q.value.trim()) params.set("q", q.value.trim());
    if (from && from.value) params.set("from", from.value);
    if (to && to.value) params.set("to", to.value);
    params.set("include_deleted", "1");
    params.set("limit", "200");
    fetch("/api/reservations/history?" + params.toString(), { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) { showLogin(); return null; }
        if (res.status === 404 || res.status === 501 || res.status === 503) { historyUnavailable(); return null; }
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result) return;
        if (!result.ok) { historyUnavailable(); return; }
        historyRows = result.data.reservations || result.data.rows || [];
        if (st) st.textContent = historyRows.length + " " + t("réservation(s)", "reservation(s)");
        renderHistoryRows();
        loadDeletedTakeoutHistory();
      })
      .catch(function () { historyUnavailable(); });
  }
  function takeoutHistoryMatches(order, query) {
    if (!query) return true;
    var hay = [order.orderCode, order.customerName, order.phone, order.email].join(" ").toLowerCase();
    return hay.indexOf(query.toLowerCase()) !== -1;
  }
  function takeoutHistoryDate(order) {
    var raw = order.pickupDate || order.pickup_date || order.createdAt || order.created_at || "";
    raw = String(raw);
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    var ms = Date.parse(raw);
    if (!isNaN(ms)) {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
    }
    return "";
  }
  function takeoutHistoryInRange(order, from, to) {
    if (!from && !to) return true;
    var day = takeoutHistoryDate(order);
    if (!day) return true;
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
  }
  function loadDeletedTakeoutHistory() {
    var box = historyEl("history-takeout");
    if (!box) return;
    if (!TAKEOUT_ADMIN_ON) { box.innerHTML = ""; return; }
    var fromEl = historyEl("history-from"), toEl = historyEl("history-to");
    var from = fromEl && isCompleteDateFilter(fromEl.value) ? fromEl.value : "";
    var to = toEl && isCompleteDateFilter(toEl.value) ? toEl.value : "";
    // Date range is applied client-side below so it works whether or not the API supports from/to.
    fetch("/api/takeout/orders?deleted=1", { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) { showLogin(); return null; }
        return res.ok ? res.json() : { orders: [] };
      })
      .then(function (data) {
        if (!data) return;
        var q = historyEl("history-q");
        var query = q && q.value.trim() ? q.value.trim() : "";
        deletedTakeoutOrders = (data.orders || []).filter(function (order) {
          return takeoutHistoryMatches(order, query) && takeoutHistoryInRange(order, from, to);
        });
        renderDeletedTakeoutHistory(deletedTakeoutOrders);
      })
      .catch(function () { box.innerHTML = ""; });
  }
  function renderDeletedTakeoutHistory(orders) {
    var box = historyEl("history-takeout");
    if (!box) return;
    box.innerHTML = "";
    var heading = document.createElement("h3");
    heading.textContent = t("Commandes supprimées", "Deleted takeout orders");
    box.appendChild(heading);
    if (!orders.length) {
      var none = document.createElement("p");
      none.className = "history-meta";
      none.textContent = t("Aucune commande supprimée.", "No deleted takeout orders.");
      box.appendChild(none);
      return;
    }
    orders.forEach(function (order) {
      var el = document.createElement("div");
      el.className = "history-row is-deleted";
      var title = document.createElement("strong");
      title.textContent = (order.orderCode || "") + " · " + (order.customerName || "");
      var meta = document.createElement("span");
      meta.className = "history-meta";
      meta.textContent = [formatPickupWhen(order.pickupDate, order.pickupTime), order.phone || "", orderStatusLabel(order.status)].filter(Boolean).join(" · ");
      var badge = document.createElement("span");
      badge.className = "history-badge";
      badge.textContent = t("Supprimée", "Deleted");
      var restore = document.createElement("button");
      restore.type = "button";
      restore.className = "btn btn-primary history-restore";
      restore.textContent = t("Restaurer", "Restore");
      if (restoreInFlight["takeout:" + order.id]) {
        restore.disabled = true;
        restore.textContent = t("Restauration…", "Restoring…");
      }
      restore.addEventListener("click", function (event) {
        event.stopPropagation();
        if (restoreInFlight["takeout:" + order.id]) return;
        restoreInFlight["takeout:" + order.id] = true;
        restore.disabled = true;
        restore.textContent = t("Restauration…", "Restoring…");
        fetch("/api/takeout/orders/" + encodeURIComponent(order.id) + "/restore", { method: "POST", credentials: "same-origin" })
          .then(function (res) { if (!res.ok) throw new Error("restore"); })
          .then(function () {
            delete restoreInFlight["takeout:" + order.id];
            showBanner(t("Commande restaurée.", "Order restored."));
            loadHistory();
            loadTakeoutOrders();
          })
          .catch(function () {
            delete restoreInFlight["takeout:" + order.id];
            restore.disabled = false;
            restore.textContent = t("Restaurer", "Restore");
            showBanner(t("La commande n'a pas pu être restaurée.", "The order could not be restored."));
          });
      });
      el.appendChild(title);
      el.appendChild(meta);
      el.appendChild(badge);
      el.appendChild(restore);
      box.appendChild(el);
    });
  }
  function renderHistoryRows() {
    var box = historyEl("history-results");
    if (!box || !historyRows) return;
    box.innerHTML = "";
    if (!historyRows.length) {
      var p = document.createElement("p");
      p.className = "history-meta";
      p.textContent = t("Aucune réservation trouvée.", "No reservations found.");
      box.appendChild(p);
      return;
    }
    historyRows.forEach(function (row) {
      var deleted = !!(row.deleted_at || row.deletedAt);
      var el = document.createElement("div");
      el.className = "history-row" + (deleted ? " is-deleted" : "");
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      var title = document.createElement("strong");
      title.textContent = (row.confirmationCode ? row.confirmationCode + " · " : "") + (row.name || "");
      var meta = document.createElement("span");
      meta.className = "history-meta";
      meta.textContent = [row.date, row.time ? formatTime(row.time) : "", row.partySize ? row.partySize + " " + t("pers.", "guests") : "",
        row.phone ? formatPhone(row.phone) : "", statusLabel(row.status),
        rowTables(row).length ? t("Tables ", "Tables ") + rowTables(row).join(", ") : ""].filter(Boolean).join(" · ");
      el.appendChild(title);
      el.appendChild(meta);
      if (deleted) {
        var badge = document.createElement("span");
        badge.className = "history-badge";
        badge.textContent = t("Supprimée", "Deleted");
        el.appendChild(badge);
        var restore = document.createElement("button");
        restore.type = "button";
        restore.className = "btn btn-primary history-restore";
        restore.textContent = t("Restaurer", "Restore");
        if (restoreInFlight["res:" + row.id]) {
          restore.disabled = true;
          restore.textContent = t("Restauration…", "Restoring…");
        }
        restore.addEventListener("click", function (event) {
          event.stopPropagation();
          if (restoreInFlight["res:" + row.id]) return;
          restoreInFlight["res:" + row.id] = true;
          restore.disabled = true;
          restore.textContent = t("Restauration…", "Restoring…");
          fetch("/api/reservations/" + encodeURIComponent(row.id) + "/restore", { method: "POST", credentials: "same-origin" })
            .then(function (res) { if (!res.ok) throw new Error("restore"); })
            .then(function () {
              delete restoreInFlight["res:" + row.id];
              showBanner(t("Réservation restaurée.", "Reservation restored."));
              loadHistory();
              load({ forceRender: true });
            })
            .catch(function () {
              delete restoreInFlight["res:" + row.id];
              restore.disabled = false;
              restore.textContent = t("Restaurer", "Restore");
              historyUnavailable();
            });
        });
        el.appendChild(restore);
      }
      el.addEventListener("click", function () { openHistoryAudit(row); });
      el.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openHistoryAudit(row); }
      });
      box.appendChild(el);
    });
  }
  function auditActionLabel(action) {
    var labels = {
      create: t("Créée", "Created"), update: t("Modifiée", "Updated"),
      status: t("Statut changé", "Status changed"), tables: t("Tables changées", "Tables changed"),
      arrived: t("Arrivée marquée", "Arrived marked"), delete: t("Supprimée", "Deleted"),
      restore: t("Restaurée", "Restored"), scan_import: t("Importée par scan", "Imported by scan")
    };
    return labels[action] || action || "";
  }
  function openHistoryAudit(row) {
    openHistoryPanel();
    historyAuditRow = row;
    historyAuditEntries = null;
    renderHistoryAudit();
    fetch("/api/reservations/" + encodeURIComponent(row.id) + "/audit", { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 404 || res.status === 501 || res.status === 503) return null;
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result || !result.ok) { historyAuditEntries = []; renderHistoryAudit(true); return; }
        historyAuditEntries = result.data.entries || result.data.audit || [];
        renderHistoryAudit();
      })
      .catch(function () { historyAuditEntries = []; renderHistoryAudit(true); });
  }
  function renderHistoryAudit(unavailable) {
    var box = historyEl("history-audit");
    if (!box || !historyAuditRow) return;
    box.hidden = false;
    box.innerHTML = "";
    var h = document.createElement("h3");
    h.textContent = t("Historique — ", "History — ") + (historyAuditRow.name || "");
    box.appendChild(h);
    if (historyAuditEntries === null) {
      var loading = document.createElement("p");
      loading.className = "history-meta";
      loading.textContent = t("Chargement…", "Loading…");
      box.appendChild(loading);
      return;
    }
    if (unavailable || !historyAuditEntries.length) {
      var none = document.createElement("p");
      none.className = "history-meta";
      none.textContent = unavailable
        ? t("Journal bientôt disponible.", "Audit log coming soon.")
        : t("Aucune entrée au journal.", "No audit entries.");
      box.appendChild(none);
      return;
    }
    historyAuditEntries.forEach(function (entry) {
      var el = document.createElement("div");
      el.className = "audit-entry";
      var title = document.createElement("strong");
      title.textContent = auditActionLabel(entry.action);
      var meta = document.createElement("span");
      meta.className = "history-meta";
      var when = entry.created_at || entry.createdAt || "";
      var whenLabel = when ? new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA",
        { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" }).format(new Date(when)) : "";
      meta.textContent = [whenLabel, entry.actor || "", entry.source || ""].filter(Boolean).join(" · ");
      el.appendChild(title);
      el.appendChild(meta);
      var snap = entry.snapshot;
      if (snap && typeof snap === "object") {
        var detail = document.createElement("span");
        detail.className = "history-meta";
        detail.textContent = [snap.date, snap.time ? formatTime(snap.time) : "",
          snap.partySize ? snap.partySize + " " + t("pers.", "guests") : "",
          snap.status ? statusLabel(snap.status) : "",
          rowTables(snap).length ? t("Tables ", "Tables ") + rowTables(snap).join(", ") : ""].filter(Boolean).join(" · ");
        if (detail.textContent) el.appendChild(detail);
      }
      box.appendChild(el);
    });
  }
  var historyToggle = historyEl("history-toggle");
  if (historyToggle) historyToggle.addEventListener("click", function () {
    var panelEl = historyEl("history-panel");
    if (panelEl && !panelEl.hidden) {
      panelEl.hidden = true;
      historyToggle.setAttribute("aria-expanded", "false");
      return;
    }
    openHistoryPanel();
    loadHistory();
  });
  var historySearch = historyEl("history-search");
  if (historySearch) historySearch.addEventListener("click", loadHistory);
  var historyQ = historyEl("history-q");
  if (historyQ) historyQ.addEventListener("keydown", function (event) {
    if (event.key === "Enter") { event.preventDefault(); loadHistory(); }
  });


  /* Fermetures / blocked dates (Van 2026-12-26). Admin blocks a date
     (equipment failure, exceptional closure): online bookings refused
     server-side by the Worker; manual staff bookings warn but allow.
     Backend (Grok): GET /api/blocked-dates (public, guestMessage only),
     GET/POST /api/admin/blocked-dates, DELETE /api/admin/blocked-dates/:date.
     Graceful "bientôt disponible" until live. State at end + guards for
     init-order (setLang runs before this section executes). */
  var blockedRows = null; // [{date, reason, guestMessage}] admin view
  function closuresEl(id) { return document.getElementById(id); }
  function isBlockedDate(dateStr) {
    return !!(blockedRows && blockedRows.some(function (r) { return r.date === dateStr; }));
  }
  function syncClosures() { if (blockedRows) renderClosures(); syncManualBlockedWarn(); }
  function syncManualBlockedWarn() {
    var warn = closuresEl("manual-blocked-warn");
    if (!warn) return;
    var dateEl = document.getElementById("manual-date");
    var date = dateEl ? dateEl.value : "";
    var show = !!(date && isBlockedDate(date));
    warn.hidden = !show;
    warn.textContent = show ? t(
      "⚠ Date bloquée (fermeture) : les réservations en ligne sont refusées ce jour-là. Vous pouvez quand même enregistrer cette réservation manuelle.",
      "⚠ Blocked date (closure): online reservations are refused that day. You can still save this manual reservation.") : "";
  }
  function closuresUnavailable() {
    var st = closuresEl("closures-status");
    if (st) st.textContent = t("Fermetures bientôt disponibles.", "Closures coming soon.");
  }
  function formatClosureDate(dateStr) {
    var bits = String(dateStr).split("-").map(Number);
    return new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA",
      { timeZone: "America/Toronto", weekday: "long", year: "numeric", month: "long", day: "numeric" })
      .format(new Date(Date.UTC(bits[0], bits[1] - 1, bits[2], 17)));
  }
  function loadClosures() {
    fetch("/api/admin/blocked-dates", { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) { showLogin(); return null; }
        if (!res.ok) { closuresUnavailable(); return null; }
        return res.json();
      })
      .then(function (data) {
        if (!data) return;
        blockedRows = (data.blockedDates || data.dates || data.rows || []).map(function (r) {
          return typeof r === "string" ? { date: r, reason: "", guestMessage: "" }
            : { date: r.date, reason: r.reason || "", guestMessage: r.guestMessage || r.guest_message || "" };
        }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
        var st = closuresEl("closures-status");
        if (st) st.textContent = "";
        renderClosures();
        renderManualCalendar();
      })
      .catch(closuresUnavailable);
  }
  function renderClosures() {
    var box = closuresEl("closures-list");
    if (!box || !blockedRows) return;
    box.innerHTML = "";
    var upcoming = blockedRows.filter(function (r) { return r.date >= torontoToday(); });
    if (!upcoming.length) {
      var p = document.createElement("p");
      p.className = "history-meta";
      p.textContent = t("Aucune date bloquée à venir.", "No upcoming blocked dates.");
      box.appendChild(p);
      return;
    }
    upcoming.forEach(function (row) {
      var el = document.createElement("div");
      el.className = "history-row closure-row";
      var title = document.createElement("strong");
      title.textContent = "🚫 " + formatClosureDate(row.date);
      el.appendChild(title);
      var bits = [];
      if (row.reason) bits.push(t("Raison : ", "Reason: ") + row.reason);
      if (row.guestMessage) bits.push(t("Message clients : ", "Guest message: ") + row.guestMessage);
      if (bits.length) {
        var meta = document.createElement("span");
        meta.className = "history-meta";
        meta.textContent = bits.join(" · ");
        el.appendChild(meta);
      }
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-ghost history-restore";
      remove.textContent = t("Débloquer", "Unblock");
      remove.addEventListener("click", function () {
        if (!window.confirm(t("Débloquer le ", "Unblock ") + formatClosureDate(row.date) + t(" ? Les réservations en ligne seront de nouveau possibles.", "? Online reservations will be possible again."))) return;
        remove.disabled = true;
        fetch("/api/admin/blocked-dates/" + encodeURIComponent(row.date),
          { method: "DELETE", credentials: "same-origin" })
          .then(function (res) { if (!res.ok) throw new Error("unblock"); })
          .then(function () { showBanner(t("Date débloquée.", "Date unblocked.")); loadClosures(); })
          .catch(function () { remove.disabled = false; closuresUnavailable(); });
      });
      el.appendChild(remove);
      box.appendChild(el);
    });
  }
  function addClosure() {
    var dateEl = closuresEl("closure-date");
    var date = dateEl ? dateEl.value : "";
    var st = closuresEl("closures-status");
    if (!date) { if (st) st.textContent = t("Choisissez une date.", "Choose a date."); return; }
    if (date < torontoToday()) { if (st) st.textContent = t("Cette date est déjà passée.", "That date has already passed."); return; }
    if (isBlockedDate(date)) { if (st) st.textContent = t("Cette date est déjà bloquée.", "That date is already blocked."); return; }
    var btn = closuresEl("closure-add");
    if (btn) btn.disabled = true;
    // Warn (don't auto-cancel) if reservations already exist that day.
    fetch("/api/reservations?date=" + encodeURIComponent(date), { credentials: "same-origin" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .catch(function () { return null; })
      .then(function (data) {
        var rows = data ? (data.reservations || data.rows || []) : [];
        var active = rows.filter(function (r) { return r.status !== "cancelled" && !r.deleted_at && !r.deletedAt; });
        if (active.length && !window.confirm(
          active.length + t(" réservation(s) déjà ce jour-là. Bloquer quand même ? Elles ne seront pas annulées automatiquement.",
            " reservation(s) already that day. Block anyway? They will not be cancelled automatically."))) {
          if (btn) btn.disabled = false;
          return null;
        }
        return fetch("/api/admin/blocked-dates", {
          method: "POST", credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            date: date,
            reason: (closuresEl("closure-reason") || {}).value ? closuresEl("closure-reason").value.trim() : "",
            guestMessage: (closuresEl("closure-guest") || {}).value ? closuresEl("closure-guest").value.trim() : "",
          }),
        });
      })
      .then(function (res) {
        if (!res) return;
        if (!res.ok) throw new Error("block");
        showBanner(t("Date bloquée : réservations en ligne refusées ce jour-là.", "Date blocked: online reservations refused that day."));
        if (dateEl) dateEl.value = "";
        var r = closuresEl("closure-reason"); if (r) r.value = "";
        var g = closuresEl("closure-guest"); if (g) g.value = "";
        loadClosures();
      })
      .catch(closuresUnavailable)
      .then(function () { if (btn) btn.disabled = false; });
  }
  var closuresToggle = closuresEl("closures-toggle");
  if (closuresToggle) closuresToggle.addEventListener("click", function () {
    var panelEl = closuresEl("closures-panel");
    if (!panelEl) return;
    if (!panelEl.hidden) {
      panelEl.hidden = true;
      closuresToggle.setAttribute("aria-expanded", "false");
      return;
    }
    panelEl.hidden = false;
    closuresToggle.setAttribute("aria-expanded", "true");
    var dateEl = closuresEl("closure-date");
    if (dateEl) { dateEl.min = torontoToday(); if (!dateEl.value) dateEl.value = torontoToday(); }
    panelEl.scrollIntoView({ behavior: "smooth", block: "start" });
    loadClosures();
  });
  var closureAdd = closuresEl("closure-add");
  if (closureAdd) closureAdd.addEventListener("click", addClosure);

  function moneyCents(cents) {
    return (Number(cents || 0) / 100).toFixed(2).replace(".", ",") + " $";
  }
  function orderStatusLabel(status) {
    if (status === "confirmed") return t("Confirmée", "Confirmed");
    if (status === "ready") return t("Prête", "Ready");
    if (status === "cancelled") return t("Refusée", "Declined");
    return t("En attente", "Pending");
  }
  function pickupSlots() {
    var slots = [];
    for (var minutes = 17 * 60; minutes <= 20 * 60; minutes += 15) {
      slots.push(String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0"));
    }
    return slots;
  }
  function selectedPickupTime(order) {
    var slots = pickupSlots();
    var requested = typeof order.pickupTime === "string" ? order.pickupTime.trim() : "";
    if (slots.indexOf(requested) !== -1) return requested;
    return slots[0];
  }
  function pickupTimeSelectHtml(order) {
    var current = selectedPickupTime(order);
    var html = "<label>" + t("Heure de ramassage", "Pickup time") + "<select data-pickup=\"" + escapeHtml(order.id) + "\">";
    pickupSlots().forEach(function (value) {
      html += "<option value=\"" + value + "\"" + (value === current ? " selected" : "") + ">" + formatTime(value) + "</option>";
    });
    return html + "</select></label>";
  }
  function takeoutReadyBody(order) {
    if (order.lang === "en") {
      return "Hi " + order.customerName + ", your Bali-Lotus order (" + order.orderCode + ") is ready for pickup at 3185 chemin Sainte-Foy. Pay at pickup. Thank you!";
    }
    return "Bonjour " + order.customerName + ", votre commande Bali-Lotus (" + order.orderCode + ") est prête pour ramassage au 3185, chemin Sainte-Foy. Paiement sur place. Merci!";
  }
  function takeoutSmsHref(order) {
    var digits = phoneDigits(order.phone);
    var body = encodeURIComponent(takeoutReadyBody(order));
    var ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return "sms:+1" + digits + (ios ? "&body=" : "?body=") + body;
  }
  function openTakeoutSms(order) {
    var link = document.createElement("a");
    link.href = takeoutSmsHref(order);
    link.setAttribute("aria-hidden", "true");
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  function setAdminMode(mode) {
    if (!TAKEOUT_ADMIN_ON) mode = "reservations";
    adminMode = mode;
    var tabs = document.querySelector(".admin-mode-tabs");
    var reservations = document.getElementById("reservations-view");
    var orders = document.getElementById("orders-panel");
    var tabRes = document.getElementById("tab-reservations");
    var tabOrders = document.getElementById("tab-orders");
    if (tabs) tabs.hidden = !TAKEOUT_ADMIN_ON;
    if (reservations) reservations.hidden = mode !== "reservations";
    if (orders) orders.hidden = !TAKEOUT_ADMIN_ON || mode !== "orders";
    if (tabRes) tabRes.setAttribute("aria-selected", mode === "reservations" ? "true" : "false");
    if (tabOrders) tabOrders.setAttribute("aria-selected", mode === "orders" ? "true" : "false");
    syncAdminHeading();
  }
  function syncTakeoutBadges() {
    var resBadge = document.getElementById("badge-reservations");
    var orderBadge = document.getElementById("badge-orders");
    if (resBadge) {
      resBadge.hidden = !pendingAllCount;
      resBadge.textContent = pendingAllCount ? String(pendingAllCount) : "";
    }
    if (orderBadge) {
      orderBadge.hidden = !takeoutPendingCount;
      orderBadge.textContent = takeoutPendingCount ? String(takeoutPendingCount) : "";
    }
  }
  function emailPreviewText(preview, order) {
    if (!preview) return "";
    var text = (preview.subject ? preview.subject + "\n\n" : "") + (preview.text || "");
    var code = order && order.orderCode ? String(order.orderCode) : "";
    if (code) text = text.replace(/\bBT-[A-Z0-9]+\b/g, code);
    return text;
  }
  function previewKey(order) {
    return String((order && (order.id || order.orderCode)) || "");
  }
  function captureOpenEmailPreviews() {
    var listEl = document.getElementById("orders-list");
    if (!listEl) return;
    listEl.querySelectorAll("details.order-emails").forEach(function (details) {
      var card = details.closest("[data-order]");
      var key = card ? card.getAttribute("data-order") : "";
      if (!key) return;
      if (details.open) openEmailPreviews[key] = true;
      else delete openEmailPreviews[key];
    });
  }
  function renderTakeoutOrders() {
    var listEl = document.getElementById("orders-list");
    var emptyEl = document.getElementById("orders-empty");
    if (!listEl) return;
    captureOpenEmailPreviews();
    takeoutPendingCount = takeoutOrders.filter(function (order) { return order.status === "pending"; }).length;
    syncTakeoutBadges();
    if (typeof renderPendingBanner === "function") renderPendingBanner();
    if (!takeoutOrders.length) {
      listEl.innerHTML = "";
      if (emptyEl) { emptyEl.hidden = false; emptyEl.textContent = t("Aucune commande pour emporter.", "No takeout orders."); }
      return;
    }
    if (emptyEl) emptyEl.hidden = true;
    listEl.innerHTML = takeoutOrders.map(function (order) {
      var items = (order.items || []).map(function (item) {
        var choice = item.comboChoiceNameFr ? " — " + escapeHtml(item.comboChoiceNameFr) : "";
        return "<li>" + escapeHtml(item.qty) + " × " + escapeHtml(item.nameFr) + choice + " · " + moneyCents(item.lineTotalCents) + "</li>";
      }).join("");
      var pickup = order.pickupDate || order.pickupTime
        ? "<p class=\"order-meta\">" + t("Ramassage", "Pickup") + " : " + escapeHtml(formatPickupWhen(order.pickupDate, order.pickupTime)) + "</p>"
        : "";
      var actions = "";
      if (order.status === "pending") {
        actions += pickupTimeSelectHtml(order);
        var actionBusy = !!takeoutActionInFlight[order.id] || takeoutDeleteInFlightId === order.id;
        actions += "<button type=\"button\" class=\"btn btn-primary\" data-confirm=\"" + escapeHtml(order.id) + "\"" + (actionBusy ? " disabled" : "") + ">" + t("Confirmer", "Confirm") + "</button>";
        actions += "<button type=\"button\" class=\"btn btn-ghost\" data-cancel=\"" + escapeHtml(order.id) + "\"" + (actionBusy ? " disabled" : "") + ">" + t("Refuser", "Decline") + "</button>";
      }
      if (order.status === "pending" || order.status === "confirmed") {
        var readyBusy = !!takeoutActionInFlight[order.id];
        actions += "<button type=\"button\" class=\"btn btn-primary\" data-ready=\"" + escapeHtml(order.id) + "\"" + (readyBusy ? " disabled" : "") + ">" + t("Prête (SMS)", "Ready (SMS)") + "</button>";
      }
      if (order.status === "ready") {
        actions += "<a class=\"btn btn-ghost\" data-sms-ready=\"" + escapeHtml(order.id) + "\" href=\"" + escapeHtml(takeoutSmsHref(order)) + "\">" + t("SMS prête", "Ready SMS") + "</a>";
      }
      var takeoutConfirming = pendingTakeoutDeleteId === order.id;
      var takeoutBusy = takeoutDeleteInFlightId === order.id;
      actions += "<button type=\"button\" class=\"btn btn-ghost danger" + (takeoutConfirming ? " is-confirming" : "") + "\" data-delete-order=\"" + escapeHtml(order.id) + "\" aria-pressed=\"" + (takeoutConfirming ? "true" : "false") + "\"" + (takeoutBusy ? " disabled" : "") + ">" + (takeoutBusy ? t("Suppression…", "Deleting…") : (takeoutConfirming ? t("Confirmer ?", "Confirm?") : t("Supprimer", "Delete"))) + "</button>";
      var previews = order.emailPreviews || {};
      var emails = "<details class=\"order-emails\"" + (openEmailPreviews[previewKey(order)] ? " open" : "") + "><summary>" + t("Courriels (aperçu)", "Emails (preview)") + "</summary>";
      if (previews.customerPending) emails += "<h4>" + t("Client — en attente", "Customer — pending") + "</h4><pre>" + escapeHtml(emailPreviewText(previews.customerPending, order)) + "</pre>";
      if (previews.managerAlert) emails += "<h4>" + t("Alerte gérant", "Manager alert") + "</h4><pre>" + escapeHtml(emailPreviewText(previews.managerAlert, order)) + "</pre>";
      if (previews.customerConfirmed) emails += "<h4>" + t("Client — confirmée", "Customer — confirmed") + "</h4><pre>" + escapeHtml(emailPreviewText(previews.customerConfirmed, order)) + "</pre>";
      if (previews.cancelled) emails += "<h4>" + t("Client — refusée", "Customer — cancelled") + "</h4><pre>" + escapeHtml(emailPreviewText(previews.cancelled, order)) + "</pre>";
      if (previews.customerReady) emails += "<h4>" + t("Client — prête", "Customer — ready") + "</h4><pre>" + escapeHtml(emailPreviewText(previews.customerReady, order)) + "</pre>";
      if (previews.ready) emails += "<h4>" + t("Client — prête", "Customer — ready") + "</h4><pre>" + escapeHtml(emailPreviewText(previews.ready, order)) + "</pre>";
      emails += "</details>";
      return "<article class=\"order-card\" data-order=\"" + escapeHtml(order.id) + "\">" +
        "<div class=\"order-card-head\"><p class=\"order-code\">" + escapeHtml(order.orderCode) + "</p><span class=\"order-status is-" + escapeHtml(safeOrderStatus(order.status)) + "\">" + orderStatusLabel(order.status) + "</span></div>" +
        "<p class=\"order-meta\">" + escapeHtml(formatOrderStamp(order.createdAt || order.created_at || "")) + "</p>" +
        "<p class=\"order-meta\">" + escapeHtml(order.customerName) + " · <a href=\"tel:" + escapeHtml(order.phone) + "\">" + escapeHtml(order.phone) + "</a> · " + escapeHtml(order.email) + "</p>" +
        "<ul class=\"order-items\">" + items + "</ul>" +
        (order.notes ? "<p class=\"order-note\">" + escapeHtml(order.notes) + "</p>" : "") +
        "<p class=\"order-totals\">" + t("Sous-total", "Subtotal") + " " + moneyCents(order.subtotalCents) + " · TPS " + moneyCents(order.gstCents) + " · TVQ " + moneyCents(order.qstCents) + " · Total " + moneyCents(order.totalCents) + "</p>" +
        pickup +
        "<div class=\"order-actions\">" + actions + "</div>" +
        emails +
        "</article>";
    }).join("");
  }
  function safeOrderStatus(status) {
    return status === "confirmed" || status === "ready" || status === "cancelled" || status === "pending" ? status : "pending";
  }
  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function takeoutOrdersFingerprint(orders) {
    return (orders || []).map(function (order) {
      return [order.id, order.orderCode, order.status, order.pickupDate, order.pickupTime, order.deleted_at || order.deletedAt || "", order.customerName, order.phone, order.totalCents, JSON.stringify(order.emailPreviews || {})].join(":");
    }).join("|");
  }
  function loadTakeoutOrders() {
    if (!TAKEOUT_ADMIN_ON || panel.hidden) return;
    fetch("/api/takeout/orders", { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) { showLogin(); return null; }
        if (!res.ok) throw new Error("poll");
        return res.json();
      })
      .then(function (data) {
        if (!data) return;
        takeoutPollOk = true;
        syncLiveState();
        var next = data.orders || [];
        var fingerprint = takeoutOrdersFingerprint(next);
        takeoutOrders = next;
        if (fingerprint !== renderedTakeoutFingerprint) {
          renderedTakeoutFingerprint = fingerprint;
          renderTakeoutOrders();
        }
      })
      .catch(function () {
        takeoutPollOk = false;
        syncLiveState();
      });
  }
  function removeTakeoutOrder(id) {
    takeoutDeleteInFlightId = id;
    renderTakeoutOrders();
    fetch("/api/takeout/orders/" + encodeURIComponent(id), { method: "DELETE", credentials: "same-origin" })
      .then(function (res) {
        takeoutDeleteInFlightId = "";
        if (!res.ok) throw new Error("delete");
        showBanner("");
        loadTakeoutOrders();
        refreshHistoryIfOpen();
      })
      .catch(function () {
        takeoutDeleteInFlightId = "";
        showBanner(t("La commande n'a pas pu être supprimée.", "The order could not be deleted."));
        loadTakeoutOrders();
      });
  }
  function patchTakeout(id, body) {
    return fetch("/api/takeout/orders/" + encodeURIComponent(id), {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); });
  }
  var tabReservations = document.getElementById("tab-reservations");
  var tabOrders = document.getElementById("tab-orders");
  if (tabReservations) tabReservations.addEventListener("click", function () { setAdminMode("reservations"); });
  if (tabOrders) tabOrders.addEventListener("click", function () { if (!TAKEOUT_ADMIN_ON) return; setAdminMode("orders"); loadTakeoutOrders(); });
  if (typeof setAdminMode === "function") setAdminMode("reservations");
  var ordersList = document.getElementById("orders-list");
  if (ordersList) ordersList.addEventListener("toggle", function (e) {
    var details = e.target;
    if (!details || !details.classList || !details.classList.contains("order-emails")) return;
    var card = details.closest("[data-order]");
    var key = card ? card.getAttribute("data-order") : "";
    if (!key) return;
    if (details.open) openEmailPreviews[key] = true;
    else delete openEmailPreviews[key];
  }, true);
  if (ordersList) ordersList.addEventListener("click", function (e) {
    var confirmBtn = e.target.closest("[data-confirm]");
    var cancelBtn = e.target.closest("[data-cancel]");
    var readyBtn = e.target.closest("[data-ready]");
    var deleteBtn = e.target.closest("[data-delete-order]");
    if (deleteBtn) {
      var deleteId = deleteBtn.getAttribute("data-delete-order");
      if (takeoutDeleteInFlightId) return;
      if (pendingTakeoutDeleteId === deleteId) {
        if (pendingTakeoutDeleteTimer) clearTimeout(pendingTakeoutDeleteTimer);
        pendingTakeoutDeleteTimer = 0;
        pendingTakeoutDeleteId = "";
        removeTakeoutOrder(deleteId);
        return;
      }
      if (pendingTakeoutDeleteTimer) clearTimeout(pendingTakeoutDeleteTimer);
      pendingTakeoutDeleteId = deleteId;
      pendingTakeoutDeleteTimer = setTimeout(function () {
        pendingTakeoutDeleteTimer = 0;
        if (pendingTakeoutDeleteId !== deleteId) return;
        pendingTakeoutDeleteId = "";
        renderTakeoutOrders();
      }, 5000);
      renderTakeoutOrders();
      return;
    }
    if (confirmBtn) {
      var confirmId = confirmBtn.getAttribute("data-confirm");
      if (takeoutActionInFlight[confirmId]) return;
      takeoutActionInFlight[confirmId] = true;
      confirmBtn.disabled = true;
      var timeInput = null;
      ordersList.querySelectorAll("[data-pickup]").forEach(function (el) {
        if (!timeInput && el.getAttribute("data-pickup") === confirmId) timeInput = el;
      });
      var currentOrder = takeoutOrders.find(function (order) { return order.id === confirmId; });
      patchTakeout(confirmId, { status: "confirmed", pickupTime: timeInput ? timeInput.value : "", pickupDate: currentOrder && currentOrder.pickupDate ? currentOrder.pickupDate : "" }).then(function (result) {
        if (!result.ok) throw new Error("confirm");
        loadTakeoutOrders();
      }).catch(function () {
        showBanner(t("La commande n'a pas pu être confirmée.", "The order could not be confirmed."));
      }).then(function () {
        delete takeoutActionInFlight[confirmId];
        renderTakeoutOrders();
      });
      return;
    }
    if (cancelBtn) {
      var cancelId = cancelBtn.getAttribute("data-cancel");
      if (takeoutActionInFlight[cancelId]) return;
      takeoutActionInFlight[cancelId] = true;
      cancelBtn.disabled = true;
      patchTakeout(cancelBtn.getAttribute("data-cancel"), { status: "cancelled" }).then(function (result) {
        if (!result.ok) throw new Error("cancel");
        loadTakeoutOrders();
      }).catch(function () {
        showBanner(t("La commande n'a pas pu être refusée.", "The order could not be declined."));
      }).then(function () {
        delete takeoutActionInFlight[cancelId];
        renderTakeoutOrders();
      });
      return;
    }
    if (readyBtn) {
      e.preventDefault();
      var readyId = readyBtn.getAttribute("data-ready");
      if (takeoutActionInFlight[readyId]) return;
      takeoutActionInFlight[readyId] = true;
      readyBtn.disabled = true;
      var current = takeoutOrders.find(function (order) { return order.id === readyId; });
      patchTakeout(readyId, { status: "ready" }).then(function (result) {
        if (!result.ok) throw new Error("ready");
        var order = result.data.order || current;
        loadTakeoutOrders();
        if (order) openTakeoutSms(order);
      }).catch(function () {
        showBanner(t("La commande n'a pas pu être marquée prête.", "The order could not be marked ready."));
      }).then(function () {
        delete takeoutActionInFlight[readyId];
        renderTakeoutOrders();
      });
    }
  });

  fetch("/api/staff/session", { credentials: "same-origin" })
    .then(function (res) { return res.json(); })
    .then(function (data) { if (data.authenticated) showPanel(); else showLogin(); });
})();
