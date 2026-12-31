import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SAME_DAY_CUTOFF,
  isBookableSlot,
  isSameDayOnlineCutoff,
  sameDayCutoffSubmitError,
  slotsForDate,
  torontoToday,
} from "./worker.js";

// America/Toronto is EST (UTC-5) on these December/January dates.
const THU = "2026-12-31";
const FRI = "2027-01-01";
const MON = "2027-01-04";

function toronto(isoLocal) {
  return new Date(`${isoLocal}-05:00`);
}

function availability(dateStr, now) {
  const info = slotsForDate(dateStr);
  const today = torontoToday(now);
  const cutoff = isSameDayOnlineCutoff(dateStr, now);
  const slots = info.closed || cutoff || dateStr < today
    ? []
    : info.slots.filter((slot) => isBookableSlot(dateStr, slot, now));
  return {
    closed: info.closed || dateStr < today || cutoff,
    reason: dateStr < today ? "past" : cutoff && !info.closed ? "same_day_cutoff" : info.reason,
    slots,
  };
}

describe("same-day online reservation cutoff", () => {
  it("uses 16:30 as the named cutoff", () => {
    assert.equal(SAME_DAY_CUTOFF, "16:30");
  });

  it("keeps today open before 16:30", () => {
    const now = toronto("2026-12-31T16:29:00");
    assert.equal(isSameDayOnlineCutoff(THU, now), false);
    const result = availability(THU, now);
    assert.equal(result.closed, false);
    assert.ok(result.slots.includes("17:00"));
    assert.equal(sameDayCutoffSubmitError(THU, now), null);
  });

  it("closes today at exactly 16:30", () => {
    const now = toronto("2026-12-31T16:30:00");
    const result = availability(THU, now);
    assert.equal(result.closed, true);
    assert.equal(result.reason, "same_day_cutoff");
    assert.deepEqual(result.slots, []);
  });

  it("closes today after 16:30 and leaves tomorrow open", () => {
    const now = toronto("2026-12-31T16:45:00");
    const today = availability(THU, now);
    assert.equal(today.reason, "same_day_cutoff");
    assert.deepEqual(today.slots, []);
    const tomorrow = availability(FRI, now);
    assert.equal(tomorrow.closed, false);
    assert.ok(tomorrow.slots.includes("17:00"));
  });

  it("keeps a closed Monday as weekly_closed", () => {
    const now = toronto("2027-01-04T16:45:00");
    const result = availability(MON, now);
    assert.equal(result.closed, true);
    assert.equal(result.reason, "weekly_closed");
    assert.deepEqual(result.slots, []);
  });

  it("rejects a same-day submit at and after 16:30", () => {
    const atCutoff = sameDayCutoffSubmitError(THU, toronto("2026-12-31T16:30:00"));
    const after = sameDayCutoffSubmitError(THU, toronto("2026-12-31T18:00:00"));
    for (const result of [atCutoff, after]) {
      assert.equal(result.status, 400);
      assert.equal(result.error, "same_day_cutoff");
      assert.match(result.message.fr, /appeler le restaurant directement/);
      assert.match(result.message.en, /call the restaurant directly/);
    }
    assert.equal(sameDayCutoffSubmitError(FRI, toronto("2026-12-31T18:00:00")), null);
  });
});
