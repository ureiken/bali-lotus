import assert from "node:assert/strict";
import worker, {
  validateGuestFields,
  isValidNanpPhone,
  hasDisallowedMarkup,
  checkRateLimit,
  writeRequestAudit,
  rejectBadOrigin,
  getAdminAlertRecipients,
  hasUrlLikeText,
} from "./worker.js";

// --- 1. validateGuestFields: valid French/English names & NANP phones ---
{
  const ok1 = validateGuestFields({
    name: "Élodie Tremblay",
    phone: "418 656-6667",
    email: "elodie@example.ca",
    notes: "Allergie aux arachides, table tranquille svp.",
  });
  assert.equal(ok1.ok, true);
  assert.equal(ok1.name, "Élodie Tremblay");
  assert.equal(ok1.formattedPhone, "418 656-6667");

  const ok2 = validateGuestFields({
    name: "Jean-François O'Connor",
    phone: "+1 (514) 842-1234",
  });
  assert.equal(ok2.ok, true);
  assert.equal(ok2.formattedPhone, "514 842-1234");
}

// --- 2. validateGuestFields: reject HTML/script, control chars, URLs, junk names ---
{
  for (const badName of [
    "<script>alert(1)</script>",
    "Jean <img src=x>",
    "a\x00b",
    "a\u200Bb",
    "https://spam.example.com",
    "www.spam.ca",
    "aaa",
    "xxxx",
    "asdf",
    "qwerty",
    "99",
    "test",
    "<>",
  ]) {
    const res = validateGuestFields({ name: badName, phone: "418 656-6667" });
    assert.equal(res.ok, false, `Expected name "${badName}" to fail`);
    assert.equal(res.field, "name");
  }

  // Staging allowTestNames allows "TEST" while still blocking HTML/junk
  const stagingTest = validateGuestFields(
    { name: "TEST QA", phone: "418 656-6667" },
    { allowTestNames: true },
  );
  assert.equal(stagingTest.ok, true);
  const stagingScript = validateGuestFields(
    { name: "TEST <script>", phone: "418 656-6667" },
    { allowTestNames: true },
  );
  assert.equal(stagingScript.ok, false);
}

// --- 3. NANP phone validation ---
{
  for (const good of ["418 656-6667", "514-842-1234", "1-418-656-6667", "(819) 562-4819"]) {
    assert.equal(isValidNanpPhone(good), true, `Expected phone "${good}" to pass`);
  }
  for (const bad of [
    "000 000-0000",
    "111 111-1111",
    "123 456-7890",
    "418 555-5555",
    "418 555-0199",
    "555 555-5555",
    "418 111-1111",
    "418 123-4567",
    "12345",
  ]) {
    assert.equal(isValidNanpPhone(bad), false, `Expected phone "${bad}" to fail`);
  }
}

// --- 4. Notes & email rejection ---
{
  const badNotesHtml = validateGuestFields({
    name: "Marie Lavoie",
    phone: "418 656-6667",
    notes: "<b>bold</b>",
  });
  assert.equal(badNotesHtml.ok, false);
  assert.equal(badNotesHtml.field, "notes");

  const badNotesUrl = validateGuestFields({
    name: "Marie Lavoie",
    phone: "418 656-6667",
    notes: "Visit https://evil.example.com for deals",
  });
  assert.equal(badNotesUrl.ok, false);
  assert.equal(badNotesUrl.field, "notes");

  const badEmail = validateGuestFields({
    name: "Marie Lavoie",
    phone: "418 656-6667",
    email: "not-an-email",
  });
  assert.equal(badEmail.ok, false);
  assert.equal(badEmail.field, "email");

  const reqEmail = validateGuestFields(
    { name: "Marie Lavoie", phone: "418 656-6667", email: "" },
    { requireEmail: true },
  );
  assert.equal(reqEmail.ok, false);
  assert.equal(reqEmail.field, "email");
}

