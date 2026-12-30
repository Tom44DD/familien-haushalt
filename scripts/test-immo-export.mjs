import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// Lädt src/lib/immoExport.ts ohne separate Test-Runner-Abhängigkeit
const sourcePath = path.resolve("src/lib/immoExport.ts");
const sourceCode = fs.readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(sourceCode, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});

const moduleObj = { exports: {} };
vm.runInNewContext(outputText, { module: moduleObj, exports: moduleObj.exports });
const { buildImmoCsv, buildImmoDatevCsv } = moduleObj.exports;

function parseCsvLine(line) {
  const cols = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ";") {
      cols.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cols.push(current);
  return cols;
}

const sampleRows = [
  {
    id: "1",
    entry_date: "2026-12-01",
    reference: "RE-2026-01",
    category: "Kaltmiete",
    entry_type: "income",
    allocatable: false,
    status: "paid",
    amount_cents: 125000,
    notes: "WG Zimmer A",
    receipt_name: null,
    receipt_required: false,
    receipt_missing: false,
  },
  {
    id: "2",
    entry_date: "2026-12-05",
    reference: "RE-2026-02",
    category: "Renovierung",
    entry_type: "expense",
    allocatable: false,
    status: "open",
    amount_cents: 450050,
    notes: "=SUM(A1:A2)",
    receipt_name: null,
    receipt_required: true,
    receipt_missing: true,
  },
  {
    id: "3",
    entry_date: "2026-12-10",
    reference: "RE-2026-03",
    category: "WEG-Verwaltung",
    entry_type: "expense",
    allocatable: true,
    status: "paid",
    amount_cents: 32000,
    notes: "Hausgeld",
    receipt_name: "abrechnung.pdf",
    receipt_required: true,
    receipt_missing: false,
  },
];

// 1. CSV: BOM, Header, Beleg-Flags, Formula-Injection-Schutz
const csv = buildImmoCsv(sampleRows);
assert.ok(csv.startsWith("\uFEFF"), "CSV muss mit UTF-8 BOM beginnen");
const csvLines = csv.slice(1).split("\r\n");
assert.equal(csvLines.length, 4);

const csvHeader = parseCsvLine(csvLines[0]);
assert.deepEqual(csvHeader, [
  "Datum",
  "Belegnr",
  "Typ",
  "Kategorie",
  "Umlagefaehig",
  "Status",
  "Belegpflicht",
  "Beleg_fehlt",
  "Betrag_EUR",
  "Belegdatei",
  "Notiz",
]);

assert.deepEqual(parseCsvLine(csvLines[1]), [
  "01.12.2026",
  "RE-2026-01",
  "Einnahme",
  "Kaltmiete",
  "Nein",
  "Bezahlt",
  "Nein",
  "Nein",
  "1250,00",
  "",
  "WG Zimmer A",
]);

const csvRow2 = parseCsvLine(csvLines[2]);
assert.equal(csvRow2[6], "Ja");
assert.equal(csvRow2[7], "Ja");
assert.equal(csvRow2[8], "4500,50");
assert.ok(
  csvRow2[10].startsWith("'=SUM(A1:A2)"),
  `Formula Injection muss escaped werden, got: ${csvRow2[10]}`
);

assert.deepEqual(parseCsvLine(csvLines[3]), [
  "10.12.2026",
  "RE-2026-03",
  "Ausgabe",
  "WEG-Verwaltung",
  "Ja",
  "Bezahlt",
  "Ja",
  "Nein",
  "320,00",
  "abrechnung.pdf",
  "Hausgeld",
]);

// 2. DATEV-CSV: Soll/Haben, Konten-Mapping, Belegdatum, Belegstatus
const datev = buildImmoDatevCsv(sampleRows);
assert.ok(datev.startsWith("\uFEFF"), "DATEV-CSV muss mit UTF-8 BOM beginnen");
const datevLines = datev.slice(1).split("\r\n");
assert.equal(datevLines.length, 4);

const datevRow1 = parseCsvLine(datevLines[1]);
assert.equal(datevRow1[0], "1250,00");
assert.equal(datevRow1[1], "H");
assert.equal(datevRow1[2], "EUR");
assert.equal(datevRow1[3], "4120");
assert.equal(datevRow1[4], "1200");
assert.equal(datevRow1[5], "0112");
assert.equal(datevRow1[6], "RE-2026-01");
assert.equal(datevRow1[7], "Kaltmiete | WG Zimmer A");
assert.equal(datevRow1[8], "0");
assert.equal(datevRow1[9], "NICHT_ERFORDERLICH");
assert.equal(datevRow1[10], "");

const datevRow2 = parseCsvLine(datevLines[2]);
console.log("DATEV row 2 parsed:", datevRow2);
assert.equal(datevRow2[0], "4500,50");
assert.equal(datevRow2[1], "S");
assert.equal(datevRow2[2], "EUR");
assert.equal(datevRow2[3], "4855");
assert.equal(datevRow2[4], "1200");
assert.equal(datevRow2[5], "0512");
assert.equal(datevRow2[6], "RE-2026-02");
assert.ok(
  datevRow2[7].includes("Renovierung") &&
    datevRow2[7].includes("OFFEN") &&
    datevRow2[7].includes("=SUM(A1:A2)"),
  `Buchungstext unerwartet: ${datevRow2[7]}`
);
assert.equal(datevRow2[8], "1");
assert.equal(datevRow2[9], "FEHLT");
assert.equal(datevRow2[10], "");

const datevRow3 = parseCsvLine(datevLines[3]);
assert.equal(datevRow3[0], "320,00");
assert.equal(datevRow3[1], "S");
assert.equal(datevRow3[2], "EUR");
assert.equal(datevRow3[3], "6300");
assert.equal(datevRow3[4], "1200");
assert.equal(datevRow3[5], "1012");
assert.equal(datevRow3[6], "RE-2026-03");
assert.equal(datevRow3[7], "WEG-Verwaltung | Hausgeld");
assert.equal(datevRow3[8], "1");
assert.equal(datevRow3[9], "VORHANDEN");
assert.equal(datevRow3[10], "abrechnung.pdf");

console.log("immoExport tests passed (3 rows, CSV + DATEV).");