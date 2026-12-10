import { describe, expect, it } from "vitest";
import { buildCarts, canonicalVendor, computeFinance, partTotal } from "../src/lib/finance";
import type { BudgetSettings, Part, Payment } from "../src/lib/types";
import { emptyPart } from "../src/lib/types";

const part = (id: string, o: Partial<Part>): Part => ({ ...emptyPart(), id, name: id, ...o });
const pay = (part_id: string | null, amount: number): Payment => ({
  id: Math.random().toString(),
  part_id,
  amount,
  payment_date: "2026-01-10",
  payment_reference: "",
  notes: "",
});
const budget: BudgetSettings = { base_budget: 5000, student_dues: 1000, additional_funding: 500, other_funding: 0, funding_notes: "" };

const sample = () => [
  part("a", { quantity: 2, unit_price: 50, purchasing_status: "Need", price_status: "Verified" }), // 100
  part("b", { quantity: 1, unit_price: 100, purchasing_status: "Approved" }), // 100
  part("c", { quantity: 4, unit_price: 25, purchasing_status: "Ordered", vendor: "West Coast Products" }), // 100
  part("d", { quantity: 1, unit_price: 200, purchasing_status: "Arrived" }), // 200
  part("e", { quantity: 1, unit_price: 300, purchasing_status: "Covered by KOP" }), // 300
];

describe("finance", () => {
  it("part total is qty × unit price without float drift", () => {
    expect(partTotal({ quantity: 3, unit_price: 0.1 })).toBe(0.3);
    expect(partTotal({ quantity: 7, unit_price: 19.99 })).toBe(139.93);
  });

  it("computes BOM, order, committed, spent and remaining", () => {
    const f = computeFinance(sample(), [pay("d", 200)], budget);
    expect(f.bomTotal).toBe(800);
    expect(f.orderTotal).toBe(300); // Need + Approved + Ordered, KOP excluded
    expect(f.committed).toBe(200); // Approved + Ordered, unpaid
    expect(f.spent).toBe(200);
    expect(f.kopTotal).toBe(300);
    expect(f.withDues.available).toBe(6500);
    expect(f.withDues.remaining).toBe(6500 - 200 - 200);
    expect(f.withDues.projectedRemaining).toBe(6100 - 100);
    expect(f.verifiedTotal).toBe(100);
  });

  it("editing a price updates the BOM total (scenario 3)", () => {
    const parts = sample();
    parts[0] = { ...parts[0], unit_price: 75 };
    expect(computeFinance(parts, [], budget).bomTotal).toBe(850);
  });

  it("changing quantity updates the budget (scenario 4)", () => {
    const parts = sample();
    parts[1] = { ...parts[1], quantity: 3 }; // Approved: 300 committed
    const f = computeFinance(parts, [], budget);
    expect(f.committed).toBe(400);
    expect(f.withDues.remaining).toBe(6500 - 400);
  });

  it("moving a part to KOP removes it from purchasing totals (scenario 5)", () => {
    const parts = sample();
    parts[1] = { ...parts[1], purchasing_status: "Covered by KOP" };
    const f = computeFinance(parts, [], budget);
    expect(f.orderTotal).toBe(200);
    expect(f.committed).toBe(100);
    expect(f.bomTotal).toBe(800);
  });

  it("recording a payment updates money spent and is never double counted (scenario 8)", () => {
    const f = computeFinance(sample(), [pay("c", 100)], budget);
    expect(f.spent).toBe(100);
    expect(f.committed).toBe(100); // only b remains committed
    expect(f.withDues.remaining).toBe(6500 - 100 - 100);
  });

  it("partial payments reduce outstanding commitments (scenario 9)", () => {
    const f = computeFinance(sample(), [pay("b", 40)], budget);
    expect(f.spent).toBe(40);
    expect(f.committed).toBe(60 + 100);
    expect(f.withDues.remaining).toBe(6500 - 40 - 160);
  });

  it("overpayment does not create negative commitment", () => {
    expect(computeFinance(sample(), [pay("b", 120)], budget).committed).toBe(100);
  });

  it("general (unlinked) payments count as spent", () => {
    const f = computeFinance(sample(), [pay(null, 350)], budget);
    expect(f.spent).toBe(350);
    expect(f.generalSpent).toBe(350);
  });

  it("toggling student dues changes available and remaining (scenario 10)", () => {
    const f = computeFinance(sample(), [], budget);
    expect(f.withDues.remaining - f.withoutDues.remaining).toBe(1000);
    expect(f.withoutDues.available).toBe(5500);
  });

  it("flags arrived parts without payment", () => {
    const f = computeFinance(sample(), [], budget);
    expect(f.arrivedUnpaid).toBe(200);
    expect(f.arrivedUnpaidCount).toBe(1);
  });
});

describe("vendor carts", () => {
  it("normalizes vendor names", () => {
    expect(canonicalVendor("West Coast Products")).toBe("WCP");
    expect(canonicalVendor(" rev ")).toBe("REV Robotics");
    expect(canonicalVendor("McMaster-Carr")).toBe("McMaster-Carr");
  });

  it("groups purchasable parts, excludes KOP/Arrived, ordered parts move to history (scenario 7)", () => {
    const parts = sample().map((p) => ({ ...p, vendor: p.vendor || "AndyMark" }));
    let carts = buildCarts(parts);
    const am = carts.find((c) => c.vendor === "AndyMark")!;
    expect(am.items.map((p) => p.id)).toEqual(["a", "b"]);
    expect(am.subtotal).toBe(200);
    expect(carts.find((c) => c.vendor === "WCP")!.ordered.map((p) => p.id)).toEqual(["c"]);
    expect(carts.flatMap((c) => [...c.items, ...c.ordered]).some((p) => p.id === "d" || p.id === "e")).toBe(false);

    parts[0] = { ...parts[0], purchasing_status: "Ordered" };
    carts = buildCarts(parts);
    const am2 = carts.find((c) => c.vendor === "AndyMark")!;
    expect(am2.items.map((p) => p.id)).toEqual(["b"]);
    expect(am2.ordered.map((p) => p.id)).toEqual(["a"]);
  });
});
