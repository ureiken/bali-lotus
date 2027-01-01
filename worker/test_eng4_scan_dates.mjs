// ENG-4: scanned 1970 dates and past/invalid date flags on the scan review screen.
// Runs the real client helpers from admin.js (extracted by name) and the Worker's normalizeScanRow.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { normalizeScanRow, normalizeScanDate } from "./worker.js";

const adminSrc = fs.readFileSync(new URL("../admin.js", import.meta.url), "utf8");
const workerSrc = fs.readFileSync(new URL("./worker.js", import.meta.url), "utf8");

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

let fakeToday = "2026-12-30";
const ctx = { torontoToday: () => fakeToday };
vm.createContext(ctx);
for (const name of ["scanIsIsoDate", "scanIsRealDate", "scanAdjustDate", "scanDateFlags"]) {
  vm.runInContext(extractFn(adminSrc, name), ctx);
}
const clientAdjust = (v) => JSON.parse(JSON.stringify(ctx.scanAdjustDate(v)));
const clientFlags = (v) => JSON.parse(JSON.stringify(ctx.scanDateFlags(v)));

const torontoToday = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

let passed = 0;
function check(label, fn) { fn(); passed++; console.log("PASS " + label); }

// --- Client: 1970 rewrite (today fixed at 2026-12-30) ---
check("client 1970-12-31 -> 2026-12-31", () => {
  assert.deepEqual(clientAdjust("1970-12-31"), { date: "2026-12-31", yearAdjusted: true });
});
check("client 1970-01-05 -> 2027-01-05 (month/day already passed)", () => {
  assert.deepEqual(clientAdjust("1970-01-05"), { date: "2027-01-05", yearAdjusted: true });
});
check("client 1970 with today's month/day stays this year", () => {
  assert.equal(clientAdjust("1970-12-30").date, "2026-12-30");
});
check("client leaves non-1970 dates alone, even past ones", () => {
  assert.deepEqual(clientAdjust("2026-12-28"), { date: "2026-12-28", yearAdjusted: false });
  assert.deepEqual(clientAdjust("2025-06-15"), { date: "2025-06-15", yearAdjusted: false });
  assert.deepEqual(clientAdjust("1971-01-05"), { date: "1971-01-05", yearAdjusted: false });
});
check("client leaves impossible 1970 dates unchanged (1970-02-29, 02-31, 04-31, 13-01, 00-10)", () => {
  for (const v of ["1970-02-29", "1970-02-31", "1970-04-31", "1970-13-01", "1970-00-10"]) {
    assert.deepEqual(clientAdjust(v), { date: v, yearAdjusted: false });
    assert.equal(clientFlags(v).invalid, true);
  }
});
check("client non-ISO date becomes empty (unchanged behavior)", () => {
  assert.equal(clientAdjust("31 déc 2026").date, "");
  assert.equal(clientAdjust("").date, "");
});
check("client 1970-02-28 rolls forward normally", () => {
  fakeToday = "2026-03-01";
  assert.equal(clientAdjust("1970-02-28").date, "2027-02-28");
  fakeToday = "2026-12-30";
});
check("client year rollover across New Year in Toronto", () => {
  fakeToday = "2027-01-01";
  assert.equal(clientAdjust("1970-12-31").date, "2027-12-31");
  assert.equal(clientAdjust("1970-01-01").date, "2027-01-01");
  fakeToday = "2026-12-30";
});

// --- Client: review flags ---
check("client flags past dates, not today or future", () => {
  assert.deepEqual(clientFlags("2026-12-29"), { past: true, invalid: false });
  assert.deepEqual(clientFlags("2026-12-28"), { past: true, invalid: false });
  assert.deepEqual(clientFlags("2026-12-30"), { past: false, invalid: false });
  assert.deepEqual(clientFlags("2027-01-05"), { past: false, invalid: false });
  assert.deepEqual(clientFlags("1970-12-31"), { past: true, invalid: false });
});
check("client flags impossible dates as invalid, not past", () => {
  assert.deepEqual(clientFlags("2026-02-31"), { past: false, invalid: true });
  assert.deepEqual(clientFlags("2026-13-01"), { past: false, invalid: true });
});
check("client empty date is not flagged", () => {
  assert.deepEqual(clientFlags(""), { past: false, invalid: false });
});

