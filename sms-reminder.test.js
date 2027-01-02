// ENG-8: 24-hour SMS times and Friday/Saturday first-service reminder.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const adminSrc = fs.readFileSync(new URL("./admin.js", import.meta.url), "utf8");

function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  assert.ok(start >= 0, "missing function " + name);
  let depth = 0;
  for (let i = src.indexOf("{", start); i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error("unbalanced " + name);
}

function loadSms(langCode) {
  const ctx = { lang: () => (langCode === "en" ? "en" : "fr") };
  vm.createContext(ctx);
  for (const name of ["formatSmsTime", "weekdayIndex", "firstServiceSmsReminder", "smsBody"]) {
    vm.runInContext(extractFn(adminSrc, name), ctx);
  }
  return ctx;
}

const guest = { name: "Camille", confirmationCode: "AB12", partySize: 2, status: "confirmed" };

function baseFr(row, time) {
  return "Bonjour " + row.name + ", votre réservation Bali Lotus " + row.confirmationCode + " est acceptée pour le " + row.date + " à " + time + ", " + row.partySize + " personne(s).";
}

describe("ENG-8 Friday and Saturday first-service SMS reminder", () => {
  it("shows à 17h00 and the 19h00 reminder for Friday 17:00", () => {
    const ctx = loadSms("fr");
    const row = { ...guest, date: "2027-01-01", time: "17:00" };
    const body = ctx.smsBody(row);
    const base = baseFr(row, "17h00");
    assert.equal(body.includes("à 17h00"), true);
    assert.equal(body, base + " Petit rappel : le vendredi et samedi, le premier service est d'une durée de 2 heures. Votre table sera donc réservée jusqu'à 19h00.");
  });

  it("shows 17h30 for Saturday 17:30 and 19h00 with no reminder for Friday 19:00", () => {
    const ctx = loadSms("fr");
    const sat = { ...guest, date: "2027-01-02", time: "17:30" };
    assert.equal(ctx.smsBody(sat).includes("à 17h30"), true);
    const fri = { ...guest, date: "2027-01-01", time: "19:00" };
    assert.equal(ctx.smsBody(fri), baseFr(fri, "19h00"));
  });

  it("shows English 17:00 and uses 24-hour time on decline", () => {
    const en = loadSms("en");
    const row = { ...guest, date: "2027-01-01", time: "17:00" };
    assert.equal(en.smsBody(row).includes("at 17:00"), true);
    assert.match(en.smsBody(row), /reserved until 19:00\.$/);
    assert.match(en.smsBody({ ...guest, date: "2027-01-02", time: "17:30" }), /reserved until 19:30\.$/);
    const declined = en.smsBody({ ...row, status: "cancelled" });
    assert.equal(declined.includes("at 17:00"), true);
    assert.equal(declined.includes("Quick reminder"), false);
  });
});
