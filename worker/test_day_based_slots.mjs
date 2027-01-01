import assert from "node:assert/strict";
import { slotsForDate, isBookableSlot, isManualSlot, isOutsideOnlineSlots } from "../worker/worker.js";

// Fixed "now": Sunday 2026-12-27 10:00 Toronto (15:00 UTC), before any test date.
const now = new Date("2026-12-27T15:00:00Z");
const cases = [
  ["Wed 2026-12-30", "2026-12-30", "19:00", true],
  ["Wed 2026-12-30", "2026-12-30", "19:30", false],
  ["Wed 2026-12-30", "2026-12-30", "20:00", false],
  ["Thu 2026-12-31", "2026-12-31", "19:00", true],
  ["Thu 2026-12-31", "2026-12-31", "20:00", false],
  ["Thu 2026-12-31", "2026-12-31", "19:30", false],
  ["Sun 2027-01-03", "2027-01-03", "19:00", true],
  ["Sun 2027-01-03", "2027-01-03", "20:00", false],
  ["Sun 2027-01-03", "2027-01-03", "19:30", false],
  ["Fri 2027-01-01", "2027-01-01", "19:30", true],
  ["Fri 2027-01-01", "2027-01-01", "20:00", false],
  ["Fri 2027-01-01", "2027-01-01", "20:30", false],
  ["Fri 2027-01-01", "2027-01-01", "18:00", false],
  ["Sat 2027-01-02", "2027-01-02", "18:30", false],
  ["Sat 2027-01-02", "2027-01-02", "20:00", false],
  ["Sat 2027-01-02", "2027-01-02", "19:30", true],
  ["Mon 2026-12-28", "2026-12-28", "18:00", false],
  ["Tue 2026-12-29", "2026-12-29", "18:00", false],
  ["Mon 2026-12-28", "2026-12-28", "19:30", false],
];
let pass = 0;
for (const [label, date, time, expected] of cases) {
  const got = isBookableSlot(date, time, now);
  assert.equal(got, expected, label + " " + time);
  pass++;
  console.log("PASS", label, time, expected ? "allowed" : "rejected");
}
assert.deepEqual(slotsForDate("2026-12-30").slots, ["17:00","17:30","18:00","18:30","19:00"]);
assert.deepEqual(slotsForDate("2027-01-03").slots, ["17:00","17:30","18:00","18:30","19:00"]);
assert.deepEqual(slotsForDate("2026-12-31").slots, ["17:00","17:30","18:00","18:30","19:00"]);
assert.deepEqual(slotsForDate("2027-01-01").slots, ["17:00","17:30","19:00","19:30"]);
assert.deepEqual(slotsForDate("2027-01-02").slots, ["17:00","17:30","19:00","19:30"]);
assert.deepEqual(slotsForDate("2026-12-28").slots, []);
assert.deepEqual(slotsForDate("2026-12-29").slots, []);
console.log("PASS slot lists per day");
assert.equal(isOutsideOnlineSlots("2026-12-30", "19:30"), true);
assert.equal(isOutsideOnlineSlots("2026-12-30", "19:00"), false);
assert.equal(isOutsideOnlineSlots("2027-01-01", "20:00"), true);
assert.equal(isOutsideOnlineSlots("2027-01-01", "18:00"), true);
assert.equal(isOutsideOnlineSlots("2027-01-01", "19:30"), false);
assert.equal(isOutsideOnlineSlots("2026-12-28", "20:00"), false);
console.log("PASS outside-slot detection (specific FR/EN message)");
// Admin/manual path keeps 15-minute slots up to 20:00 on every day.
for (const t of ["17:00","17:15","19:30","19:45","20:00"]) assert.equal(isManualSlot(t), true, t);
assert.equal(isManualSlot("20:15"), false);
console.log("PASS admin manual slots unchanged (17:00-20:00 every 15 min)");
console.log("ALL " + pass + " BOOKING CASES PASSED");
