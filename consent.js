/* Bali Lotus — consentement aux témoins (Loi 25) / cookie consent (Law 25)
   Google Analytics (GA4) is loaded ONLY after the visitor clicks Accept.
   No gtag.js request and no GA cookies before consent, or after Decline. */
(function () {
  "use strict";
  var GA_ID = "G-LJ3X86DPNV";
  var KEY = "bl-consent";
  var DISABLE_FLAG = "ga-disable-" + GA_ID;
  var gaLoaded = false;

  function getChoice() {
    try { var v = localStorage.getItem(KEY); return v === "accepted" || v === "declined" ? v : null; } catch (e) { return null; }
  }
  function setChoice(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  function loadGA() {
    window[DISABLE_FLAG] = false;
    if (gaLoaded) return;
    gaLoaded = true;
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== "function") { window.gtag = function () { window.dataLayer.push(arguments); }; }
    window.gtag("js", new Date());
    window.gtag("config", GA_ID);
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    s.setAttribute("data-bl-ga", "1");
    document.head.appendChild(s);
  }

  function clearGACookies() {
    var names = document.cookie.split(";").map(function (c) { return c.split("=")[0].trim(); })
      .filter(function (n) { return n === "_ga" || n.indexOf("_ga_") === 0 || n === "_gid" || n.indexOf("_gat") === 0; });
    var host = location.hostname;
    var domains = ["", host, "." + host];
    var parts = host.split(".");
    for (var i = 1; i < parts.length - 1; i++) { var d = parts.slice(i).join("."); domains.push(d, "." + d); }
    var paths = ["/", location.pathname];
    names.forEach(function (n) {
      domains.forEach(function (d) {
        paths.forEach(function (p) {
          document.cookie = n + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=" + p + (d ? "; domain=" + d : "");
        });
      });
    });
  }

  function disableGA() {
    window[DISABLE_FLAG] = true;
    clearGACookies();
  }

  // Custom events: sent only while consent is "accepted" and GA is loaded.
  function track(name, params) {
    if (getChoice() !== "accepted" || !gaLoaded || window[DISABLE_FLAG] === true) return;
    if (typeof window.gtag !== "function") return;
    window.gtag("event", name, params || {});
  }
  window.BLConsent = { track: track, getChoice: getChoice };

  function callLocation(a) {
    if (a.classList.contains("call-fab")) return "mobile_call_button";
    if (a.closest(".hero")) return "hero";
    if (a.closest(".site-footer")) return "footer";
    if (a.closest("#visite")) return a.classList.contains("big-link") ? "visit_phone_number" : "visit";
    if (a.closest("#takeout")) return "takeout";
    var sec = a.closest("section[id]");
    return sec ? sec.id : "other";
  }

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    // Language toggle (capture phase: aria-pressed still reflects the previous language)
    var lb = t.closest(".lang button[data-lang]");
    if (lb) {
      if (lb.getAttribute("aria-pressed") !== "true") track("switch_language", { language: lb.dataset.lang });
      return;
    }
    // Menu category tabs (main menu and takeout menu)
    var tab = t.closest("#tabs .tab, #to-tabs .tab");
    if (tab) {
      var cat = (tab.dataset.target || tab.id || "").replace(/^(cat-|to-tab-|tab-)/, "");
      track("view_menu_category", { category: cat, menu: tab.closest("#to-tabs") ? "takeout" : "main" });
      return;
    }
    // Takeout SMS order button (hook; takeout stays hidden while takeoutEnabled is false)
    var so = t.closest("#send-order, a[href^='sms:']");
    if (so) {
      if (so.getAttribute("aria-disabled") !== "true") track("takeout_order", { method: "sms" });
      return;
    }
    var a = t.closest("a[href]");
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (href === "#reservation" || href === "#reserver") {
      var loc = a.closest(".hero") ? "hero" : a.closest(".site-footer") ? "footer" :
        a.closest("header, nav") ? "nav" : a.closest("#visite") ? "visit" : "other";
      track("click_reserve", { location: loc });
      return;
    }
    if (/^tel:/i.test(href)) { track("click_call", { location: callLocation(a) }); return; }
    if (/(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(href)) { track("click_directions", { location: a.closest("#visite") ? "visit" : "other" }); return; }
    if (/facebook\.com|fb\.com|fb\.me/i.test(href)) { track("click_facebook", { location: a.closest(".site-footer") ? "footer" : "other" }); return; }
  }, true);

  // ---------- UI ----------
  var banner, modal, lastFocus = null;

  function showBanner(focus) {
    banner.hidden = false;
    var c = getChoice();
    banner.querySelectorAll("[data-consent-state]").forEach(function (el) { el.hidden = el.getAttribute("data-consent-state") !== (c || "none"); });
    if (focus) { var b = banner.querySelector(".cc-btn"); if (b) b.focus(); }
  }
  function hideBanner() { banner.hidden = true; }

  function accept() { setChoice("accepted"); loadGA(); hideBanner(); }
  function decline() { setChoice("declined"); disableGA(); hideBanner(); }

  function openModal(trigger) {
    lastFocus = trigger || document.activeElement;
    modal.hidden = false;
    document.body.classList.add("pp-open");
    var c = modal.querySelector(".pp-close"); if (c) c.focus();
  }
  function closeModal() {
    modal.hidden = true;
    document.body.classList.remove("pp-open");
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus();
  }

  function init() {
    banner = document.getElementById("cookie-banner");
    modal = document.getElementById("privacy-modal");
    if (!banner || !modal) return;

    banner.querySelector("[data-consent-accept]").addEventListener("click", accept);
    banner.querySelector("[data-consent-decline]").addEventListener("click", decline);
    banner.querySelectorAll("[data-privacy-open]").forEach(function (b) { b.addEventListener("click", function () { openModal(b); }); });

    document.querySelectorAll("[data-privacy-open]").forEach(function (b) {
      if (!banner.contains(b)) b.addEventListener("click", function (e) { e.preventDefault(); openModal(b); });
    });
    document.querySelectorAll("[data-cookies-open]").forEach(function (b) {
      b.addEventListener("click", function (e) { e.preventDefault(); showBanner(true); });
    });
    modal.querySelectorAll("[data-privacy-close]").forEach(function (b) { b.addEventListener("click", closeModal); });
    modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modal.hidden) { closeModal(); }
    });

    var choice = getChoice();
    if (choice === "accepted") { loadGA(); hideBanner(); }
    else if (choice === "declined") { disableGA(); hideBanner(); }
    else { window[DISABLE_FLAG] = true; showBanner(false); }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
