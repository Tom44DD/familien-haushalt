import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const repoRoot = process.cwd();
const exportSourcePath = path.join(repoRoot, "src/lib/immoExport.ts");

function loadImmoExportModule() {
  const source = fs.readFileSync(exportSourcePath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const moduleObj = { exports: {} };
  const context = vm.createContext({
    module: moduleObj,
    exports: moduleObj.exports,
    require,
    console,
  });

  vm.runInContext(transpiled.outputText, context, {
    filename: "src/lib/immoExport.ts",
  });

  return moduleObj.exports;
}

const { buildImmoCsv, buildImmoDatevCsv } = loadImmoExportModule();

const sampleRows = [
  {
    id: "row-1",
    entry_date: "2026-10-01",
    reference: "ABR-2026-10-MIETE",
    category: "Mieteinnahmen WG",
    entry_type: "income",
    allocatable: false,
    status: "paid",
    amount_cents: 135000,
    notes: "Warmmiete WG",
    receipt_name: null,
    receipt_required: false,
    receipt_missing: false,
  },
  {
    id: "row-2",
    entry_date: "2026-10-05",
    reference: "ABR-2026-10-STROM",
    category: "Strom & Heizung",
    entry_type: "expense",
    allocatable: true,
    status: "open",
    amount_cents: 18450,
    notes: "=SUM(A1:A2)",
    receipt_name: "rechnung-strom.pdf",
    receipt_required: true,
    receipt_missing: false,
  },
  {
    id: "row-3",
    entry_date: "2026-10-12",
    reference: "RE-2026-099",
    category: "Renovierung / Capex",
    entry_type: "expense",
    allocatable: false,
    status: "open",
    amount_cents: 420000,
    notes: "@cmd|calc",
    receipt_name: null,
    receipt_required: true,
    receipt_missing: true,
  },
  {
    id: "row-4",
    entry_date: "2026-10-15",
    reference: "RE-2026-100",
    category: "Sonstiges",
    entry_type: "expense",
    allocatable: true,
    status: "paid",
    amount_cents: 5000,
    notes: "+10-20",
    receipt_name: null,
    receipt_required: false,
    receipt_missing: false,
  },
];

// 1. UTF-8 BOM & Profil tax_advisor (alle Zeilen + Formula-Guard)
const taxCsv = buildImmoCsv(sampleRows, { profile: "tax_advisor" });
assert.ok(taxCsv.startsWith("\uFEFF"), "CSV muss mit UTF-8 BOM starten");
const taxLines = taxCsv.slice(1).split("\r\n");
assert.equal(taxLines.length, 5, "tax_advisor muss Header + 4 Zeilen enthalten");
assert.ok(taxLines[2].includes("'=SUM(A1:A2)"), "Formel-Injection mit = muss neutralisiert werden");
assert.ok(taxLines[3].includes("'@cmd|calc"), "Formel-Injection mit @ muss neutralisiert werden");
assert.ok(taxLines[4].includes("'+10-20"), "Formel-Injection mit + muss neutralisiert werden");

// 2. Profil utility_settlement (nur umlagefähige Zeilen)
const utilCsv = buildImmoCsv(sampleRows, { profile: "utility_settlement" });
const utilLines = utilCsv.slice(1).split("\r\n");
assert.equal(utilLines.length, 3, "utility_settlement darf nur umlagefähige Zeilen enthalten");
assert.ok(utilLines[1].includes("ABR-2026-10-STROM"), "Umlagefähige Zeile 1 muss enthalten sein");
assert.ok(utilLines[2].includes("RE-2026-100"), "Umlagefähige Zeile 2 muss enthalten sein");
assert.ok(!utilCsv.includes("RE-2026-099"), "Nicht umlagefähige Zeile muss gefiltert sein");

// 3. DATEV-Export mit beiden Profilen & Belegstatus
const taxDatev = buildImmoDatevCsv(sampleRows, { profile: "tax_advisor" });
assert.ok(taxDatev.startsWith("\uFEFF"), "DATEV muss mit UTF-8 BOM starten");
const taxDatevLines = taxDatev.slice(1).split("\r\n");
assert.equal(taxDatevLines.length, 5);
assert.ok(taxDatevLines[2].includes("VORHANDEN"));
assert.ok(taxDatevLines[3].includes("FEHLT"));

const utilDatev = buildImmoDatevCsv(sampleRows, { profile: "utility_settlement" });
const utilDatevLines = utilDatev.slice(1).split("\r\n");
assert.equal(utilDatevLines.length, 3);
assert.ok(utilDatevLines[1].includes("utility_settlement"));

console.log("test-immo-export: OK (CSV, DATEV, Profile, BOM, Formula-Guard)");