// --- 5. Multi-window rate_hits with expires_at (15m cleanup must NOT wipe 24h rows) ---
{
  const hits = [];
  const audits = [];
  const mockEnv = {
    DB: {
      prepare(sql) {
        return {
          bind(...params) {
            return {
              async run() {
                const s = sql.toLowerCase();
                if (s.startsWith("delete from rate_hits")) {
                  const [now, key, cutoff] = params;
                  for (let i = hits.length - 1; i >= 0; i--) {
                    const row = hits[i];
                    if ((row.expires_at != null && row.expires_at <= now) ||
                        (row.expires_at == null && row.bucket === key && row.hit_at <= cutoff)) {
                      hits.splice(i, 1);
                    }
                  }
                } else if (s.startsWith("insert into rate_hits")) {
                  const [bucket, hit_at, expires_at] = params;
                  hits.push({ bucket, hit_at, expires_at });
                } else if (s.startsWith("delete from request_audit")) {
                  const [pruneBefore] = params;
                  for (let i = audits.length - 1; i >= 0; i--) {
                    if (audits[i].created_at < pruneBefore) audits.splice(i, 1);
                  }
                } else if (s.startsWith("insert into request_audit")) {
                  const [id, endpoint, outcome, reason, ip, country, asn, user_agent, created_at] = params;
                  audits.push({ id, endpoint, outcome, reason, ip, country, asn, user_agent, created_at });
                }
                return { success: true };
              },
              async all() {
                const s = sql.toLowerCase();
                if (s.includes("from rate_hits")) {
                  const [bucket, cutoff] = params;
                  const matching = hits.filter((r) => r.bucket === bucket && r.hit_at > cutoff);
                  const oldest = matching.length ? Math.min(...matching.map((r) => r.hit_at)) : null;
                  return { results: [{ n: matching.length, oldest }] };
                }
                return { results: [] };
              },
            };
          },
        };
      },
    },
  };

  // Seed an older 24h hit from 2 hours ago (still valid for 22 more hours)
  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  hits.push({
    bucket: "book:ip24h:1.2.3.4",
    hit_at: twoHoursAgo,
    expires_at: twoHoursAgo + 24 * 60 * 60 * 1000,
  });

  // Trigger 15m bucket 3 times -> 4th blocked with Retry-After > 0
  assert.equal((await checkRateLimit(mockEnv, "book:ip15m:1.2.3.4", 3, 15 * 60 * 1000)).allowed, true);
  assert.equal((await checkRateLimit(mockEnv, "book:ip15m:1.2.3.4", 3, 15 * 60 * 1000)).allowed, true);
  assert.equal((await checkRateLimit(mockEnv, "book:ip15m:1.2.3.4", 3, 15 * 60 * 1000)).allowed, true);
  const blocked = await checkRateLimit(mockEnv, "book:ip15m:1.2.3.4", 3, 15 * 60 * 1000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1 && blocked.retryAfterSec <= 900);

  // Verify the 2-hour-old 24h row survived the 15m cleanup!
  const remaining24h = hits.filter((r) => r.bucket === "book:ip24h:1.2.3.4");
  assert.equal(remaining24h.length, 1, "15m cleanup must NOT wipe 24h rate_hits rows");

  // --- 6. writeRequestAudit + 30-day pruning + UA truncation + zero PII ---
  audits.push({
    id: "old",
    endpoint: "POST /api/reservations",
    outcome: "rejected",
    reason: "old",
    ip: "9.9.9.9",
    country: "CA",
    asn: "123",
    user_agent: "old-ua",
    created_at: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
  });
  const longUa = "Mozilla/5.0 " + "x".repeat(300);
  const fakeReq = new Request("https://bali-lotus.com/api/reservations", {
    method: "POST",
    headers: {
      "cf-connecting-ip": "203.0.113.42",
      "cf-ipcountry": "CA",
      "user-agent": longUa,
    },
  });
  Object.defineProperty(fakeReq, "cf", { value: { asn: 577, country: "CA" } });
  await writeRequestAudit(mockEnv, fakeReq, {
    endpoint: "POST /api/reservations",
    outcome: "rejected",
    reason: "origin_denied",
  });
  assert.equal(audits.length, 1, "31-day-old audit row should be pruned");
  assert.equal(audits[0].ip, "203.0.113.42");
  assert.equal(audits[0].country, "CA");
  assert.equal(audits[0].asn, "577");
  assert.ok(audits[0].user_agent.length <= 200);
  assert.equal(audits[0].reason, "origin_denied");

  // --- 7. POST /api/reservations rejects missing Origin/Referer with 403 and logs audit ---
  const noOriginReq = new Request("https://bali-lotus.com/api/reservations", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.99" },
    body: JSON.stringify({ partySize: 2 }),
  });
  const res403 = await worker.fetch(noOriginReq, mockEnv, {});
  assert.equal(res403.status, 403);
  assert.equal(audits[audits.length - 1].reason, "origin_denied");
}

