import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rewriteScanYear1970, isScanCalendarDate, inferScannedDate } from "./worker.js";

const TODAY = "2026-12-30";

describe("rewriteScanYear1970", () => {
  it("keeps month and day and uses the current year when that date is still ahead", () => {
    assert.equal(rewriteScanYear1970("1970-12-31", TODAY), "2026-12-31");
  });

  it("rolls to next year when the month and day have already passed", () => {
    assert.equal(rewriteScanYear1970("1970-01-05", TODAY), "2027-01-05");
  });

  it("keeps today when the 1970 month and day match today", () => {
    assert.equal(rewriteScanYear1970("1970-12-30", TODAY), "2026-12-30");
  });

  it("does not rewrite a non-1970 year", () => {
    assert.equal(rewriteScanYear1970("2026-12-29", TODAY), "2026-12-29");
    assert.equal(rewriteScanYear1970("2025-06-15", TODAY), "2025-06-15");
    assert.equal(rewriteScanYear1970("1971-01-05", TODAY), "1971-01-05");
  });

  it("leaves impossible 1970 dates unchanged", () => {
    for (const value of ["1970-02-29", "1970-02-31", "1970-04-31", "1970-13-01", "1970-00-10"]) {
      assert.equal(rewriteScanYear1970(value, TODAY), value);
      assert.equal(isScanCalendarDate(value), false);
    }
  });

  it("does not invent a date when a rewritten month-day cannot land on a real calendar day", () => {
    assert.equal(isScanCalendarDate("1970-02-29"), false);
    assert.equal(rewriteScanYear1970("1970-02-29", TODAY), "1970-02-29");
    assert.equal(inferScannedDate({ date: "1970-02-29" }, TODAY).date, "1970-02-29");
  });

  it("accepts a real leap day in a later year when the source date is a real 1970 day", () => {
    assert.equal(rewriteScanYear1970("1970-02-28", "2026-03-01"), "2027-02-28");
  });
});
