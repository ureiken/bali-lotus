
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
      details: "Vos coordonnées", name: "Nom", phone: "Téléphone", email: "Courriel", note: "Note (facultatif)",
      notePh: "Allergies, préférences, sans oignons…",
      send: "Envoyer la commande",
      sendHint: "La commande reste en attente jusqu'à votre appel au 418 656-6667. Paiement sur place au ramassage.",
      clear: "Vider la commande", close: "Fermer", back: "Retour au site",
      comboTitle: "Composez votre souper", comboLead: "Un plat de votre choix pour",
      comboFor: "Choix", change: "Modifier", missingChoice: "Choix du souper à faire",
      soupStep: "Soupe", soup1Step: "Soupe 1", soup2Step: "Soupe 2", mainStep: "Plat principal", riceStep: "Riz",
      includedRoll: "Inclus : Rouleau impérial", included: "Inclus", riceExtra: "supplément", rice1Step: "Riz 1", rice2Step: "Riz 2", needRice2: "Veuillez choisir un deuxième riz.",
      needSoup: "Veuillez choisir une soupe.", needSoup2: "Veuillez choisir une deuxième soupe.", needRice: "Veuillez choisir un riz.",
      needName: "Veuillez indiquer votre nom.", needPhone: "Veuillez indiquer un numéro de téléphone valide.",
      needEmail: "Veuillez indiquer un courriel valide.", needAnswer: "Veuillez répondre à la question de vérification.",
      needChoice: "Veuillez choisir le plat de votre table d'hôte.",
      needPickupDate: "Veuillez choisir une date de ramassage ouverte.",
      needPickupTime: "Veuillez choisir une heure de ramassage entre 17 h et 20 h.",
      noPickupToday: "Aucune heure disponible aujourd'hui — veuillez choisir une prochaine journée d'ouverture",
      pickupRequested: "Ramassage demandé",
      sending: "Envoi…", sendFail: "La commande n'a pas pu être envoyée. Réessayez ou appelez le 418 656-6667.",
      confirmCall: "Appelez le 418 656-6667 avec votre numéro de commande pour confirmer. La cuisine commence seulement après la confirmation. Paiement sur place au ramassage.",
      closedCutoff: "La commande en ligne pour aujourd'hui est fermée après 17 h. Pour commander pour emporter, veuillez appeler le 418 656-6667.",
      closedToday: "La commande en ligne est fermée aujourd'hui. Pour commander pour emporter, veuillez appeler le 418 656-6667.",
      newOrder: "Nouvelle commande", challengeWait: "Chargement de la vérification…",
      taxesNote: "Prix du menu, avant taxes.", combo: "Table d'hôte",
      optLegend: "Choix",
      testBanner: "Mode test (coupure 17 h contournée)"
    },
    en: {
      add: "Add", added: "Added", remove: "Remove", qty: "Quantity",
      choose: "Choose", cart: "Your order", viewCart: "View order", items: "item", itemsP: "items",
      empty: "Your order is empty. Add dishes from the menu.",
      subtotal: "Subtotal", gst: "GST (5%)", qst: "QST (9.975%)", total: "Total",
      details: "Your details", name: "Name", phone: "Phone", email: "Email", note: "Note (optional)",
      notePh: "Allergies, preferences, no onions…",
      send: "Submit order",
      sendHint: "The order stays pending until you call 418 656-6667. Pay at pickup.",
      clear: "Clear order", close: "Close", back: "Back to site",
      comboTitle: "Build your dinner", comboLead: "A dish of your choice for",
      comboFor: "Choices", change: "Change", missingChoice: "Dinner choices needed",
      soupStep: "Soup", soup1Step: "Soup 1", soup2Step: "Soup 2", mainStep: "Main dish", riceStep: "Rice",
      includedRoll: "Included: Imperial Roll", included: "Included", riceExtra: "extra", rice1Step: "Rice 1", rice2Step: "Rice 2", needRice2: "Please choose a second rice.",
      needSoup: "Please choose a soup.", needSoup2: "Please choose a second soup.", needRice: "Please choose a rice.",
      needName: "Please enter your name.", needPhone: "Please enter a valid phone number.",
      needEmail: "Please enter a valid email.", needAnswer: "Please answer the verification question.",
      needChoice: "Please choose the dish for your table d'hôte.",
      needPickupDate: "Please choose an open pickup date.",
      needPickupTime: "Please choose a pickup time between 5:00 PM and 8:00 PM.",
      noPickupToday: "No pickup times left today — please choose an upcoming open day",
      pickupRequested: "Requested pickup",
      sending: "Sending…", sendFail: "The order could not be sent. Try again or call 418 656-6667.",
      confirmCall: "Call 418 656-6667 with your order number to confirm. The kitchen starts only after confirmation. Pay at pickup.",
      closedCutoff: "Online ordering for today is closed after 5:00 PM. To place a takeout order, please call 418 656-6667.",
      closedToday: "Online ordering is closed today. To place a takeout order, please call 418 656-6667.",
      newOrder: "New order", challengeWait: "Loading the check…",
      taxesNote: "Menu prices, before taxes.", combo: "Table d'hôte",
      optLegend: "Options",
      testBanner: "Test mode (5:00 PM cutoff bypassed)"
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
    var key = "tdh-" + i;
    combos[key] = { name: td.n[0].trim(), price: cents(td.p), t: td, needsChoice: key === "tdh-1" || !!(CFG.tableDhoteChoices && CFG.tableDhoteChoices[key]) };
  });

  function comboRules() {
    var cc = CFG.comboChoice || {};
    return {
      soupCategory: cc.soupCategory || "soupes",
      mainCategories: cc.mainCategories || ["mixtes", "poulet", "boeuf", "porc", "crevettes"],
      riceCategory: cc.riceCategory || "riz",
      riceRequiredMixtes: (cc.riceRequiredMixtes || []).map(function (s) { return normalizeDishName(s); })
    };
  }
  function keysForCategories(ids) {
    var list = [];
    M.categories.forEach(function (c) {
      if (ids.indexOf(c.id) === -1) return;
      c.items.forEach(function (it, i) {
        var base = c.id + "-" + i;
        if (it.opts) it.opts.forEach(function (o, j) { if (dishes[base + "-" + j]) list.push(base + "-" + j); });
        else if (dishes[base]) list.push(base);
      });
    });
    return list;
  }
  function normalizeDishName(name) {
    return String(name || "").trim().toLowerCase().replace(/\b(?:pnom|phom)\s+penh\b/g, "phnom penh");
  }
  function dishBaseName(key) {
    var d = dishes[key];
    if (!d) return "";
    return normalizeDishName(d.item && d.item.n ? d.item.n[0] : d.name);
  }
  // includesSide: true dans menu-data.js : le plat a déjà son accompagnement, donc pas d'étape riz.
  // includesSide: true in menu-data.js: the dish already has its side, so no rice step.
  function mainNeedsRice(key) {
    var d = dishes[key];
    if (!d) return false;
    return !(d.item && d.item.includesSide === true);
  }
  function dishLabel(key) {
    var d = dishes[key];
    if (!d) return "";
    var L = lang() === "fr" ? 0 : 1;
    if (d.opt) return d.item.n[L].trim() + " – " + d.opt.n[L].trim();
    return d.item.n[L].trim();
  }

  function riceFrenchName(key) {
    var d = dishes[key];
    if (!d || !d.item || !d.item.n) return "";
    return String(d.item.n[0] || "").trim();
  }
  function comboRiceConfig() {
    var c = CFG.comboRice || {};
    return {
      included: (c.included || ["Riz blanc à la vapeur", "Vermicelle de riz"]).map(normalizeDishName),
      otherRice: c.otherRice === "remove" ? "remove" : "extra",
      extraPrices: c.extraPrices || {}
    };
  }
  // 0 = inclus, >0 = supplément en cents, null = riz non offert avec la table d'hôte.
  function riceExtraCents(key) {
    if (!key || !dishes[key] || dishes[key].cat !== comboRules().riceCategory) return null;
    var name = normalizeDishName(riceFrenchName(key));
    var cfg = comboRiceConfig();
    if (cfg.included.indexOf(name) !== -1) return 0;
    if (cfg.otherRice !== "extra") return null;
    var prices = cfg.extraPrices;
    for (var k in prices) {
      if (!Object.prototype.hasOwnProperty.call(prices, k)) continue;
      if (normalizeDishName(k) === name && prices[k] !== "" && prices[k] != null) return cents(prices[k]);
    }
    return null;
  }
  function riceAllowed(key) { return riceExtraCents(key) !== null; }
  function offeredRiceKeys() {
    var keys = keysForCategories([comboRules().riceCategory]).filter(riceAllowed);
    return keys.filter(function (k) { return riceExtraCents(k) === 0; }).concat(keys.filter(function (k) { return riceExtraCents(k) > 0; }));
  }
  // Nombre de choix de riz par combo (Souper du Bali, pour 2 : ricePicks: 2).
  function ricePickCount(key) {
    var profile = comboProfile(key);
    if (!profile || profile.kind === "gastronomique" || !profile.rice) return profile && profile.kind === "gastronomique" ? 1 : 0;
    return Number(profile.ricePicks) >= 2 ? 2 : 1;
  }
  function oneRiceExtra(key) {
    if (!key) return 0;
    var extra = riceExtraCents(key);
    return extra > 0 ? extra : 0;
  }
  function lineRiceExtra(l) {
    if (!l || l.type !== "tdh") return 0;
    return oneRiceExtra(l.rice) + (ricePickCount(l.key) >= 2 ? oneRiceExtra(l.rice2) : 0);
  }
  function riceSummary(key, stepKey) {
    var label = t(stepKey || "riceStep") + " : " + riceFrenchName(key);
    var extra = riceExtraCents(key);
    if (extra > 0) label += " (" + t("riceExtra") + " +" + money(extra) + ")";
    else if (extra === 0) label += " (" + t("included").toLowerCase() + ")";
    return label;
  }
  function comboProfile(key) {
    if (key === "tdh-1") return { kind: "gastronomique" };
    return (CFG.tableDhoteChoices && CFG.tableDhoteChoices[key]) || null;
  }
  function mandarinMain(key) {
    var profile = comboProfile("tdh-0");
    var mains = (profile && profile.mains) || [];
    for (var i = 0; i < mains.length; i++) if (mains[i].key === key) return mains[i];
    return null;
  }
  function includedText(profile) {
    var L = lang() === "fr" ? 0 : 1;
    return ((profile && profile.included) || []).map(function (item) { return item[L]; }).join(", ");
  }
  function comboSummary(line) {
    if (!line) return "";
    var profile = comboProfile(line.key);
    if (!profile) return "";
    if (profile.kind === "gastronomique") {
      var gastro = [];
      if (line.soup && dishes[line.soup]) gastro.push(t("soupStep") + " : " + dishLabel(line.soup));
      gastro.push(t("includedRoll"));
      if (line.choice && dishes[line.choice]) gastro.push(t("mainStep") + " : " + dishLabel(line.choice));
      if (line.rice && dishes[line.rice]) gastro.push(riceSummary(line.rice));
      return gastro.join(" · ");
    }
    var parts = [];
    if (profile.soups >= 1 && line.soup && dishes[line.soup]) parts.push((profile.soups > 1 ? t("soup1Step") : t("soupStep")) + " : " + dishLabel(line.soup));
    if (profile.soups >= 2 && line.soup2 && dishes[line.soup2]) parts.push(t("soup2Step") + " : " + dishLabel(line.soup2));
    if (includedText(profile)) parts.push(t("included") + " : " + includedText(profile));
    var main = mandarinMain(line.choice);
    if (main) parts.push(t("mainStep") + " : " + main.name[lang() === "fr" ? 0 : 1]);
    if (profile.rice && line.rice && dishes[line.rice]) {
      var twoPicks = ricePickCount(line.key) >= 2;
      parts.push(riceSummary(line.rice, twoPicks ? "rice1Step" : "riceStep"));
      if (twoPicks && line.rice2 && dishes[line.rice2]) parts.push(riceSummary(line.rice2, "rice2Step"));
    }
    return parts.join(" · ");
  }
  function comboComplete(line) {
    if (!line) return false;
    var profile = comboProfile(line.key);
    if (!profile) return true;
    if (profile.kind === "gastronomique") {
      if (!line.soup || !dishes[line.soup] || !line.choice || !dishes[line.choice]) return false;
      if (line.rice2) return false;
      if (mainNeedsRice(line.choice)) return !!(line.rice && riceAllowed(line.rice));
      return !line.rice;
    }
    if ((profile.soups || 0) >= 1 && !(line.soup && dishes[line.soup] && dishes[line.soup].cat === comboRules().soupCategory)) return false;
    if ((profile.soups || 0) >= 2 && !(line.soup2 && dishes[line.soup2] && dishes[line.soup2].cat === comboRules().soupCategory)) return false;
    if ((profile.mains || []).length && !mandarinMain(line.choice)) return false;
    if (profile.rice && !(line.rice && riceAllowed(line.rice))) return false;
    if (profile.rice && ricePickCount(line.key) >= 2 && !(line.rice2 && riceAllowed(line.rice2))) return false;
    if (ricePickCount(line.key) < 2 && line.rice2) return false;
    return true;
  }

  // ---------- state (browser only) ----------
  var cart = [];
  var info = { name: "", phone: "", email: "", note: "", pickupDate: "", pickupTime: "" };
  var pickupDateChosen = false;
  var blockedDates = {};
  var PICKUP_SLOTS = (function () {
    var slots = [];
    for (var minutes = 17 * 60; minutes <= 20 * 60; minutes += 15) {
      slots.push(String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0"));
    }
    return slots;
  })();
  var HOLIDAYS = { "2026-12-23": true, "2026-12-24": true, "2026-12-25": true };
  var challenge = null;
  var challengeLoading = false;
  var submitting = false;
  var orderingOpen = true;
  var closedReason = null;
  var testOpen = false;
  function wantsTestOpen() {
    try { return new URLSearchParams(location.search).get("test_open") === "1"; } catch (e) { return false; }
  }
  function closedNotice() {
    return closedReason === "same_day_cutoff" ? t("closedCutoff") : t("closedToday");
  }
  function renderOrderingState() {
    var closed = document.getElementById("takeout-closed");
    var banner = document.getElementById("takeout-test-banner");
    if (closed) {
      closed.hidden = orderingOpen;
      closed.textContent = orderingOpen ? "" : closedNotice();
    }
    if (banner) {
      banner.hidden = !testOpen;
      var frSpan = banner.querySelector('[data-l="fr"]');
      var enSpan = banner.querySelector('[data-l="en"]');
      if (frSpan && enSpan) {
        frSpan.textContent = T.fr.testBanner;
        enSpan.textContent = T.en.testBanner;
      } else {
        banner.textContent = t("testBanner");
      }
    }
  }
  function loadOrderingState() {
    var url = "/api/takeout/menu" + (wantsTestOpen() ? "?test_open=1" : "");
    return fetch(url)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data) return;
        orderingOpen = data.onlineOrderingOpen !== false;
        closedReason = data.closedReason || null;
        testOpen = data.testOpen === true;
        renderOrderingState();
        renderCart();
      })
      .catch(function () {});
  }
  try { var c0 = JSON.parse(localStorage.getItem(CART_KEY) || "[]"); if (Array.isArray(c0)) cart = c0; } catch (e) {}
  try { var i0 = JSON.parse(localStorage.getItem(INFO_KEY) || "{}"); if (i0 && typeof i0 === "object") info = Object.assign(info, i0); } catch (e) {}
  cart = cart.filter(function (l) {
    if (!l || l.qty <= 0) return false;
    if (l.type === "dish") return !!dishes[l.key];
    if (l.type !== "tdh" || !combos[l.key]) return false;
    if (!combos[l.key].needsChoice) return true;
    return comboComplete(l);
  });

  function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) {} }
  function saveInfo() { try { localStorage.setItem(INFO_KEY, JSON.stringify(info)); } catch (e) {} }

  function linePrice(l) { return (l.type === "dish" ? dishes[l.key].price : combos[l.key].price) + lineRiceExtra(l); }
  function totals() {
    var sub = cart.reduce(function (s, l) { return s + linePrice(l) * l.qty; }, 0);
    var gst = Math.round(sub * GST), qst = Math.round(sub * QST);
    var count = cart.reduce(function (s, l) { return s + l.qty; }, 0);
    return { sub: sub, gst: gst, qst: qst, total: sub + gst + qst, count: count };
  }
  function findLine(type, key, choice, soup, rice, soup2, rice2) {
    for (var i = 0; i < cart.length; i++) {
      var line = cart[i];
      if (line.type === type && line.key === key && (line.choice || "") === (choice || "") && (line.soup || "") === (soup || "") && (line.soup2 || "") === (soup2 || "") && (line.rice || "") === (rice || "") && (line.rice2 || "") === (rice2 || "")) return line;
    }
    return null;
  }
  function addLine(type, key, choice, soup, rice, soup2, rice2) {
    var l = findLine(type, key, choice, soup, rice, soup2, rice2);
    if (l) l.qty++; else cart.push({ type: type, key: key, choice: choice || "", soup: soup || "", soup2: soup2 || "", rice: rice || "", rice2: rice2 || "", qty: 1 });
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
    var cats = [{ id: "to-cat-tdh", label: "Table d'hôte" }].concat(M.categories.map(function (c) { return { id: "to-cat-" + c.id, label: lang() === "fr" ? c.fr : c.en }; }));
    var prev = tabs.querySelector('[aria-selected="true"]');
    var sel = prev ? prev.dataset.target : cats[0].id;
    tabs.innerHTML = cats.map(function (c) {
      return '<button class="tab" type="button" data-target="' + c.id + '" aria-selected="' + (c.id === sel) + '">' + esc(c.label) + '</button>';
    }).join("");
    var h = '<section class="to-cat" id="to-cat-tdh"><h3 class="cat-title">Table d\'hôte</h3><div class="to-tdh">' + M.tabledhote.map(function (td, i) {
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
          return '<li><span class="to-chosen-name"><small>' + esc(t("comboFor")) + ' :</small> ' + esc(comboComplete(l) ? comboSummary(l) : t("missingChoice")) + '</span>' +
            stepper(l.qty, 'data-idx="' + idx + '"', cb.name) +
            '<button type="button" class="linkbtn" data-change="' + idx + '">' + esc(t("change")) + '</button></li>';
        }).join("") + '</ul>';
      }
      var unit = td.u[lang() === "fr" ? 0 : 1];
      return '<article class="to-tdh-card' + (td.featured ? " featured" : "") + (q ? " in-cart" : "") + '"><h4>' + esc(cb.name) + '</h4><ol>' + body + '</ol>' +
        '<div class="to-tdh-foot"><div class="tdh-price"><b>' + money(cb.price) + '</b>' + (unit ? '<span>' + esc(unit) + '</span>' : '') + '</div>' + action + '</div>' + chosen + '</article>';
    }).join("") + '</div></section>';
    h += M.categories.map(function (c) {
      return '<section class="to-cat" id="to-cat-' + c.id + '"><h3 class="cat-title">' + esc(lang() === "fr" ? c.fr : c.en) + '</h3>' +
        c.items.map(function (it, i) { return dishRow(c, it, i); }).join("") + '</section>';
    }).join("");
    grid.innerHTML = h;
  }

  // ---------- rendering: cart ----------
  function cartLinesHTML() {
    if (!cart.length) return '<p class="cart-empty">' + esc(t("empty")) + '</p>';
    return '<ul class="cart-lines">' + cart.map(function (l, idx) {
      var name = l.type === "dish" ? dishes[l.key].name : combos[l.key].name;
      var choice = "";
      if (l.type === "tdh" && combos[l.key].needsChoice) {
        choice = '<div class="cart-choice' + (comboComplete(l) ? "" : " missing") + '">' + esc(comboComplete(l) ? comboSummary(l) : t("missingChoice")) +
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
    var pickupBlocked = !pickupChoiceReady();
    send.disabled = !has || submitting || !orderingOpen || pickupBlocked;
    send.setAttribute("aria-disabled", String(!has || submitting || !orderingOpen || pickupBlocked));
    send.setAttribute("aria-busy", submitting ? "true" : "false");
    renderOrderingState();
    var confirmBox = document.getElementById("order-confirm");
    var showingConfirm = confirmBox && !confirmBox.hidden;
    document.getElementById("cart-lines").hidden = showingConfirm;
    document.getElementById("cart-totals").hidden = showingConfirm;
    document.getElementById("order-form").hidden = !has || showingConfirm;
    if (TAKEOUT_ON && has && !challenge && !challengeLoading) loadChallenge();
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
      if (l.type === "tdh" && combos[l.key].needsChoice) out.push("   " + (comboComplete(l) ? comboSummary(l) : "(choix à faire)"));
    });
    out.push("", "Sous-total : " + money(x.sub, "fr"), "TPS (5 %) : " + money(x.gst, "fr"), "TVQ (9,975 %) : " + money(x.qst, "fr"), "Total : " + money(x.total, "fr"), "");
    out.push("Nom : " + info.name.trim(), "Téléphone : " + info.phone.trim(), "Ramassage : " + formatSmsDate(info.pickupDate) + " " + pickupLabel());
    if (info.note.trim()) out.push("Note : " + info.note.trim());
    return out.join("\n");
  }
  function formatSmsDate(dateStr) {
    if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || "";
    var bits = dateStr.split("-").map(Number);
    var day = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2], 17)).getUTCDay();
    if (lang() === "fr") {
      var wd = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
      var mo = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
      return wd[day] + " " + bits[2] + " " + mo[bits[1] - 1];
    }
    var wdEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var moEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return wdEn[day] + ", " + moEn[bits[1] - 1] + " " + bits[2];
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
    if (!on) {
      closeCart();
      closeCombo();
    }
    renderCart();
  }
  function leaveTakeout(event) {
    if (event) event.preventDefault();
    closeCombo();
    closeCart();
    var home = location.pathname + location.search;
    try { history.replaceState(null, "", home || "/"); } catch (e) {}
    applyView();
    window.scrollTo(0, 0);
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
  function comboOptionHTML(name, key, current) {
    var d = dishes[key];
    return '<label class="combo-opt"><input type="radio" name="' + name + '" value="' + key + '"' + (key === current ? " checked" : "") + '><span class="combo-radio" aria-hidden="true"></span>' +
      '<span class="combo-name">' + esc(dishLabel(key)) + spiceHTML(d.spice) + '</span></label>';
  }
  function comboNamedOptionHTML(name, key, label, current) {
    return '<label class="combo-opt"><input type="radio" name="' + name + '" value="' + key + '"' + (key === current ? " checked" : "") + '><span class="combo-radio" aria-hidden="true"></span>' +
      '<span class="combo-name">' + esc(label) + '</span></label>';
  }
  function includedHTML(profile) {
    var L = lang() === "fr" ? 0 : 1;
    var items = (profile && profile.included) || [];
    if (!items.length) return "";
    return '<div class="combo-included"><strong>' + esc(t("included")) + '</strong><ul>' + items.map(function (item) {
      return "<li>" + esc(item[L]) + "</li>";
    }).join("") + "</ul></div>";
  }
  function soupGroupHTML(stepKey, inputName, current) {
    var rules = comboRules();
    return '<div class="combo-group"><h4>' + esc(t(stepKey)) + '</h4>' + keysForCategories([rules.soupCategory]).map(function (k) { return comboOptionHTML(inputName, k, current); }).join("") + "</div>";
  }
  function riceOptionHTML(key, current, inputName) {
    var extra = riceExtraCents(key);
    var tag = extra > 0
      ? '<span class="combo-rice-tag">+' + money(extra) + '</span>'
      : '<span class="combo-rice-tag is-included">' + esc(t("included")) + '</span>';
    return '<label class="combo-opt"><input type="radio" name="' + (inputName || "combo-rice") + '" value="' + key + '"' + (key === current ? " checked" : "") + '><span class="combo-radio" aria-hidden="true"></span>' +
      '<span class="combo-name">' + esc(riceFrenchName(key)) + spiceHTML(dishes[key].spice) + '</span>' + tag + '</label>';
  }
  function riceGroupHTML(current, pick) {
    var second = pick === 2;
    var inputName = second ? "combo-rice2" : "combo-rice";
    var title = pick ? t(second ? "rice2Step" : "rice1Step") : t("riceStep");
    return '<div class="combo-group" id="' + (second ? "combo-rice2" : "combo-rice") + '"><h4>' + esc(title) + '</h4>' + offeredRiceKeys().map(function (k) { return riceOptionHTML(k, current, inputName); }).join("") + "</div>";
  }
  function riceGroupsHTML(key, line) {
    if (ricePickCount(key) >= 2) return riceGroupHTML(line.rice || "", 1) + riceGroupHTML(line.rice2 || "", 2);
    return riceGroupHTML(line.rice || "");
  }
  function resetComboDialogScroll() {
    var dlg = document.getElementById("combo-dialog");
    if (!dlg) return;
    if (dlg.scrollTop) dlg.scrollTop = 0;
    if (dlg.scrollLeft) dlg.scrollLeft = 0;
  }
  function scrollComboListTo(el) {
    var list = document.getElementById("combo-list");
    if (!list || !el || el.hidden) return;
    var listRect = list.getBoundingClientRect();
    var rect = el.getBoundingClientRect();
    if (rect.top < listRect.top + 4) list.scrollTop -= (listRect.top + 4 - rect.top);
    else if (rect.bottom > listRect.bottom - 4) list.scrollTop += (rect.bottom - listRect.bottom + 8);
    resetComboDialogScroll();
  }
  function syncComboRice(reveal) {
    var main = document.querySelector('#combo-list input[name="combo-choice"]:checked');
    var riceGroup = document.getElementById("combo-rice");
    if (!riceGroup) return;
    var show = !!(main && mainNeedsRice(main.value));
    riceGroup.hidden = !show;
    if (!show) riceGroup.querySelectorAll("input").forEach(function (input) { input.checked = false; });
    resetComboDialogScroll();
    if (reveal && show) scrollComboListTo(riceGroup);
  }
  function openCombo(key, idx) {
    comboTarget = { key: key, idx: (idx === undefined ? null : idx) };
    var dlg = document.getElementById("combo-dialog");
    var line = idx !== null && idx !== undefined && cart[idx] ? cart[idx] : {};
    var rules = comboRules();
    var profile = comboProfile(key) || {};
    document.getElementById("combo-dialog-sub").textContent = combos[key].name;
    document.getElementById("combo-dialog-title").textContent = t("comboTitle");
    if (profile.kind === "gastronomique") {
      document.getElementById("combo-list").innerHTML =
        soupGroupHTML("soupStep", "combo-soup", line.soup || "") +
        '<p class="combo-included">' + esc(t("includedRoll")) + '</p>' +
        '<div class="combo-group"><h4>' + esc(t("mainStep")) + '</h4>' + keysForCategories(rules.mainCategories).map(function (k) { return comboOptionHTML("combo-choice", k, line.choice || ""); }).join("") + '</div>' +
        riceGroupHTML(line.rice || "");
      syncComboRice(false);
    } else {
      var html = "";
      if ((profile.soups || 0) >= 1) html += soupGroupHTML(profile.soups > 1 ? "soup1Step" : "soupStep", "combo-soup", line.soup || "");
      if ((profile.soups || 0) >= 2) html += soupGroupHTML("soup2Step", "combo-soup2", line.soup2 || "");
      html += includedHTML(profile);
      if ((profile.mains || []).length) {
        html += '<div class="combo-group"><h4>' + esc(t("mainStep")) + '</h4>' + profile.mains.map(function (main) {
          return comboNamedOptionHTML("combo-choice", main.key, main.name[lang() === "fr" ? 0 : 1], line.choice || "");
        }).join("") + "</div>";
      }
      if (profile.rice) html += riceGroupsHTML(key, line);
      document.getElementById("combo-list").innerHTML = html;
    }
    document.getElementById("combo-confirm").textContent = (idx !== null && idx !== undefined) ? (lang() === "fr" ? "Confirmer" : "Confirm") : t("add");
    syncComboChrome();
    document.getElementById("combo-error").hidden = true;
    resetComboDialogScroll();
    var list = document.getElementById("combo-list");
    if (list) list.scrollTop = 0;
    document.body.classList.add("combo-open");
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    resetComboDialogScroll();
    if (list) list.scrollTop = 0;
  }
  function syncComboChrome() {
    var closeBtn = document.getElementById("combo-close");
    if (closeBtn) closeBtn.textContent = t("close");
    var cancel = document.getElementById("combo-cancel");
    if (cancel) cancel.setAttribute("aria-label", t("close"));
  }
  function closeCombo() {
    var dlg = document.getElementById("combo-dialog");
    if (typeof dlg.close === "function") dlg.close(); else dlg.removeAttribute("open");
    resetComboDialogScroll();
    document.body.classList.remove("combo-open");
  }

  // ---------- form ----------
  function torontoToday() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  function addDays(dateStr, days) {
    var parts = dateStr.split("-").map(Number);
    var utc = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
    return utc.toISOString().slice(0, 10);
  }
  function weekdayName(dateStr) {
    var parts = dateStr.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", weekday: "long" }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 17)));
  }
  function torontoLocalMs(dateStr, timeStr) {
    var ymd = dateStr.split("-").map(Number);
    var hm = timeStr.split(":").map(Number);
    var utc = Date.UTC(ymd[0], ymd[1] - 1, ymd[2], hm[0], hm[1], 0);
    for (var i = 0; i < 3; i++) {
      var parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).formatToParts(new Date(utc));
      var get = function (type) { return parts.find(function (part) { return part.type === type; }).value; };
      var asUtc = Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day")), Number(get("hour")), Number(get("minute")), 0);
      var wanted = Date.UTC(ymd[0], ymd[1] - 1, ymd[2], hm[0], hm[1], 0);
      utc += wanted - asUtc;
    }
    return utc;
  }
  function pickupLeadOk(dateStr, timeStr) {
    return torontoLocalMs(dateStr, timeStr) >= Date.now() + 30 * 60 * 1000;
  }
  function pickupDateOpen(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || dateStr < torontoToday()) return false;
    if (HOLIDAYS[dateStr] || blockedDates[dateStr]) return false;
    var day = weekdayName(dateStr);
    return day === "Wednesday" || day === "Thursday" || day === "Friday" || day === "Saturday" || day === "Sunday";
  }
  function availablePickupSlots(dateStr) {
    if (!pickupDateOpen(dateStr)) return [];
    if (dateStr !== torontoToday()) return PICKUP_SLOTS.slice();
    return PICKUP_SLOTS.filter(function (slot) { return pickupLeadOk(dateStr, slot); });
  }
  function nextPickupDateWithSlots() {
    var cursor = torontoToday();
    for (var i = 0; i < 28; i++) {
      if (availablePickupSlots(cursor).length) return cursor;
      cursor = addDays(cursor, 1);
    }
    return "";
  }
  function pickupChoiceReady() {
    return availablePickupSlots(info.pickupDate).indexOf(info.pickupTime) !== -1;
  }
  function syncPickupNotice() {
    var note = document.getElementById("pickup-lead-note");
    var emptyToday = info.pickupDate === torontoToday() && availablePickupSlots(info.pickupDate).length === 0;
    if (note) {
      note.hidden = !emptyToday;
      note.textContent = emptyToday ? t("noPickupToday") : "";
    }
    var send = document.getElementById("send-order");
    if (send) {
      var blocked = !pickupChoiceReady();
      if (blocked) {
        send.disabled = true;
        send.setAttribute("aria-disabled", "true");
      }
    }
  }
  function pickupTimeLabel(hhmm) {
    var match = /^(\d{2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!match) return String(hhmm || "");
    var h = Number(match[1]);
    var m = match[2];
    if (lang() === "en") return (h % 12 || 12) + ":" + m + " " + (h >= 12 ? "PM" : "AM");
    return h + " h " + m;
  }
  function pickupDateLabel(dateStr) {
    var parts = dateStr.split("-").map(Number);
    return new Intl.DateTimeFormat(lang() === "fr" ? "fr-CA" : "en-CA", { timeZone: "America/Toronto", weekday: "long", day: "numeric", month: "long" }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 17)));
  }
  function renderPickupChoices() {
    var dateEl = document.getElementById("of-pickup-date");
    var timeEl = document.getElementById("of-pickup-time");
    if (!dateEl || !timeEl) return;
    var dates = [];
    var cursor = torontoToday();
    for (var i = 0; i < 28; i++) {
      if (pickupDateOpen(cursor)) dates.push(cursor);
      cursor = addDays(cursor, 1);
    }
    if (info.pickupDate && dates.indexOf(info.pickupDate) === -1) info.pickupDate = "";
    var todayEmpty = availablePickupSlots(torontoToday()).length === 0;
    if (!pickupDateChosen && (!info.pickupDate || (info.pickupDate === torontoToday() && todayEmpty))) {
      info.pickupDate = nextPickupDateWithSlots() || dates[0] || "";
    }
    if (!info.pickupDate) info.pickupDate = nextPickupDateWithSlots() || dates[0] || "";
    dateEl.innerHTML = dates.map(function (date) {
      return '<option value="' + date + '"' + (date === info.pickupDate ? " selected" : "") + ">" + esc(pickupDateLabel(date)) + "</option>";
    }).join("");
    var slots = availablePickupSlots(info.pickupDate);
    if (slots.indexOf(info.pickupTime) === -1) info.pickupTime = slots[0] || "";
    timeEl.disabled = slots.length === 0;
    timeEl.innerHTML = slots.length
      ? slots.map(function (slot) {
          return '<option value="' + slot + '"' + (slot === info.pickupTime ? " selected" : "") + ">" + esc(pickupTimeLabel(slot)) + "</option>";
        }).join("")
      : '<option value="">—</option>';
    syncPickupNotice();
  }
  function loadBlockedDates() {
    return fetch("/api/blocked-dates")
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        blockedDates = {};
        ((data && data.blockedDates) || []).forEach(function (row) { if (row && row.date) blockedDates[row.date] = true; });
        renderPickupChoices();
      })
      .catch(function () { renderPickupChoices(); });
  }
  function fillForm() {
    ["name", "phone", "email", "note"].forEach(function (f) {
      var el = document.getElementById("of-" + f);
      if (el && el.value !== info[f]) el.value = info[f] || "";
    });
    renderPickupChoices();
  }
  var orderErrorField = "";
  function setOrderError(msg, field) {
    var err = document.getElementById("order-error");
    if (!err) return;
    orderErrorField = msg ? (field || "server") : "";
    err.textContent = msg || "";
    err.hidden = !msg;
  }
  function clearOrderError() { setOrderError("", ""); }
  function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim()); }
  function isFieldValid(field) {
    if (field === "choice") return !cart.some(function (l) { return l.type === "tdh" && combos[l.key].needsChoice && !comboComplete(l); });
    if (field === "name") return !!info.name.trim();
    if (field === "phone") return (info.phone.match(/\d/g) || []).length >= 10;
    if (field === "email") return validEmail(info.email);
    if (field === "pickupDate") return pickupDateOpen(info.pickupDate) && !(info.pickupDate === torontoToday() && availablePickupSlots(info.pickupDate).length === 0);
    if (field === "pickupTime") return pickupChoiceReady();
    if (field === "answer") {
      var ansEl = document.getElementById("takeout-challenge-answer");
      return !!(challenge && ansEl && (ansEl.value || "").trim());
    }
    return true;
  }
  function clearOrderErrorIfValid(field) {
    var err = document.getElementById("order-error");
    if (!err || err.hidden) return;
    if (orderErrorField === field) {
      if (isFieldValid(field)) clearOrderError();
      return;
    }
    if (orderErrorField === "server" && isFieldValid(field)) clearOrderError();
  }
  function validate() {
    var msg = "";
    var field = "";
    var answer = (document.getElementById("takeout-challenge-answer").value || "").trim();
    if (cart.some(function (l) { return l.type === "tdh" && combos[l.key].needsChoice && !comboComplete(l); })) { msg = t("needChoice"); field = "choice"; }
    else if (!info.name.trim()) { msg = t("needName"); field = "name"; }
    else if ((info.phone.match(/\d/g) || []).length < 10) { msg = t("needPhone"); field = "phone"; }
    else if (!validEmail(info.email)) { msg = t("needEmail"); field = "email"; }
    else if (!pickupDateOpen(info.pickupDate)) { msg = t("needPickupDate"); field = "pickupDate"; }
    else if (info.pickupDate === torontoToday() && availablePickupSlots(info.pickupDate).length === 0) { msg = t("noPickupToday"); field = "pickupDate"; }
    else if (!pickupChoiceReady()) { msg = t("needPickupTime"); field = "pickupTime"; }
    else if (!challenge || !answer) { msg = t("needAnswer"); field = "answer"; }
    setOrderError(msg, field);
    if (msg) {
      var focusId = !info.name.trim() ? "of-name" : (info.phone.match(/\d/g) || []).length < 10 ? "of-phone" : !validEmail(info.email) ? "of-email" : "takeout-challenge-answer";
      var f = document.getElementById(focusId); if (f && msg !== t("needChoice")) f.focus();
    }
    return !msg;
  }
  function renderChallenge() {
    var prompt = document.getElementById("takeout-challenge-prompt");
    if (!prompt) return;
    prompt.textContent = challenge ? (challenge.prompt[lang()] || challenge.prompt.fr) : t("challengeWait");
  }
  var challengeTries = 0;
  var CHALLENGE_RETRY_BUDGET = 8;
  function resetChallengeRetries() { challengeTries = 0; }
  function loadChallenge() {
    challenge = null;
    challengeLoading = true;
    var answer = document.getElementById("takeout-challenge-answer");
    if (answer) answer.value = "";
    renderChallenge();
    fetch("/api/challenge")
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok || !result.data) throw new Error("challenge");
        resetChallengeRetries();
        challenge = result.data;
        challengeLoading = false;
        renderChallenge();
      })
      .catch(function () {
        challenge = null;
        challengeLoading = false;
        challengeTries += 1;
        if (challengeTries < CHALLENGE_RETRY_BUDGET) {
          renderChallenge();
          setTimeout(loadChallenge, 400);
          return;
        }
        renderChallenge();
      });
  }
  function showConfirm(order) {
    var box = document.getElementById("order-confirm");
    document.getElementById("confirm-code").textContent = order.orderCode;
    document.getElementById("confirm-lines").innerHTML = '<ul class="cart-lines">' + order.items.map(function (line) {
      var choice = line.comboChoiceNameFr ? '<div class="cart-choice">' + esc(line.comboChoiceNameFr) + '</div>' : "";
      return '<li class="cart-line"><div class="cart-line-main"><span class="cart-name">' + esc(line.qty + " × " + line.nameFr) + '</span><span class="cart-amt">' + money(line.lineTotalCents) + '</span></div>' + choice + '</li>';
    }).join("") + '</ul>' +
      '<dl class="totals">' +
      '<div><dt>' + esc(t("subtotal")) + '</dt><dd>' + money(order.subtotalCents) + '</dd></div>' +
      '<div><dt>' + esc(t("gst")) + '</dt><dd>' + money(order.gstCents) + '</dd></div>' +
      '<div><dt>' + esc(t("qst")) + '</dt><dd>' + money(order.qstCents) + '</dd></div>' +
      '<div class="grand"><dt>' + esc(t("total")) + '</dt><dd>' + money(order.totalCents) + '</dd></div></dl>' +
      (order.pickupDate && order.pickupTime ? '<p class="confirm-pickup">' + esc(t("pickupRequested")) + " : " + esc(pickupDateLabel(order.pickupDate) + " · " + pickupTimeLabel(order.pickupTime)) + "</p>" : "");
    document.getElementById("confirm-call").textContent = t("confirmCall");
    clearOrderError();
    box.hidden = false;
    document.getElementById("order-form").hidden = true;
  }
  function torontoNowTime() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  }
  function takeoutCutoffBlocksSubmit() {
    if (CFG.takeoutCutoffEnabled !== true || wantsTestOpen()) return false;
    var today = torontoToday();
    return pickupDateOpen(today) && torontoNowTime() >= "17:00";
  }
  function revalidateTakeoutAtSubmit() {
    return Promise.all([loadBlockedDates(), loadOrderingState()]).then(function () {
      renderPickupChoices();
      if (!orderingOpen) return closedNotice();
      if (takeoutCutoffBlocksSubmit()) return t("closedCutoff");
      if (!pickupDateOpen(info.pickupDate)) return t("needPickupDate");
      if (info.pickupDate === torontoToday() && availablePickupSlots(info.pickupDate).length === 0) return t("noPickupToday");
      if (!pickupChoiceReady() || !pickupLeadOk(info.pickupDate, info.pickupTime)) return t("needPickupTime");
      return "";
    });
  }
  function releaseTakeoutSubmit() {
    submitting = false;
    var send = document.getElementById("send-order");
    if (send) send.setAttribute("aria-busy", "false");
    renderCart();
  }
  function submitOrder(e) {
    e.preventDefault();
    if (!cart.length || submitting) return;
    resetChallengeRetries();
    submitting = true;
    renderCart();
    revalidateTakeoutAtSubmit().then(function (scheduleError) {
      if (scheduleError || !orderingOpen || !validate()) {
        if (scheduleError) setOrderError(scheduleError, "pickupDate");
        releaseTakeoutSubmit();
        return;
      }
      postTakeoutOrder();
    }).catch(function () {
      setOrderError(t("sendFail"), "server");
      releaseTakeoutSubmit();
    });
  }

  function postTakeoutOrder() {
    var payload = {
      name: info.name.trim(),
      phone: info.phone.trim(),
      email: info.email.trim(),
      notes: info.note.trim(),
      pickupDate: info.pickupDate,
      pickupTime: info.pickupTime,
      lang: lang(),
      website: (document.getElementById("of-website") || {}).value || "",
      items: cart.map(function (line) { return { type: line.type, key: line.key, soup: line.soup || "", soup2: line.soup2 || "", choice: line.choice || "", rice: line.rice || "", rice2: line.rice2 || "", riceExtraCents: lineRiceExtra(line), qty: line.qty }; }),
      challengeNonce: challenge.nonce,
      challengeIssuedAt: challenge.issuedAt,
      challengeA: challenge.a,
      challengeB: challenge.b,
      challengeSignature: challenge.signature,
      challengeAnswer: document.getElementById("takeout-challenge-answer").value.trim(),
      testOpen: wantsTestOpen()
    };
    fetch("/api/takeout/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok) {
          var message = result.data && result.data.message;
          setOrderError(message ? (message[lang()] || message.fr) : t("sendFail"), "server");
          resetChallengeRetries();
          loadChallenge();
          return;
        }
        cart = [];
        saveCart();
        showConfirm(result.data.order);
        renderTakeoutMenu();
      })
      .catch(function () {
        setOrderError(t("sendFail"), "server");
        resetChallengeRetries();
        loadChallenge();
      })
      .then(function () {
        releaseTakeoutSubmit();
      });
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
  document.getElementById("cart-clear").addEventListener("click", function () { cart = []; saveCart(); clearOrderError(); renderAll(); });
  document.getElementById("combo-cancel").addEventListener("click", closeCombo);
  document.getElementById("combo-close").addEventListener("click", closeCombo);
  document.getElementById("combo-list").addEventListener("change", function (e) {
    if (e.target && e.target.name === "combo-choice") syncComboRice(true);
    var er = document.getElementById("combo-error");
    if (er && !er.hidden) {
      var msg = er.textContent;
      if ((msg === t("needSoup") && document.querySelector('#combo-list input[name="combo-soup"]:checked')) ||
          (msg === t("needSoup2") && document.querySelector('#combo-list input[name="combo-soup2"]:checked')) ||
          (msg === t("needChoice") && document.querySelector('#combo-list input[name="combo-choice"]:checked')) ||
          (msg === t("needRice") && document.querySelector('#combo-list input[name="combo-rice"]:checked')) ||
          (msg === t("needRice2") && document.querySelector('#combo-list input[name="combo-rice2"]:checked'))) {
        er.hidden = true;
        er.textContent = "";
      }
    }
    resetComboDialogScroll();
    requestAnimationFrame(resetComboDialogScroll);
    setTimeout(resetComboDialogScroll, 0);
  });
  document.getElementById("combo-dialog").addEventListener("scroll", resetComboDialogScroll);
  document.getElementById("combo-dialog").addEventListener("close", function () {
    resetComboDialogScroll();
    document.body.classList.remove("combo-open");
  });
  document.getElementById("combo-list").addEventListener("focusin", function () {
    resetComboDialogScroll();
    requestAnimationFrame(resetComboDialogScroll);
  });
  document.getElementById("combo-confirm").addEventListener("click", function () {
    var soupSel = document.querySelector('#combo-list input[name="combo-soup"]:checked');
    var soup2Sel = document.querySelector('#combo-list input[name="combo-soup2"]:checked');
    var sel = document.querySelector('#combo-list input[name="combo-choice"]:checked');
    var riceSel = document.querySelector('#combo-list input[name="combo-rice"]:checked');
    var rice2Sel = document.querySelector('#combo-list input[name="combo-rice2"]:checked');
    var er = document.getElementById("combo-error");
    var profile = comboProfile(comboTarget.key) || {};
    var soup = "";
    var soup2 = "";
    var choice = "";
    var rice = "";
    var rice2 = "";
    if (profile.kind === "gastronomique") {
      if (!soupSel) { er.hidden = false; er.textContent = t("needSoup"); return; }
      if (!sel) { er.hidden = false; er.textContent = t("needChoice"); return; }
      choice = sel.value;
      soup = soupSel.value;
      if (mainNeedsRice(choice)) {
        if (!riceSel) { er.hidden = false; er.textContent = t("needRice"); return; }
        rice = riceSel.value;
      }
    } else {
      if ((profile.soups || 0) >= 1) {
        if (!soupSel) { er.hidden = false; er.textContent = t("needSoup"); return; }
        soup = soupSel.value;
      }
      if ((profile.soups || 0) >= 2) {
        if (!soup2Sel) { er.hidden = false; er.textContent = t("needSoup2"); return; }
        soup2 = soup2Sel.value;
      }
      if ((profile.mains || []).length) {
        if (!sel) { er.hidden = false; er.textContent = t("needChoice"); return; }
        choice = sel.value;
      }
      if (profile.rice) {
        if (!riceSel) { er.hidden = false; er.textContent = t("needRice"); return; }
        rice = riceSel.value;
        if (ricePickCount(comboTarget.key) >= 2) {
          if (!rice2Sel) { er.hidden = false; er.textContent = t("needRice2"); return; }
          rice2 = rice2Sel.value;
        }
      }
    }
    if (comboTarget.idx !== null && cart[comboTarget.idx]) {
      var line = cart[comboTarget.idx];
      var same = findLine("tdh", line.key, choice, soup, rice, soup2, rice2);
      if (same && same !== line) { same.qty += line.qty; cart.splice(comboTarget.idx, 1); }
      else { line.choice = choice; line.soup = soup; line.soup2 = soup2; line.rice = rice; line.rice2 = rice2; }
      saveCart(); renderAll();
    } else {
      addLine("tdh", comboTarget.key, choice, soup, rice, soup2, rice2);
    }
    clearOrderErrorIfValid("choice");
    closeCombo();
  });

  ["name", "phone", "email", "note"].forEach(function (f) {
    var el = document.getElementById("of-" + f);
    var onEdit = function () {
      info[f] = el.value;
      saveInfo();
      if (f !== "note") clearOrderErrorIfValid(f);
    };
    el.addEventListener("input", onEdit);
    el.addEventListener("change", onEdit);
  });
  ["pickup-date", "pickup-time"].forEach(function (f) {
    var el = document.getElementById("of-" + f);
    if (!el) return;
    el.addEventListener("change", function () {
      var key = f === "pickup-date" ? "pickupDate" : "pickupTime";
      info[key] = el.value;
      if (f === "pickup-date") {
        pickupDateChosen = true;
        renderPickupChoices();
        renderCart();
      }
      clearOrderErrorIfValid(key);
      if (f === "pickup-date") clearOrderErrorIfValid("pickupTime");
      saveInfo();
    });
  });
  var challengeAns = document.getElementById("takeout-challenge-answer");
  if (challengeAns) {
    var onAnsEdit = function () { clearOrderErrorIfValid("answer"); };
    challengeAns.addEventListener("input", onAnsEdit);
    challengeAns.addEventListener("change", onAnsEdit);
  }
  document.getElementById("order-form").addEventListener("submit", submitOrder);
  document.getElementById("takeout-challenge-refresh").addEventListener("click", function () {
    resetChallengeRetries();
    if (orderErrorField === "answer" || orderErrorField === "server") clearOrderError();
    loadChallenge();
  });
  document.getElementById("new-order").addEventListener("click", function () {
    document.getElementById("order-confirm").hidden = true;
    document.getElementById("cart-lines").hidden = false;
    document.getElementById("cart-totals").hidden = false;
    loadChallenge();
    renderAll();
  });

  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && cartOpen && !document.getElementById("combo-dialog").open) closeCart(); });
  var backLink = document.querySelector(".to-back");
  if (backLink) backLink.addEventListener("click", leaveTakeout);
  window.addEventListener("hashchange", function () { applyView(); if (inTakeout()) window.scrollTo(0, 0); });
  window.addEventListener("popstate", function () { applyView(); if (inTakeout()) window.scrollTo(0, 0); });

  // expose for app.js language changes
  window.BLTakeout = { refresh: function () {
    renderAll(); fillForm(); renderChallenge(); renderOrderingState(); syncComboChrome();
    var cartBtn = document.getElementById("cart-btn");
    if (cartBtn) cartBtn.setAttribute("aria-label", lang() === "fr" ? "Votre commande" : "Your order");
    var cartClose = document.getElementById("cart-close");
    if (cartClose) cartClose.setAttribute("aria-label", t("close"));
    var toTabs = document.getElementById("to-tabs");
    if (toTabs) toTabs.setAttribute("aria-label", lang() === "fr" ? "Catégories" : "Categories");
  }, totals: totals };
  setInterval(function () { if (inTakeout()) { renderPickupChoices(); renderCart(); } }, 30000);

  fillForm();
  applyView();
  renderAll();
  if (TAKEOUT_ON) {
    loadOrderingState();
    loadBlockedDates();
  }
})();