// --- Worker: normalizeScanRow uses the real Toronto today ---
const today = torontoToday();
const y = Number(today.slice(0, 4));
function expected(md) {
  for (let yr = y; yr <= y + 8; yr++) {
    const c = yr + "-" + md;
    const d = new Date(c + "T00:00:00Z");
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === c && c >= today) return c;
  }
  return null;
}
check("worker rewrites 1970-12-31 and 1970-01-05 to earliest year >= today", () => {
  for (const md of ["12-31", "01-05", "02-28", "06-15", today.slice(5)]) {
    const row = normalizeScanRow({ name: "T", date: "1970-" + md, time: "17:00" });
    assert.equal(row.date, expected(md), md);
    assert.equal(row.yearAdjusted, row.date !== "1970-" + md);
  }
});
check("worker rewrites French header form '31 déc 1970'", () => {
  const row = normalizeScanRow({ name: "T", date: "Samedi 31 déc 1970", time: "17:00" });
  assert.equal(row.date, expected("12-31"));
  assert.equal(row.yearAdjusted, true);
});
check("worker leaves impossible 1970-02-29 unchanged and unadjusted", () => {
  const row = normalizeScanRow({ name: "Karine B.", date: "1970-02-29", time: "18:30" });
  assert.equal(row.date, "1970-02-29");
  assert.equal(row.yearAdjusted, false);
});
check("worker leaves non-1970 dates unchanged", () => {
  // ENG-6: a past date with no explicit year rolls forward; an explicit year stays.
  // Future dates stay unchanged. See inferScannedDate.
  const rolled = (value) => {
    if (value >= today) return value;
    const md = value.slice(5);
    for (let yr = y; yr <= y + 1; yr++) {
      const candidate = yr + "-" + md;
      const parsed = new Date(candidate + "T00:00:00Z");
      if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === candidate && candidate >= today) return candidate;
    }
    return value;
  };
  for (const v of ["2026-12-28", "2025-06-15", "2027-01-05", "1971-01-05"]) {
    const row = normalizeScanRow({ name: "T", date: v, time: "17:00" });
    const want = rolled(v);
    assert.equal(row.date, want);
    assert.equal(row.yearAdjusted, want !== v);
  }
  const explicit = normalizeScanRow({ name: "T", date: "2026-12-28", dateText: "28 décembre 2026", yearExplicit: true, time: "17:00" });
  assert.equal(explicit.date, "2026-12-28");
  assert.equal(normalizeScanDate("2026-12-28"), "2026-12-28");
});
check("worker keeps unreadable date empty", () => {
  assert.equal(normalizeScanRow({ name: "T", date: "", time: "17:00" }).date, "");
});

// --- Worker prompt is built per request, not at module scope ---
check("scan prompt is a function using torontoToday(), called inside the handler", () => {
  assert.match(workerSrc, /function scanPrompt\(\) \{[\s\S]*?const today = torontoToday\(\);/);
  assert.match(workerSrc, /text: scanPrompt\(\)/);
  assert.doesNotMatch(workerSrc, /const SCAN_PROMPT = /);
  assert.doesNotMatch(workerSrc, /\$\{new Date\(\)\.getUTCFullYear\(\)\}/);
});

// --- Cache-bust parity: both admin pages reference the same admin.js version ---
check("admin.html and admin/index.html share the admin.js cache-bust string", () => {
  const a = fs.readFileSync(new URL("../admin.html", import.meta.url), "utf8").match(/admin\.js\?v=([^"]+)/);
  const b = fs.readFileSync(new URL("../admin/index.html", import.meta.url), "utf8").match(/admin\.js\?v=([^"]+)/);
  assert.ok(a && b);
  assert.equal(a[1], b[1]);
  assert.notEqual(a[1], "20261226-nom-wide");
});

console.log("ALL " + passed + " ENG-4 SCAN DATE CHECKS PASSED");
