
(function () {
  "use strict";
  var M = window.BL_MENU;
  var html = document.documentElement;
  var lang = "fr";
  try { var saved = localStorage.getItem("bl-lang"); if (saved === "en" || saved === "fr") lang = saved; } catch (e) {}
  var q = new URLSearchParams(location.search).get("lang");
  if (q === "en" || q === "fr") lang = q;

  function L(pair) { return pair[lang === "fr" ? 0 : 1]; }
  // Dish, option and table d'hôte names always stay in French, in both languages.
  function N(pair) { return pair[0]; }
  // Table d'hote lines: descriptive lines follow the language; lines that name a dish keep the
  // French dish name, and only a parenthetical description after it is shown in English.
  var TDH_DESCRIPTIVE = ["Soupe du jour", "Une soupe au choix", "2 soupes de votre choix", "Un plat de votre choix",
    "Accompagné de riz blanc", "Accompagné de riz ou vermicelle", "Accompagné de riz ou vermicelle (sauf certains plats sans riz)",
    "Riz blanc", "Riz", "Riz blanc ou vermicelle de riz", "Un riz ou vermicelle", "Dessert", "Thé au jasmin ou café"];
  function TL(ln) {
    if (lang === "fr" || TDH_DESCRIPTIVE.indexOf(ln[0]) !== -1) return L(ln);
    var fr = ln[0], en = ln[1];
    var fi = fr.indexOf(" ("), ei = en.indexOf(" (");
    if (fi !== -1 && ei !== -1 && en.slice(ei + 2).length > 20) return fr.slice(0, fi) + " " + en.slice(ei + 1);
    return fr;
  }
  window.BL_TL = TL;
  function price(p) { return lang === "fr" ? p.replace(".", ",") + " $" : "$" + p.replace(",", "."); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function spice(n) {
    if (!n) return "";
    var label = M.spice[lang][n];
    return ' <span class="spice" title="' + esc(label) + '" aria-hidden="true">' + new Array(n + 1).join("*") + '</span><span class="sr-only"> (' + esc(label) + ')</span>';
  }

  function dishHTML(it) {
    var h = '<div class="dish"><div class="dish-row"><h4 class="dish-name">' + esc(N(it.n)) + spice(it.s) + '</h4>';
    if (it.p) h += '<span class="dots" aria-hidden="true"></span><span class="price">' + price(it.p) + '</span>';
    h += '</div>';
    if (it.d) h += '<p class="dish-desc">' + esc(L(it.d)) + '</p>';
    if (it.opts) {
      h += '<ul class="opts">';
      it.opts.forEach(function (o) {
        h += '<li><span>' + esc(N(o.n)) + '</span><span class="dots" aria-hidden="true"></span><span class="price">' + price(o.p) + '</span></li>';
      });
      h += '</ul>';
    }
    return h + '</div>';
  }

  function renderMenu() {
    var tabs = document.getElementById("tabs");
    var grid = document.getElementById("menu-grid");
    tabs.innerHTML = '<button class="tab" type="button" role="tab" id="tab-tabledhote" data-target="tabledhote" aria-selected="true">Table d\'hôte</button>' +
      M.categories.map(function (c) {
        return '<button class="tab" type="button" role="tab" id="tab-' + c.id + '" data-target="cat-' + c.id + '" aria-selected="false">' + esc(lang === "fr" ? c.fr : c.en) + '</button>';
      }).join("");
    var tdhLead = lang === "fr" ? "De la soupe au dessert, des soupers pensés pour se laisser servir." : "From soup to dessert, dinners designed so you can simply sit back and enjoy.";
    grid.innerHTML = '<div class="menu-cat tdh-cat" id="tabledhote"><h3 class="cat-title">Table d\'hôte</h3><p class="tdh-lead">' + esc(tdhLead) + '</p><div class="tdh-grid" id="tdh-grid"></div></div>' + M.categories.map(function (c) {
      return '<div class="menu-cat" id="cat-' + c.id + '"><h3 class="cat-title">' + esc(lang === "fr" ? c.fr : c.en) + '</h3>' + c.items.map(dishHTML).join("") + '</div>';
    }).join("");
    document.getElementById("spice-legend").innerHTML = [1, 2, 3, 4].map(function (n) {
      return '<li><span class="spice">' + new Array(n + 1).join("*") + '</span> ' + esc(M.spice[lang][n]) + '</li>';
    }).join("");

    var tg = document.getElementById("tdh-grid");
    tg.innerHTML = M.tabledhote.map(function (t) {
      var lines = t.lines.map(function (ln) {
        var s = '<li>' + esc(TL(ln));
        if (ln[2]) s += '<span class="or">' + esc(lang === "fr" ? ln[2] : ln[3]) + '</span>';
        return s + '</li>';
      }).join("");
      var unit = L(t.u);
      var badge = t.featured ? '<p class="tdh-badge">' + esc(lang === "fr" ? "Le plus populaire · Recommandé" : "Most Popular · Recommended") + '</p>' : '';
      return '<article class="tdh-card' + (t.featured ? ' featured' : '') + '">' + badge + '<img class="mini" src="assets/lotus.png" alt="" width="44" height="25"><h3>' + esc(N(t.n)) + '</h3><ol>' + lines + '</ol><div class="tdh-price"><b>' + price(t.p) + '</b>' + (unit ? '<span>' + esc(unit) + '</span>' : '') + '</div></article>';
    }).join("");
  }

  function setLang(l) {
    lang = l;
    html.lang = l;
    try { localStorage.setItem("bl-lang", l); } catch (e) {}
    document.querySelectorAll(".lang button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.lang === l)); });
    if (window.BLTakeout) window.BLTakeout.refresh();
    document.title = l === "fr" ? "Bali Lotus — Restaurant cambodgien, vietnamien et thaïlandais à Québec" : "Bali Lotus — Cambodian, Vietnamese and Thai restaurant in Quebec City";
    syncAriaLabels();
    renderMenu();
  }

  function syncAriaLabels() {
    var fr = lang === "fr";
    var cartBtn = document.getElementById("cart-btn");
    if (cartBtn) cartBtn.setAttribute("aria-label", fr ? "Votre commande" : "Your order");
    var menuBtnEl = document.querySelector(".menu-btn");
    if (menuBtnEl) menuBtnEl.setAttribute("aria-label", fr ? "Menu" : "Menu");
    var navEl = document.getElementById("nav");
    if (navEl) navEl.setAttribute("aria-label", fr ? "Navigation principale" : "Main navigation");
    var tabs = document.getElementById("tabs");
    if (tabs) tabs.setAttribute("aria-label", fr ? "Catégories du menu" : "Menu categories");
    var slots = document.getElementById("slot-row");
    if (slots) slots.setAttribute("aria-label", fr ? "Heures disponibles" : "Available times");
    var cartClose = document.getElementById("cart-close");
    if (cartClose) cartClose.setAttribute("aria-label", fr ? "Fermer" : "Close");
    var comboCancel = document.getElementById("combo-cancel");
    if (comboCancel) comboCancel.setAttribute("aria-label", fr ? "Fermer" : "Close");
    var toTabs = document.getElementById("to-tabs");
    if (toTabs) toTabs.setAttribute("aria-label", fr ? "Catégories" : "Categories");
    var privacyClose = document.querySelector("[data-privacy-close]");
    if (privacyClose) privacyClose.setAttribute("aria-label", fr ? "Fermer" : "Close");
  }

  document.querySelectorAll(".lang button").forEach(function (b) {
    b.addEventListener("click", function () { setLang(b.dataset.lang); });
  });

  // Tabs: scroll to category
  var tabsEl = document.getElementById("tabs");
  tabsEl.addEventListener("click", function (e) {
    var b = e.target.closest(".tab"); if (!b) return;
    var t = document.getElementById(b.dataset.target); if (!t) return;
    t.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    setActiveTab(b);
    clicked = b.dataset.target;
  });
  function setActiveTab(b) {
    tabsEl.querySelectorAll(".tab").forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); });
    var left = b.offsetLeft - (tabsEl.clientWidth - b.clientWidth) / 2;
    tabsEl.scrollTo({ left: left, behavior: "smooth" });
  }

  // Mobile nav
  var menuBtn = document.querySelector(".menu-btn");
  var nav = document.getElementById("nav");
  var header = document.querySelector(".site-header");
  function closeNav() { nav.classList.remove("open"); header.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); }
  menuBtn.addEventListener("click", function () {
    var open = !nav.classList.contains("open");
    nav.classList.toggle("open", open); header.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
  });
  nav.addEventListener("click", function (e) { if (e.target.closest("a")) closeNav(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeNav(); });

  // Page-like transition: fade overlay, instant jump underneath, fade out.
  // No visible scrolling when tapping Réserver / Menu / nav / logo.
  var fade = document.createElement("div");
  fade.className = "page-fade";
  fade.setAttribute("aria-hidden", "true");
  fade.innerHTML = '<img src="assets/lotus.png" alt="" width="92" height="53">';
  document.body.appendChild(fade);
  // Own scroll position on Back/Forward so the browser does not restore or animate it.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  var transitioning = false;
  var lastY = window.scrollY;
  var pendingNav = null;
  function jumpTo(target) {
    var prev = html.style.scrollBehavior;
    html.style.scrollBehavior = "auto";
    if (!target || target.id === "accueil" || target.id === "top") window.scrollTo(0, 0);
    else {
      var y = target.getBoundingClientRect().top + window.scrollY - 68 - 12;
      window.scrollTo(0, Math.max(0, y));
    }
    html.style.scrollBehavior = prev;
    onScroll();
    lastY = window.scrollY;
  }
  function finishTransition() {
    transitioning = false;
    lastY = window.scrollY;
    if (!pendingNav) return;
    var next = pendingNav;
    pendingNav = null;
    goTo(next.hash, next.push);
  }
  function goTo(hash, push) {
    var id = hash ? hash.slice(1) : "";
    var target = id ? document.getElementById(id) : null;
    if (id && !target) return false;
    if (transitioning) {
      // Keep the latest tap/Back so a navigation during the fade is not dropped.
      pendingNav = { hash: hash, push: !!push };
      return true;
    }
    var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (push) {
      try { history.pushState(null, "", hash || location.pathname + location.search); } catch (e) {}
      // pushState does not fire hashchange; takeout view listens for that event.
      window.dispatchEvent(new Event("hashchange"));
    }
    if (reduced) { jumpTo(target); return true; }
    transitioning = true;
    fade.classList.add("on");
    setTimeout(function () {
      jumpTo(target);
      requestAnimationFrame(function () {
        fade.classList.remove("on");
        setTimeout(finishTransition, 300);
      });
    }, 300);
    return true;
  }
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    var hash = a.getAttribute("href");
    if (!hash || hash === "#" || hash === "#emporter" || hash === "#takeout") return;
    if (a.classList.contains("skip")) return;
    if (!document.getElementById(hash.slice(1))) return;
    e.preventDefault();
    closeNav();
    goTo(hash, true);
  });
  window.addEventListener("popstate", function () {
    if (location.hash === "#emporter" || location.hash === "#takeout") return;
    // If the browser already moved the page for this history step, put it back
    // before the fade starts so Back never shows a scroll.
    if (Math.round(window.scrollY) !== Math.round(lastY)) window.scrollTo(0, lastY);
    goTo(location.hash || "#accueil", false);
  });

  // Scroll state, active tab highlight, mobile call button
  var hero = document.querySelector(".hero");
  var visit = document.getElementById("visite");
  var ticking = false;
  var clicked = null;
  function onScroll() {
    if (!transitioning) lastY = window.scrollY;
    header.classList.toggle("scrolled", window.scrollY > 24);
    var cats = document.querySelectorAll("#tabledhote, .menu-cat");
    var current = null;
    var offset = 68 + 84 + 100;
    cats.forEach(function (c) { var t = c.getBoundingClientRect().top; if (t <= offset + 40 && (!current || t > current.getBoundingClientRect().top + 4)) current = c; });
    if (current && clicked) {
      var cl = document.getElementById(clicked);
      if (cl && Math.abs(cl.getBoundingClientRect().top - current.getBoundingClientRect().top) <= 4) current = cl;
    }
    if (current) {
      var b = tabsEl.querySelector('[data-target="' + current.id + '"]');
      if (b && b.getAttribute("aria-selected") !== "true") setActiveTab(b);
    }
    
    ticking = false;
  }
  window.addEventListener("scroll", function () {
    if (!transitioning) lastY = window.scrollY;
    if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
  }, { passive: true });

  // Reveal
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { threshold: 0.12 });
    document.querySelectorAll(".reveal").forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll(".reveal").forEach(function (el) { el.classList.add("in"); });
  }

  document.getElementById("year").textContent = new Date().getFullYear();
  setLang(lang);
  onScroll();
})();
