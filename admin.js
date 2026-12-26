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
  var dataEpoch = 0;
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
    if (lastUpdatedAt) document.getElementById("admin-updated").textContent = updatedLabel();
    if (typeof syncPushState === "function") syncPushState();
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
  var TABLES = ["1","2","3","4a","4b","5a","5b","6","7","8","9","10","11","12","13","14","15","16","17","18","19","20","21","22","23","24","25","26"];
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
  var viewCardsBtn = document.getElementById("view-cards");
  var viewTableBtn = document.getElementById("view-table");
  if (viewCardsBtn) viewCardsBtn.addEventListener("click", function () { setViewMode("cards"); });
  if (viewTableBtn) viewTableBtn.addEventListener("click", function () { setViewMode("table"); });
  syncViewToggle();

  function formatTime(hhmm) {
    var h = Number(hhmm.slice(0, 2));
    var m = hhmm.slice(3);
    if (lang() === "fr") return h + " h " + m;
    return (h % 12 || 12) + ":" + m + " " + (h >= 12 ? "PM" : "AM");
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

  function formatDay(dateStr) {
    var bits = dateStr.split("-").map(Number);
    return new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA", {
      timeZone: "America/Toronto", weekday: "long", year: "numeric", month: "long", day: "numeric",
    }).format(new Date(Date.UTC(bits[0], bits[1] - 1, bits[2], 17)));
  }

  function syncDateButtons() {
    var value = document.getElementById("filter-date").value;
    var today = torontoToday();
    document.getElementById("date-today").setAttribute("aria-pressed", value === today ? "true" : "false");
    document.getElementById("date-tomorrow").setAttribute("aria-pressed", value === addDays(today, 1) ? "true" : "false");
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

    var breakdown = document.getElementById("time-breakdown");
    breakdown.innerHTML = "";
    var heading = document.createElement("h2");
    heading.textContent = t("Par heure", "By time");
    breakdown.appendChild(heading);

    if (!rows.length) {
      var emptyNote = document.createElement("p");
      emptyNote.className = "time-empty";
      emptyNote.textContent = t("Aucune réservation pour ce filtre de date.", "No reservations for this date filter.");
      breakdown.appendChild(emptyNote);
      return;
    }

    var selectedDate = document.getElementById("filter-date").value;
    var groups = [];
    var byDate = {};
    rows.forEach(function (row) {
      if (!byDate[row.date]) {
        byDate[row.date] = {};
        groups.push(row.date);
      }
      if (!byDate[row.date][row.time]) {
        byDate[row.date][row.time] = { confirmed: emptyBucket(), pending: emptyBucket(), declined: emptyBucket() };
      }
      addToBucket(byDate[row.date][row.time][statusBucket(row)], row);
    });
    groups.sort();
    if (selectedDate) groups = groups.filter(function (date) { return date === selectedDate; });

    groups.forEach(function (date) {
      var day = document.createElement("section");
      day.className = "time-day";
      if (!selectedDate) {
        var dayTitle = document.createElement("h3");
        dayTitle.textContent = formatDay(date);
        day.appendChild(dayTitle);
      }
      Object.keys(byDate[date]).sort().forEach(function (time) {
        var slot = byDate[date][time];
        var line = document.createElement("div");
        line.className = "time-row";
        var label = document.createElement("p");
        label.className = "time-slot";
        label.textContent = formatTime(time);
        var stats = document.createElement("p");
        stats.className = "time-stats";
        [
          [t("Confirmées", "Confirmed"), slot.confirmed],
          [t("En attente", "Pending"), slot.pending],
          [t("Refusées", "Declined"), slot.declined],
        ].forEach(function (pair) {
          if (pair[1].count === 0 && pair[0] !== t("Confirmées", "Confirmed") && pair[0] !== t("En attente", "Pending")) return;
          var item = document.createElement("span");
          item.textContent = pair[0] + " · " + pair[1].guests + " " + t("pers.", "guests") + " · " + pair[1].count;
          stats.appendChild(item);
        });
        line.appendChild(label);
        line.appendChild(stats);
        day.appendChild(line);
      });
      breakdown.appendChild(day);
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
    renderManualTables([]);
    syncManualStatus();
    form.hidden = false;
    document.getElementById("manual-name").focus();
  }

  function closeManualForm() {
    document.getElementById("manual-form").hidden = true;
    document.getElementById("manual-error").hidden = true;
    flushDeferredRender();
  }

  function showManualError(message) {
    var error = document.getElementById("manual-error");
    error.hidden = !message;
    error.textContent = message || "";
  }

  function smsBody(row) {
    var when = row.date;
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
  function rowTables(row) {
    return normalizeTables(row && row.tables);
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
      clear: function () {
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
  function buildTablePicker(row) {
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
      renderCurrent();
    });
    save.addEventListener("click", function () {
      var selected = selector.getSelected();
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
    ["12%","20%","38%","12%","18%"].forEach(function (w) {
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
        dateLine.textContent = row.date.slice(5);
        timeCell.appendChild(dateLine);
      }
      var nameCell = cell("res-name", "");
      var rowSourceIcon = sourceIcon(row);
      if (rowSourceIcon) nameCell.appendChild(rowSourceIcon);
      nameCell.appendChild(document.createTextNode(row.name || ""));
      if (row.name) nameCell.title = row.name;
      cell("res-party", String(row.partySize == null ? "" : row.partySize));
      var tables = rowTables(row);
      var tablesCell = cell("res-tables" + (tables.length ? "" : " is-unassigned"),
        tables.length ? tables.join(", ") + (rowWarnings(row).length ? " ⚠" : "") : "—");
      if (!tables.length) tablesCell.title = t("Aucune table assignée", "No table assigned");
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
    sortReservations(rows).forEach(function (row) {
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
          tables: editTables.getSelected(),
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
      return [row.id, row.status, row.date, row.time, row.partySize, row.name, row.phone, row.notes, row.source, row.confirmationCode, row.createdAt, rowTables(row), rowWarnings(row)];
    }));
  }

  function formBusy() {
    var manual = document.getElementById("manual-form");
    if (manual && !manual.hidden) return true;
    if (editingId) return true;
    if (tablePickerId) return true;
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

  function markUpdated() {
    lastUpdatedAt = Date.now();
    var label = document.getElementById("admin-updated");
    if (label) label.textContent = updatedLabel();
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

  function load(options) {
    options = options || {};
    if (panel.hidden) return;
    if (loadInFlight) {
      queuedLoad = options;
      return;
    }
    loadInFlight = true;
    var epoch = dataEpoch;
    var params = new URLSearchParams();
    var date = document.getElementById("filter-date").value;
    if (date) params.set("date", date);
    fetch("/api/reservations?" + params.toString(), { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) { showLogin(); return null; }
        return res.json();
      })
      .then(function (data) {
        if (!data) return;
        if (epoch !== dataEpoch) {
          queuedLoad = options;
          return;
        }
        // Authoritative allowed-table list from the staff endpoint.
        if (Array.isArray(data.tables) && data.tables.length) {
          var allowed = data.tables.map(function (x) { return String(x).trim().toLowerCase(); })
            .filter(function (x, i, arr) { return x && arr.indexOf(x) === i; });
          if (allowed.length) TABLES = allowed;
        }
        applyRows(data.reservations || [], options);
      })
      .catch(function () {})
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
    var next = {
      id: row.id,
      name: row.name,
      phone: row.phone,
      date: row.date,
      time: row.time,
      partySize: row.partySize,
      confirmationCode: row.confirmationCode,
      status: status,
    };
    latestRows = latestRows.map(function (item) {
      return item.id === row.id ? Object.assign({}, item, { status: status }) : item;
    });
    renderedFingerprint = rowsFingerprint(latestRows);
    dataEpoch += 1;
    renderCurrent();
    var request = fetch("/api/reservations/" + row.id, {
      method: "PATCH",
      credentials: "same-origin",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: status }),
    });
    openSms(next);
    request.then(function (res) {
      if (!res.ok) throw new Error("patch");
      if (status === "cancelled" && phoneDigits(row.phone).length === 10) focusSms = true;
      load();
    }).catch(function () {
      showBanner(t("La réservation n'a pas pu être mise à jour.", "The reservation could not be updated."));
      load();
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

  document.getElementById("refresh-btn").addEventListener("click", function () { load({ forceRender: true }); });
  document.getElementById("filter-date").addEventListener("change", function () {
    syncDateButtons();
    knownIds = null;
    load({ forceRender: true });
  });
  document.getElementById("date-today").addEventListener("click", function () { setDateFilter(torontoToday()); });
  document.getElementById("date-tomorrow").addEventListener("click", function () { setDateFilter(addDays(torontoToday(), 1)); });
  document.getElementById("date-all").addEventListener("click", function () { setDateFilter(""); });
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
    });
  });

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

  fetch("/api/staff/session", { credentials: "same-origin" })
    .then(function (res) { return res.json(); })
    .then(function (data) { if (data.authenticated) showPanel(); else showLogin(); });
})();
