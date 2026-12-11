import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "../src/lib/csv";
import { sumTotals } from "../src/lib/finance";
import { bomExportRows, buildImport, guessHeaderRow, guessMapping, parseDate, parseMoney, parseStatus } from "../src/lib/importer";
import type { Part } from "../src/lib/types";

const SHEET = `CrabBots 2026 BOM,,,,,,,
Item,Subsystem,Supplier,Qty,Price Each,Total,Status,Notes
"Swerve module, MK4i",Drivetrain,West Coast Products,4,"$1,250.00","$5,000.00",Ordered,"comes with ""L2"" gearing"
NEO motor,Drivetrain,REV,8,$45.00,$360.00,KOP,
,,,,,,,
Bearing,Intake,AndyMark,,$2.50,$25.00,Need to order,
Bearing,Shooter,AndyMark,2,,$5.00,,
Mystery,Shooter,McMaster,1,abc,,Lost,
`;

describe("csv parser", () => {
  it("handles quotes, embedded commas and escaped quotes", () => {
    const rows = parseCsv('a,"b,c","d ""e"""\r\n1,2,3');
    expect(rows).toEqual([["a", "b,c", 'd "e"'], ["1", "2", "3"]]);
  });
  it("round-trips through toCsv", () => {
    const data = [["x", "y, z", 'q"q', "line\nbreak"], ["1", "", "3", "4"]];
    expect(parseCsv(toCsv(data))).toEqual(data);
  });
});

describe("field parsing", () => {
  it("parses currency", () => {
    expect(parseMoney("$1,234.50").value).toBe(1234.5);
    expect(parseMoney("").value).toBeNull();
    expect(parseMoney("abc").error).toBeTruthy();
    expect(parseMoney("($5.00)").error).toBeTruthy();
  });
  it("parses dates", () => {
    expect(parseDate("1/9/2026")).toBe("2026-01-09");
    expect(parseDate("2026-02-03")).toBe("2026-02-03");
    expect(parseDate("")).toBeNull();
    expect(parseDate("next week")).toBeUndefined();
  });
  it("parses statuses", () => {
    expect(parseStatus("KOP")).toBe("Covered by KOP");
    expect(parseStatus("Need to order")).toBe("Need");
    expect(parseStatus("Ordered")).toBe("Ordered");
    expect(parseStatus("Received")).toBe("Arrived");
    expect(parseStatus("Not ordered")).toBe("Need");
    expect(parseStatus("Approved")).toBe("Approved");
    expect(parseStatus("Lost")).toBeUndefined();
  });
});

describe("import (scenarios 1 & 2)", () => {
  const rows = parseCsv(SHEET);
  const header = guessHeaderRow(rows);
  const mapping = guessMapping(rows[header]);

  it("finds the header row below a title row and maps differing column names", () => {
    expect(header).toBe(1);
    expect(mapping.name).toBe(0);
    expect(mapping.vendor).toBe(2);
    expect(mapping.quantity).toBe(3);
    expect(mapping.unit_price).toBe(4);
    expect(mapping.total_price).toBe(5);
    expect(mapping.purchasing_status).toBe(6);
  });

  const existing = [{ id: "x1", section: "Robot", name: "NEO Motor", vendor: "REV Robotics", subsystem: "drivetrain" } as Part];
  const { rows: out, blank } = buildImport(rows, header, mapping, existing);

  it("produces one entry per non-blank row and reports blanks", () => {
    expect(out.length).toBe(5);
    expect(blank).toBe(1);
  });

  it("normalizes values and keeps commas/quotes in text", () => {
    expect(out[0].part).toMatchObject({ name: "Swerve module, MK4i", vendor: "WCP", quantity: 4, unit_price: 1250, purchasing_status: "Ordered" });
    expect(out[0].part.notes).toBe('comes with "L2" gearing');
    expect(out[1].part.purchasing_status).toBe("Covered by KOP");
  });

  it("derives missing quantity / price from the sheet total", () => {
    expect(out[2].part.quantity).toBe(10);
    expect(out[3].part.unit_price).toBe(2.5);
  });

  it("imported totals match the sheet's Total column", () => {
    const valid = out.filter((r) => !r.errors.length);
    const sheetSum = valid.reduce((s, r) => s + (r.sheetTotal ?? 0), 0);
    expect(sumTotals(valid.map((r, i) => ({ ...r.part, id: String(i) })))).toBe(sheetSum);
  });

  it("flags invalid rows, duplicates and existing parts without dropping them", () => {
    expect(out[4].errors.length).toBeGreaterThan(0);
    expect(out[4].part.notes).toContain("Original status: Lost");
    expect(out[2].duplicateInFile && out[3].duplicateInFile).toBe(true);
    expect(out[1].existingId).toBe("x1");
  });
});

describe("sections", () => {
  it("rows without a Section value go into the tab being imported into; a Section column wins", () => {
    const rows = parseCsv("Item,Section,Qty,Price\nBanner,,1,$40\nBolt,Robot,2,$1\n");
    const { rows: out } = buildImport(rows, 0, guessMapping(rows[0]), [], "Outreach");
    expect(out.map((r) => r.part.section)).toEqual(["Outreach", "Robot"]);
  });
  it("a part with the same name in another section is not a duplicate", () => {
    const rows = parseCsv("Item,Qty,Price\nBolt,2,$1\n");
    const existing = [{ id: "a", section: "Robot", name: "Bolt", vendor: "", subsystem: "" } as Part];
    expect(buildImport(rows, 0, guessMapping(rows[0]), existing, "Competition").rows[0].existingId).toBeUndefined();
    expect(buildImport(rows, 0, guessMapping(rows[0]), existing, "Robot").rows[0].existingId).toBe("a");
  });
});

describe("export (scenario 11)", () => {
  it("exported BOM re-imports to identical parts", () => {
    const parts = [
      { id: "1", section: "Outreach", name: 'Gear, 12T "steel"', description: "d", subsystem: "Arm", vendor: "WCP", product_url: "https://x.y/?a=1,2", quantity: 3, unit_price: 4.25, price_status: "Verified", purchasing_status: "Arrived", requested_by: "Ann", approved_by: "Bo", date_ordered: "2026-01-02", date_arrived: "2026-01-09", notes: "multi\nline" },
    ] as Part[];
    const rows = parseCsv(toCsv(bomExportRows(parts)));
    const { rows: back } = buildImport(rows, 0, guessMapping(rows[0]), []);
    const { id: _id, ...expected } = parts[0];
    void _id;
    expect(back[0].part).toEqual(expected);
    expect(back[0].warnings).toEqual([]);
  });
});
