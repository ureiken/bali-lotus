import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { slotsForDate, isBookableSlot, isManualSlot, isOutsideOnlineSlots, ONLINE_RESERVATION_SLOTS_BY_WEEKDAY } from "../worker/worker.js";

// Fixed "now": Sunday 2026-12-27 10:00 Toronto (15:00 UTC), before every test date.
const now = new Date("2026-12-27T15:00:00Z");
const WTS = ["17:00", "17:30", "18:00", "18:30", "19:00"];
const FS = ["17:00", "17:30", "19:00", "19:30"];
const days = [
  ["Sun 2027-01-03", "2027-01-03", WTS],
  ["Mon 2026-12-28", "2026-12-28", []],
  ["Tue 2026-12-29", "2026-12-29", []],
  ["Wed 2026-12-30", "2026-12-30", WTS],
  ["Thu 2026-12-31", "2026-12-31", WTS],
  ["Fri 2027-01-01", "2027-01-01", FS],
  ["Sat 2027-01-02", "2027-01-02", FS],
];
const allTimes = [];
for (let m = 16 * 60 + 30; m <= 21 * 60; m += 15) allTimes.push(String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"));
let checks = 0;
for (const [label, date, expected] of days) {
  const info = slotsForDate(date);
  assert.deepEqual(info.slots, expected, label + " slot list");
  assert.equal(info.closed, expected.length === 0, label + " closed");
  for (const time of allTimes) {
    assert.equal(isBookableSlot(date, time, now), expected.includes(time), label + " " + time);
    checks++;
  }
  console.log("PASS", label, "slots:", info.slots.join(" ") || "(closed)");
}
console.log("PASS", checks, "date/time booking checks (every 15 min from 16:30 to 21:00)");

assert.equal(isBookableSlot("2027-01-01", "18:00", now), false);
assert.equal(isBookableSlot("2027-01-02", "18:30", now), false);
assert.equal(isBookableSlot("2027-01-01", "20:00", now), false);
assert.equal(isBookableSlot("2026-12-30", "19:30", now), false);
assert.equal(isOutsideOnlineSlots("2027-01-01", "18:00"), true);
assert.equal(isOutsideOnlineSlots("2026-12-30", "19:30"), true);
assert.equal(isOutsideOnlineSlots("2027-01-01", "19:30"), false);
assert.equal(isOutsideOnlineSlots("2026-12-28", "18:00"), false);
console.log("PASS Fri 18:00, Sat 18:30, Fri 20:00, Wed 19:30 rejected; closed days keep the generic error");

// Admin/manual path keeps 15-minute slots 17:00-20:00 on every day.
for (const t of ["17:00", "17:15", "18:00", "18:45", "19:30", "19:45", "20:00"]) assert.equal(isManualSlot(t), true, t);
assert.equal(isManualSlot("20:15"), false);
console.log("PASS admin manual slots unchanged (17:00-20:00 every 15 min)");

// Frontend config mirrors the worker map.
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL("../site-config.js", import.meta.url), "utf8"), ctx);
assert.deepEqual(JSON.parse(JSON.stringify(ctx.window.BL_CONFIG.onlineReservationSlotsByWeekday)), JSON.parse(JSON.stringify(ONLINE_RESERVATION_SLOTS_BY_WEEKDAY)));
assert.equal(ctx.window.BL_CONFIG.takeoutEnabled, false);
const front = fs.readFileSync(new URL("../reservation.js", import.meta.url), "utf8");
const m = front.match(/var FALLBACK_ONLINE_SLOTS_BY_WEEKDAY = (\{[\s\S]*?\n  \};)/);
assert.ok(m, "fallback map found");
const fallback = vm.runInNewContext("(" + m[1].replace(/;$/, "") + ")");
assert.deepEqual(JSON.parse(JSON.stringify(fallback)), JSON.parse(JSON.stringify(ONLINE_RESERVATION_SLOTS_BY_WEEKDAY)));
console.log("PASS site-config.js and reservation.js fallback mirror the worker map; takeoutEnabled stays false");
console.log("ALL 30-MINUTE SLOT CHECKS PASSED");
