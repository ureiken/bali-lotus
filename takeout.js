
(function () {
  "use strict";
  var M = window.BL_MENU;
  var CFG = window.BL_CONFIG || {};
  var CART_KEY = "bl-cart-v1";
  var INFO_KEY = "bl-order-info-v1";
  var GST = 0.05, QST = 0.09975;

  var T = {
    fr: {
      add: "Ajouter", added: "Ajouté", remove: "Retirer", qty: "Quantité",
      choose: "Choisir", cart: "Votre commande", viewCart: "Voir la commande", items: "article", itemsP: "articles",
      empty: "Votre commande est vide. Ajoutez des plats du menu.",
      subtotal: "Sous-total", gst: "TPS (5 %)", qst: "TVQ (9,975 %)", total: "Total",
      details: "Vos coordonnées", name: "Nom", phone: "Téléphone", pickup: "Heure de ramassage", note: "Note (facultatif)",
      notePh: "Allergies, préférences, sans oignons…",
      send: "Envoyer la commande par texto",
      sendHint: "Votre application de messagerie s'ouvrira avec la commande déjà écrite. Vous n'avez qu'à appuyer sur Envoyer.",
      clear: "Vider la commande", close: "Fermer", back: "Retour au site",
      comboTitle: "Choisissez votre plat", comboLead: "Un plat de votre choix pour",
      comboFor: "Plat choisi", change: "Modifier", missingChoice: "Choix du plat à faire",
      needName: "Veuillez indiquer votre nom.", needPhone: "Veuillez indiquer un numéro de téléphone valide.",
      needPickup: "Veuillez indiquer l'heure de ramassage.", needChoice: "Veuillez choisir le plat de votre table d'hôte.",
      taxesNote: "Prix du menu, avant taxes.", combo: "Table d'hôte",
      optLegend: "Choix"
    },
    en: {
      add: "Add", added: "Added", remove: "Remove", qty: "Quantity",
      choose: "Choose", cart: "Your order", viewCart: "View order", items: "item", itemsP: "items",
      empty: "Your order is empty. Add dishes from the menu.",
      subtotal: "Subtotal", gst: "GST (5%)", qst: "QST (9.975%)", total: "Total",
      details: "Your details", name: "Name", phone: "Phone", pickup: "Pickup time", note: "Note (optional)",
      notePh: "Allergies, preferences, no onions…",
      send: "Send order by text",
      sendHint: "Your texting app will open with the order already written. Just tap Send.",
      clear: "Clear order", close: "Close", back: "Back to site",
      comboTitle: "Choose your dish", comboLead: "A dish of your choice for",
      comboFor: "Chosen dish", change: "Change", missingChoice: "Dish choice needed",
      needName: "Please enter your name.", needPhone: "Please enter a valid phone number.",
      needPickup: "Please enter a pickup time.", needChoice: "Please choose the dish for your table d'hôte.",
      taxesNote: "Menu prices, before taxes.", combo: "Table d'hôte",
      optLegend: "Options"
    }
  };

  function lang() { return document.documentElement.lang === "en" ? "en" : "fr"; }
  function t(k) { return T[lang()][k]; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function cents(p) { return Math.round(parseFloat(String(p).replace(",", ".").replace(/\s/g, "")) * 100); }
  function money(c, l) {
    l = l || lang();
    var s = (c / 100).toFixed(2);
    return l === "fr" ? s.replace(".", ",") + " $" : "$" + s;
  }

  // ---------- catalogue ----------
  var dishes = {};   // key -> { name, price, cat, spice, desc }
  var combos = {};   // key -> table d'hôte
  M.categories.forEach(function (c) {
    c.items.forEach(function (it, i) {
      var base = c.id + "-" + i;
      if (it.opts) {
        it.opts.forEach(function (o, j) {
          dishes[base + "-" + j] = { name: it.n[0].trim() + " – " + o.n[0].trim(), price: cents(o.p), cat: c.id, spice: it.s, item: it, opt: o };
        });
      } else if (it.p) {
        dishes[base] = { name: it.n[0].trim(), price: cents(it.p), cat: c.id, spice: it.s, item: it };
      }
    });
  });
  M.tabledhote.forEach(function (td, i) {
    combos["tdh-" + i] = { name: td.n[0].trim(), price: cents(td.p), t: td, needsChoice: td.lines.some(function (ln) { return ln[0].trim() === "Un plat de votre choix"; }) };
  });

  function comboChoices() {
    var cc = CFG.comboChoice || {};
    var allowed = cc.allowedCategories || M.categories.map(function (c) { return c.id; }).filter(function (id) { return id !== "desserts"; });
    var excluded = (cc.excludedDishes || []).map(function (s) { return String(s).trim().toLowerCase(); });
    return M.categories.filter(function (c) { return allowed.indexOf(c.id) !== -1; }).map(function (c) {
      var list = [];
      c.items.forEach(function (it, i) {
        if (excluded.indexOf(it.n[0].trim().toLowerCase()) !== -1) return;
        var base = c.id + "-" + i;
        if (it.opts) it.opts.forEach(function (o, j) { if (dishes[base + "-" + j]) list.push(base + "-" + j); });
        else if (dishes[base]) list.push(base);
      });
      return { cat: c, keys: list };
    }).filter(function (g) { return g.keys.length; });
  }

  // ---------- state (browser only) ----------
  var cart = [];
  var info = { name: "", phone: "", pickup: "", note: "" };
  try { var c0 = JSON.parse(localStorage.getItem(CART_KEY) || "[]"); if (Array.isArray(c0)) cart = c0; } catch (e) {}
  try { var i0 = JSON.parse(localStorage.getItem(INFO_KEY) || "{}"); if (i0 && typeof i0 === "object") info = Object.assign(info, i0); } catch (e) {}
  cart = cart.filter(function (l) { return l && l.qty > 0 && (l.type === "dish" ? dishes[l.key] : l.type === "tdh" && combos[l.key]) && (!l.choice || dishes[l.choice]); });

  function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) {} }
  function saveInfo() { try { localStorage.setItem(INFO_KEY, JSON.stringify(info)); } catch (e) {} }

  function linePrice(l) { return (l.type === "dish" ? dishes[l.key].price : combos[l.key].price); }
  function totals() {
    var sub = cart.reduce(function (s, l) { return s + linePrice(l) * l.qty; }, 0);
    var gst = Math.round(sub * GST), qst = Math.round(sub * QST);
    var count = cart.reduce(function (s, l) { return s + l.qty; }, 0);
    return { sub: sub, gst: gst, qst: qst, total: sub + gst + qst, count: count };
  }
  function findLine(type, key, choice) {
    for (var i = 0; i < cart.length; i++) if (cart[i].type === type && cart[i].key === key && (cart[i].choice || "") === (choice || "")) return cart[i];
    return null;
  }
  function addLine(type, key, choice) {
    var l = findLine(type, key, choice);
    if (l) l.qty++; else cart.push({ type: type, key: key, choice: choice || "", qty: 1 });
    saveCart(); renderAll();
  }
  function changeQty(idx, d) {
    if (!cart[idx]) return;
    cart[idx].qty += d;
    if (cart[idx].qty <= 0) cart.splice(idx, 1);
    saveCart(); renderAll();
  }

  // ---------- rendering: takeout menu ----------
  function stepper(qty, attrs, label) {
    return '<div class="qty" role="group" aria-label="' + esc(t("qty")) + '">' +
      '<button type="button" class="qbtn" data-act="dec" ' + attrs + ' aria-label="' + esc(t("remove")) + ' ' + esc(label) + '"' + (qty ? "" : " disabled") + '>−</button>' +
      '<span class="qval" aria-live="polite">' + qty + '</span>' +
      '<button type="button" class="qbtn qplus" data-act="inc" ' + attrs + ' aria-label="' + esc(t("add")) + ' ' + esc(label) + '">+</button></div>';
  }
  function dishQty(key) { var l = findLine("dish", key); return l ? l.qty : 0; }

  function spiceHTML(n) {
    if (!n) return "";
    return ' <span class="spice" aria-hidden="true">' + new Array(n + 1).join("*") + '</span>';
  }
  function descHTML(it) {
    if (!it.d) return "";
    return '<p class="to-desc">' + esc(it.d[lang() === "fr" ? 0 : 1]) + '</p>';
  }

  function dishRow(c, it, i) {
    var base = c.id + "-" + i;
    if (it.opts) {
      var opts = it.opts.map(function (o, j) {
        var k = base + "-" + j, q = dishQty(k), nm = o.n[0].trim();
        return '<li class="to-opt' + (q ? " in-cart" : "") + '"><span class="to-opt-name">' + esc(nm) + '</span><span class="dots" aria-hidden="true"></span><span class="price">' + money(cents(o.p)) + '</span>' +
          stepper(q, 'data-type="dish" data-key="' + k + '"', it.n[0].trim() + " – " + nm) + '</li>';
      }).join("");
      return '<div class="to-dish"><div class="to-row"><h4 class="dish-name">' + esc(it.n[0].trim()) + spiceHTML(it.s) + '</h4></div>' + descHTML(it) +
        '<ul class="to-opts" aria-label="' + esc(t("optLegend")) + '">' + opts + '</ul></div>';
    }
    if (!it.p) return "";
    var q = dishQty(base);
    return '<div class="to-dish' + (q ? " in-cart" : "") + '"><div class="to-row"><h4 class="dish-name">' + esc(it.n[0].trim()) + spiceHTML(it.s) + '</h4>' +
      '<span class="dots" aria-hidden="true"></span><span class="price">' + money(cents(it.p)) + '</span>' +
      stepper(q, 'data-type="dish" data-key="' + base + '"', it.n[0].trim()) + '</div>' + descHTML(it) + '</div>';
  }

  function renderTakeoutMenu() {
    var tabs = document.getElementById("to-tabs");
    var grid = document.getElementById("to-grid");
    if (!tabs || !grid) return;
    var cats = M.categories.map(function (c) { return { id: "to-cat-" + c.id, label: lang() === "fr" ? c.fr : c.en }; });
    cats.push({ id: "to-cat-tdh", label: "Table d'hôte" });
    var prev = tabs.querySelector('[aria-selected="true"]');
    var sel = prev ? prev.dataset.target : cats[0].id;
    tabs.innerHTML = cats.map(function (c) {
      return '<button class="tab" type="button" data-target="' + c.id + '" aria-selected="' + (c.id === sel) + '">' + esc(c.label) + '</button>';
    }).join("");
    var h = M.categories.map(function (c) {
      return '<section class="to-cat" id="to-cat-' + c.id + '"><h3 class="cat-title">' + esc(lang() === "fr" ? c.fr : c.en) + '</h3>' +
        c.items.map(function (it, i) { return dishRow(c, it, i); }).join("") + '</section>';
    }).join("");
    h += '<section class="to-cat" id="to-cat-tdh"><h3 class="cat-title">Table d\'hôte</h3><div class="to-tdh">' + M.tabledhote.map(function (td, i) {
      var k = "tdh-" + i, cb = combos[k];
      var lines = cart.filter(function (l) { return l.type === "tdh" && l.key === k; });
      var q = lines.reduce(function (s, l) { return s + l.qty; }, 0);
      var body = td.lines.map(function (ln) {
        var s = '<li>' + esc(window.BL_TL ? window.BL_TL(ln) : ln[lang() === "fr" ? 0 : 1]);
        if (ln[2]) s += '<span class="or">' + esc(lang() === "fr" ? ln[2] : ln[3]) + '</span>';
        return s + '</li>';
      }).join("");
      var action;
      if (cb.needsChoice) {
        action = '<button type="button" class="btn btn-primary to-choose" data-combo="' + k + '">' + esc(t("choose")) + ' <span aria-hidden="true">›</span></button>';
      } else {
        action = stepper(q, 'data-type="tdh" data-key="' + k + '"', cb.name);
      }
      var chosen = "";
      if (cb.needsChoice && lines.length) {
        chosen = '<ul class="to-chosen">' + lines.map(function (l) {
          var idx = cart.indexOf(l);
          return '<li><span class="to-chosen-name"><small>' + esc(t("comboFor")) + ' :</small> ' + esc(l.choice ? dishes[l.choice].name : t("missingChoice")) + '</span>' +
            stepper(l.qty, 'data-idx="' + idx + '"', cb.name) +
            '<button type="button" class="linkbtn" data-change="' + idx + '">' + esc(t("change")) + '</button></li>';
        }).join("") + '</ul>';
      }
      var unit = td.u[lang() === "fr" ? 0 : 1];
      return '<article class="to-tdh-card' + (td.featured ? " featured" : "") + (q ? " in-cart" : "") + '"><h4>' + esc(cb.name) + '</h4><ol>' + body + '</ol>' +
        '<div class="to-tdh-foot"><div class="tdh-price"><b>' + money(cb.price) + '</b>' + (unit ? '<span>' + esc(unit) + '</span>' : '') + '</div>' + action + '</div>' + chosen + '</article>';
    }).join("") + '</div></section>';
    grid.innerHTML = h;
  }

  // ---------- rendering: cart ----------
  function cartLinesHTML() {
    if (!cart.length) return '<p class="cart-empty">' + esc(t("empty")) + '</p>';
    return '<ul class="cart-lines">' + cart.map(function (l, idx) {
      var name = l.type === "dish" ? dishes[l.key].name : combos[l.key].name;
      var choice = "";
      if (l.type === "tdh" && combos[l.key].needsChoice) {
        choice = '<div class="cart-choice' + (l.choice ? "" : " missing") + '">' + esc(t("comboFor")) + ' : ' + esc(l.choice ? dishes[l.choice].name : t("missingChoice")) +
          ' <button type="button" class="linkbtn" data-change="' + idx + '">' + esc(t("change")) + '</button></div>';
      }
      return '<li class="cart-line"><div class="cart-line-main"><span class="cart-name">' + esc(name) + '</span><span class="cart-amt">' + money(linePrice(l) * l.qty) + '</span></div>' +
        choice + '<div class="cart-line-ctl">' + stepper(l.qty, 'data-idx="' + idx + '"', name) +
        (l.qty > 1 ? '<span class="cart-unit">' + l.qty + ' × ' + money(linePrice(l)) + '</span>' : '') + '</div></li>';
    }).join("") + '</ul>';
  }

  function totalsHTML() {
    var x = totals();
    return '<dl class="totals">' +
      '<div><dt>' + esc(t("subtotal")) + '</dt><dd>' + money(x.sub) + '</dd></div>' +
      '<div><dt>' + esc(t("gst")) + '</dt><dd>' + money(x.gst) + '</dd></div>' +
      '<div><dt>' + esc(t("qst")) + '</dt><dd>' + money(x.qst) + '</dd></div>' +
      '<div class="grand"><dt>' + esc(t("total")) + '</dt><dd>' + money(x.total) + '</dd></div></dl>';
  }

  function renderCart() {
    var box = document.getElementById("cart-lines");
    if (!box) return;
    box.innerHTML = cartLinesHTML();
    document.getElementById("cart-totals").innerHTML = totalsHTML();
    var x = totals();
    var has = cart.length > 0;
    document.getElementById("cart-clear").hidden = !has;
    var send = document.getElementById("send-order");
    send.setAttribute("aria-disabled", String(!has));
    send.href = has ? smsHref() : "#";
    document.getElementById("order-form").hidden = !has;
    // mobile bar + header button
    var bar = document.getElementById("cart-bar");
    bar.hidden = !(inTakeout() && has && !cartOpen);
    bar.querySelector(".cb-count").textContent = x.count + " " + (x.count > 1 ? t("itemsP") : t("items"));
    bar.querySelector(".cb-total").textContent = money(x.total);
    bar.querySelector(".cb-label").textContent = t("viewCart");
    var hb = document.getElementById("cart-btn");
    hb.hidden = !inTakeout();
    hb.querySelector(".cart-btn-count").textContent = x.count;
    hb.setAttribute("aria-label", t("cart") + " (" + x.count + ")");
    document.querySelectorAll("[data-cart-title]").forEach(function (e) { e.textContent = t("cart"); });
  }

  // ---------- holiday notice ----------
  function renderHoliday() {
    var el = document.getElementById("holiday-note");
    if (!el) return;
    var n = CFG.holidayNotice;
    var show = !!(n && n.enabled);
    if (show && n.until) {
      var now = new Date();
      var today = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
      if (today > n.until) show = false;
    }
    if (!show) { el.hidden = true; el.innerHTML = ""; return; }
    var i = lang() === "fr" ? 0 : 1;
    el.innerHTML = '<p class="holiday-title">' + esc(n.title[i]) + '</p>' +
      (n.lines || []).map(function (l) { return '<p>' + esc(l[i]) + '</p>'; }).join("");
    el.hidden = false;
  }

  function renderAll() { renderTakeoutMenu(); renderCart(); renderHours(); renderHoliday(); }

  // ---------- hours ----------
  function renderHours() {
    var el = document.getElementById("hours-list");
    if (!el) return;
    var hs = CFG.hours || [];
    el.innerHTML = hs.map(function (h) {
      var d = h.days[lang() === "fr" ? 0 : 1];
      var v = h.closed ? (lang() === "fr" ? "Fermé" : "Closed") : h.time[lang() === "fr" ? 0 : 1];
      return '<div class="hours-row' + (h.closed ? " closed" : "") + '"><dt>' + esc(d) + '</dt><dd>' + esc(v) + '</dd></div>';
    }).join("");
  }

  // ---------- SMS ----------
  function orderText() {
    var x = totals();
    var out = ["Commande pour emporter – Bali Lotus", ""];
    cart.forEach(function (l) {
      var name = l.type === "dish" ? dishes[l.key].name : combos[l.key].name;
      out.push(l.qty + " x " + name + " – " + money(linePrice(l) * l.qty, "fr"));
      if (l.type === "tdh" && combos[l.key].needsChoice) out.push("   Plat choisi : " + (l.choice ? dishes[l.choice].name : "(non choisi)"));
    });
    out.push("", "Sous-total : " + money(x.sub, "fr"), "TPS (5 %) : " + money(x.gst, "fr"), "TVQ (9,975 %) : " + money(x.qst, "fr"), "Total : " + money(x.total, "fr"), "");
    out.push("Nom : " + info.name.trim(), "Téléphone : " + info.phone.trim(), "Heure de ramassage : " + pickupLabel());
    if (info.note.trim()) out.push("Note : " + info.note.trim());
    return out.join("\n");
  }
  function pickupLabel() {
    var p = info.pickup;
    var m = /^(\d{2}):(\d{2})$/.exec(p || "");
    if (!m) return p || "";
    return m[1].replace(/^0/, "") + " h " + (m[2] === "00" ? "" : m[2]);
  }
  function smsHref() {
    var num = String(CFG.takeoutSmsNumber || "").replace(/[^\d+]/g, "");
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return "sms:" + num + (ios ? "&" : "?") + "body=" + encodeURIComponent(orderText());
  }

  // ---------- views ----------
  var cartOpen = false;
  // Commande en ligne désactivée si takeoutEnabled n'est pas true / online takeout off unless takeoutEnabled is true
  var TAKEOUT_ON = CFG.takeoutEnabled === true;
  function isTakeoutHash() { return location.hash === "#emporter" || location.hash === "#takeout"; }
  function inTakeout() { return TAKEOUT_ON && isTakeoutHash(); }
  function dropDisabledHash() {
    // Lien direct vers #emporter / #takeout quand c'est désactivé : retour à l'accueil.
    // Direct visit to #emporter / #takeout while disabled: fall back to the home page.
    if (!TAKEOUT_ON && isTakeoutHash()) {
      try { history.replaceState(null, "", location.pathname + location.search + "#accueil"); }
      catch (e) { location.hash = "#accueil"; }
    }
  }
  function applyView() {
    dropDisabledHash();
    var on = inTakeout();
    document.body.classList.toggle("takeout-mode", on);
    document.getElementById("takeout").hidden = !on;
    if (!on) closeCart();
    renderCart();
  }
  function openCart() {
    cartOpen = true;
    document.getElementById("cart").classList.add("open");
    document.getElementById("cart-backdrop").hidden = false;
    document.body.classList.add("cart-open");
    renderCart();
  }
  function closeCart() {
    cartOpen = false;
    var c = document.getElementById("cart");
    if (c) c.classList.remove("open");
    var b = document.getElementById("cart-backdrop");
    if (b) b.hidden = true;
    document.body.classList.remove("cart-open");
  }

  // ---------- combo dialog ----------
  var comboTarget = null; // { key, idx } idx = existing cart line to change, or null to add
  function openCombo(key, idx) {
    comboTarget = { key: key, idx: (idx === undefined ? null : idx) };
    var dlg = document.getElementById("combo-dialog");
    var current = idx !== null && idx !== undefined && cart[idx] ? cart[idx].choice : "";
    document.getElementById("combo-dialog-sub").textContent = combos[key].name;
    document.getElementById("combo-dialog-title").textContent = t("comboTitle");
    document.getElementById("combo-list").innerHTML = comboChoices().map(function (g) {
      return '<div class="combo-group"><h4>' + esc(lang() === "fr" ? g.cat.fr : g.cat.en) + '</h4>' + g.keys.map(function (k) {
        var d = dishes[k];
        return '<label class="combo-opt"><input type="radio" name="combo-choice" value="' + k + '"' + (k === current ? " checked" : "") + '><span class="combo-radio" aria-hidden="true"></span>' +
          '<span class="combo-name">' + esc(d.name) + spiceHTML(d.spice) + '</span></label>';
      }).join("") + '</div>';
    }).join("");
    document.getElementById("combo-confirm").textContent = (idx !== null && idx !== undefined) ? (lang() === "fr" ? "Confirmer" : "Confirm") : t("add");
    document.getElementById("combo-error").hidden = true;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    var ck = dlg.querySelector("input:checked");
    if (ck) ck.closest("label").scrollIntoView({ block: "center" });
  }
  function closeCombo() {
    var dlg = document.getElementById("combo-dialog");
    if (typeof dlg.close === "function") dlg.close(); else dlg.removeAttribute("open");
  }

  // ---------- form ----------
  function fillForm() {
    ["name", "phone", "pickup", "note"].forEach(function (f) {
      var el = document.getElementById("of-" + f);
      if (el && el.value !== info[f]) el.value = info[f] || "";
    });
  }
  function validate() {
    var err = document.getElementById("order-error");
    var msg = "";
    if (cart.some(function (l) { return l.type === "tdh" && combos[l.key].needsChoice && !l.choice; })) msg = t("needChoice");
    else if (!info.name.trim()) msg = t("needName");
    else if ((info.phone.match(/\d/g) || []).length < 10) msg = t("needPhone");
    else if (!info.pickup) msg = t("needPickup");
    err.textContent = msg;
    err.hidden = !msg;
    if (msg) {
      var focusId = !info.name.trim() ? "of-name" : (info.phone.match(/\d/g) || []).length < 10 ? "of-phone" : "of-pickup";
      var f = document.getElementById(focusId); if (f && msg !== t("needChoice")) f.focus();
    }
    return !msg;
  }

  // ---------- events ----------
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (b && b.dataset.act) {
      var d = b.dataset.act === "inc" ? 1 : -1;
      if (b.dataset.idx !== undefined) { changeQty(+b.dataset.idx, d); return; }
      var type = b.dataset.type, key = b.dataset.key;
      if (d > 0) addLine(type, key);
      else { var l = findLine(type, key); if (l) changeQty(cart.indexOf(l), -1); }
      return;
    }
    if (b && b.dataset.combo) { openCombo(b.dataset.combo, null); return; }
    if (b && b.dataset.change !== undefined) { var l2 = cart[+b.dataset.change]; if (l2) openCombo(l2.key, +b.dataset.change); return; }
    var tab = e.target.closest("#to-tabs .tab");
    if (tab) {
      var target = document.getElementById(tab.dataset.target);
      if (target) target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      document.querySelectorAll("#to-tabs .tab").forEach(function (x) { x.setAttribute("aria-selected", String(x === tab)); });
      tab.parentNode.scrollTo({ left: tab.offsetLeft - (tab.parentNode.clientWidth - tab.clientWidth) / 2, behavior: "smooth" });
    }
  });

  document.getElementById("cart-btn").addEventListener("click", function () { if (cartOpen) closeCart(); else openCart(); });
  document.getElementById("cart-bar").addEventListener("click", openCart);
  document.getElementById("cart-close").addEventListener("click", closeCart);
  document.getElementById("cart-backdrop").addEventListener("click", closeCart);
  document.getElementById("cart-clear").addEventListener("click", function () { cart = []; saveCart(); renderAll(); });
  document.getElementById("combo-cancel").addEventListener("click", closeCombo);
  document.getElementById("combo-confirm").addEventListener("click", function () {
    var sel = document.querySelector('#combo-list input[name="combo-choice"]:checked');
    if (!sel) { var er = document.getElementById("combo-error"); er.hidden = false; er.textContent = t("needChoice"); return; }
    var choice = sel.value;
    if (comboTarget.idx !== null && cart[comboTarget.idx]) {
      var line = cart[comboTarget.idx];
      var same = findLine("tdh", line.key, choice);
      if (same && same !== line) { same.qty += line.qty; cart.splice(comboTarget.idx, 1); }
      else line.choice = choice;
      saveCart(); renderAll();
    } else {
      addLine("tdh", comboTarget.key, choice);
    }
    closeCombo();
  });

  ["name", "phone", "pickup", "note"].forEach(function (f) {
    var el = document.getElementById("of-" + f);
    el.addEventListener("input", function () { info[f] = el.value; saveInfo(); document.getElementById("send-order").href = cart.length ? smsHref() : "#"; });
  });
  document.getElementById("send-order").addEventListener("click", function (e) {
    if (!cart.length || !validate()) { e.preventDefault(); return; }
    this.href = smsHref();
  });

  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && cartOpen && !document.getElementById("combo-dialog").open) closeCart(); });
  window.addEventListener("hashchange", function () { applyView(); if (inTakeout()) window.scrollTo(0, 0); });

  // expose for app.js language changes
  window.BLTakeout = { refresh: function () { renderAll(); fillForm(); }, smsHref: smsHref, orderText: orderText, totals: totals };

  fillForm();
  applyView();
  renderAll();
})();
