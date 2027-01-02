import assert from "node:assert/strict";
import {
  allOnlineSlotsBlocked,
  isWholeDayBlocked,
  normalizeBlockedTimes,
  parseBlockedTimes,
  slotsForDate,
} from "./worker.js";

const FRI = "2027-01-08";

assert.equal(parseBlockedTimes(null), null);
assert.equal(isWholeDayBlocked({ date: FRI, times: null }), true);
assert.equal(isWholeDayBlocked({ date: FRI }), true);
assert.deepEqual(normalizeBlockedTimes(FRI, ["17:00"]), { ok: true, times: ["17:00"] });
assert.equal(normalizeBlockedTimes(FRI, ["18:00"]).ok, false);
assert.deepEqual(slotsForDate(FRI).slots, ["17:00", "17:30", "19:00", "19:30"]);
assert.equal(allOnlineSlotsBlocked(FRI, { times: JSON.stringify(["17:00"]) }), false);
assert.equal(allOnlineSlotsBlocked(FRI, { times: JSON.stringify(["17:00", "17:30", "19:00", "19:30"]) }), true);
assert.equal(allOnlineSlotsBlocked(FRI, { times: null }), true);

console.log("PASS ENG-10 blocked slot helpers");
