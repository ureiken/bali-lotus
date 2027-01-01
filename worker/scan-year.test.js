import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { inferScannedDate, parseFrenchDayMonth } from "./worker.js";

const TODAY = "2026-12-31";

describe("inferScannedDate", () => {
  it("reads Samedi 2 janvier with no year as 2027-01-02 when today is 2026-12-31", () => {
    const result = inferScannedDate({
      date: "2026-01-02",
      dateText: "Samedi 2 janvier",
      yearExplicit: false,
      pageWeekday: "Samedi",
      pageHeader: "Samedi 2 janvier",
    }, TODAY);
    assert.equal(result.date, "2027-01-02");
  });

  it("rolls a past inferred date forward to the next year", () => {
    const result = inferScannedDate({
      date: "2026-01-02",
      dateText: "2 janvier",
      yearExplicit: false,
    }, TODAY);
    assert.equal(result.date, "2027-01-02");
  });

  it("uses the weekday to pick the matching year", () => {
    const result = inferScannedDate({
      date: "2026-01-02",
      yearExplicit: false,
      pageWeekday: "Saturday",
    }, TODAY);
    assert.equal(result.date, "2027-01-02");
    const friday = inferScannedDate({
      date: "2026-12-25",
      yearExplicit: false,
      pageWeekday: "vendredi",
    }, "2026-12-20");
    assert.equal(friday.date, "2026-12-25");
  });

  it("lets a page year such as Janvier 2027 win over the model year", () => {
    const result = inferScannedDate({
      date: "2026-01-02",
      yearExplicit: false,
      pageHeader: "Janvier 2027",
      pageYear: 2027,
      pageMonth: 1,
    }, TODAY);
    assert.equal(result.date, "2027-01-02");
  });

  it("does not override an explicit year written on the entry", () => {
    const result = inferScannedDate({
      date: "2026-01-02",
      dateText: "2 janvier 2026",
      yearExplicit: true,
      pageYear: 2027,
      pageWeekday: "Samedi",
    }, TODAY);
    assert.equal(result.date, "2026-01-02");
    assert.equal(result.yearExplicit, true);
  });

  it("still rewrites a 1970 scan date", () => {
    const result = inferScannedDate({ date: "1970-01-02", yearExplicit: false }, TODAY);
    assert.equal(result.date, "2027-01-02");
  });

  it("leaves an impossible 1970-02-29 unchanged instead of jumping to a far leap year", () => {
    const result = inferScannedDate({ date: "1970-02-29", yearExplicit: false }, TODAY);
    assert.equal(result.date, "1970-02-29");
    assert.equal(result.yearAdjusted, false);
  });

  it("rolls an inferred past date such as 2026-12-28 forward", () => {
    const result = inferScannedDate({ date: "2026-12-28", yearExplicit: false }, TODAY);
    assert.equal(result.date, "2027-12-28");
  });

  it("keeps French day/month order", () => {
    assert.deepEqual(parseFrenchDayMonth("02/01"), { day: 2, month: 1, year: null });
    assert.deepEqual(parseFrenchDayMonth("2 janvier"), { day: 2, month: 1, year: null });
    const result = inferScannedDate({
      date: "2026-02-01",
      dateText: "02/01",
      yearExplicit: false,
      pageWeekday: "Samedi",
    }, TODAY);
    assert.equal(result.date, "2027-01-02");
  });
});
