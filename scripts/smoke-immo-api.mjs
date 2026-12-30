import assert from "node:assert/strict";

const baseUrl = (process.env.IMMO_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const cookie = process.env.IMMO_COOKIE ?? "";

function headers(extra = {}) {
  return {
    ...(cookie ? { cookie } : {}),
    ...extra,
  };
}

// 1. Unauthenticated / invalid ID checks
const unauthRes = await fetch(`${baseUrl}/api/immo/economics`, { cache: "no-store" });
assert.equal(unauthRes.status, 401, "GET /economics ohne Session muss 401 liefern");

if (!cookie) {
  console.log("smoke-immo-api: OK (401-Guard geprüft; IMMO_COOKIE für Auth-Tests setzen)");
  process.exit(0);
}

const badValRes = await fetch(`${baseUrl}/api/immo/valuations/not-a-uuid`, {
  method: "PATCH",
  headers: headers({ "content-type": "application/json" }),
  body: JSON.stringify({ estimatedValueEur: 190000 }),
});
assert.ok([400, 404].includes(badValRes.status), `Ungültige Valuation-ID muss 400/404 liefern, got ${badValRes.status}`);

const badReceiptRes = await fetch(`${baseUrl}/api/immo/journal/not-a-uuid/receipt`, {
  headers: headers(),
});
assert.ok([400, 404].includes(badReceiptRes.status), `Ungültige Journal-ID muss 400/404 liefern, got ${badReceiptRes.status}`);

console.log("smoke-immo-api: OK");