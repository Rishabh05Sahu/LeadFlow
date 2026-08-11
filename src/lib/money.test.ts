import { describe, expect, it } from "vitest";

import { formatBudgetRange, formatMoney, formatRupees } from "@/lib/format";

describe("formatMoney — Indian rupees", () => {
  it("keeps the lakh and crore shorthand the market speaks", () => {
    // No Intl option produces this. It is not a locale preference; it is how a
    // buyer, a broker and a listing all say the number.
    expect(formatMoney(6_500_000, "INR")).toBe("₹65 L");
    expect(formatMoney(11_500_000, "INR")).toBe("₹1.15 Cr");
  });

  it("defaults to rupees when no currency is given", () => {
    expect(formatMoney(6_500_000)).toBe(formatRupees(6_500_000));
  });

  it("treats a blank currency as rupees rather than breaking", () => {
    expect(formatMoney(6_500_000, "")).toBe("₹65 L");
  });

  it("accepts a lowercase code", () => {
    expect(formatMoney(6_500_000, "inr")).toBe("₹65 L");
  });
});

describe("formatMoney — other markets", () => {
  it("never says rupees for a yen price", () => {
    // The bug this exists for: a Japanese consultancy hearing "₹65 L" read
    // aloud to their buyer.
    const yen = formatMoney(65_000_000, "JPY");

    expect(yen).not.toContain("₹");
    expect(yen).not.toContain("L");
    expect(yen).not.toContain("Cr");
    expect(yen).toMatch(/[¥￥]|JPY/);
  });

  it("formats dollars and euros as money, not as lakhs", () => {
    expect(formatMoney(250_000, "USD")).not.toContain("₹");
    expect(formatMoney(250_000, "EUR")).not.toContain("Cr");
  });

  it("shows whole units — nobody quotes property to the cent", () => {
    expect(formatMoney(250_000.4, "USD")).not.toContain(".4");
  });

  it("survives a currency code it does not recognise", () => {
    // A price must never vanish from a listing, or from what the assistant
    // says, because of an unusual code.
    const odd = formatMoney(1_000, "ZZZ");

    expect(odd).toContain("ZZZ");
    expect(odd).toContain("1,000");
  });

  it("returns a dash for a non-finite amount", () => {
    expect(formatMoney(Number.NaN, "USD")).toBe("—");
    expect(formatMoney(Number.POSITIVE_INFINITY, "INR")).toBe("—");
  });
});

describe("formatBudgetRange across currencies", () => {
  it("renders an Indian range in lakhs", () => {
    expect(formatBudgetRange(5_000_000, 8_000_000, "INR")).toBe("₹50 L – ₹80 L");
  });

  it("renders a foreign range in its own currency", () => {
    const range = formatBudgetRange(200_000, 400_000, "USD");

    expect(range).not.toContain("₹");
    expect(range).toContain("–");
  });

  it("handles an open-ended range in any currency", () => {
    expect(formatBudgetRange(5_000_000, null, "INR")).toContain("+");
    expect(formatBudgetRange(null, 400_000, "USD")).toContain("Up to");
  });

  it("still reads correctly with no bounds at all", () => {
    expect(formatBudgetRange(null, null, "JPY")).toBe("—");
  });
});