// --- 8. Tightened URL detection: French missing-space typos allowed, real URLs blocked ---
{
  for (const okNote of [
    "Près de la fenêtre.Ca serait super",
    "Table tranquille.Ça serait apprécié",
    "Allergie noix.ca serait gentil de noter",
    "Table pour deux.Co-op birthday dinner",
  ]) {
    const res = validateGuestFields({ name: "Marie Lavoie", phone: "418 656-6667", notes: okNote });
    assert.equal(res.ok, true, `Expected note "${okNote}" to pass`);
  }
  for (const badUrl of [
    "https://evil.ca",
    "http://spam.com/deal",
    "www.spam.ca",
    "spam.com",
    "evil.ca/promo",
    "shop.evil.ca",
    "t.me/spamgroup",
    "bit.ly/abc123",
  ]) {
    assert.equal(hasUrlLikeText(badUrl), true, `Expected URL "${badUrl}" to be detected`);
    const res = validateGuestFields({ name: "Marie Lavoie", phone: "418 656-6667", notes: `Check ${badUrl} now` });
    assert.equal(res.ok, false, `Expected note with "${badUrl}" to fail`);
    assert.equal(res.field, "notes");
  }
}

// --- 9. getAdminAlertRecipients reads comma-separated env var safely ---
{
  assert.deepEqual(getAdminAlertRecipients({}), []);
  assert.deepEqual(getAdminAlertRecipients({ ADMIN_ALERT_RECIPIENTS: "  " }), []);
  assert.deepEqual(
    getAdminAlertRecipients({
      ADMIN_ALERT_RECIPIENTS: " staff1@example.com , invalid-email, staff2@example.com, staff1@example.com ",
    }),
    ["staff1@example.com", "staff2@example.com"],
  );
}

// --- 10. reservation.js frontend validators execute cleanly (no ReferenceError) ---
{
  const fs = await import("node:fs");
  const vm = await import("node:vm");
  const resSrc = fs.readFileSync(new URL("../reservation.js", import.meta.url), "utf8");
  const helperBlockMatch = resSrc.match(/var CONTROL_OR_ZERO_WIDTH_RE =[\s\S]*?function isValidNotes\(raw\) \{[\s\S]*?\n  \}/);
  assert.ok(helperBlockMatch, "Could not extract reservation.js validator block");
  const helperPrefix = resSrc.match(/function nationalDigits\([\s\S]*?\n  \}/);
  assert.ok(helperPrefix, "Could not extract reservation.js phone helpers");
  const sandbox = {};
  vm.runInNewContext(
    helperPrefix[0] + "\n" + helperBlockMatch[0] + "\nthis.__api = { hasUrlLikeText, isValidGuestName, isValidNanpPhone, isValidEmail, isValidNotes };",
    sandbox,
  );
  const api = sandbox.__api;
  assert.equal(api.hasUrlLikeText("Près de la fenêtre.Ca serait super"), false);
  assert.equal(api.hasUrlLikeText("https://evil.ca"), true);
  assert.equal(api.hasUrlLikeText("www.spam.ca"), true);
  assert.equal(api.hasUrlLikeText("spam.com"), true);
  assert.equal(api.isValidGuestName("Élodie Tremblay"), true);
  assert.equal(api.isValidGuestName("<script>alert(1)</script>"), false);
  assert.equal(api.isValidNanpPhone("418 656-6667"), true);
  assert.equal(api.isValidNanpPhone("000 000-0000"), false);
  assert.equal(api.isValidNotes("Près de la fenêtre.Ca serait super"), true);
  assert.equal(api.isValidNotes("Visit https://spam.com"), false);
}

console.log("ALL ISSUE #39 SECURITY HARDENING UNIT TESTS PASSED");
