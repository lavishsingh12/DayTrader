import { describe, expect, it } from "vitest";
import {
  currencySymbol,
  formatMoney,
  getMarket,
  isValidSymbol,
  setMarket,
} from "@/services/market";

describe("market selection", () => {
  it("defaults to US and persists India", () => {
    setMarket("us");
    expect(getMarket()).toBe("us");
    expect(currencySymbol()).toBe("$");
    setMarket("in");
    expect(getMarket()).toBe("in");
    expect(currencySymbol()).toBe("₹");
    expect(formatMoney(1228.8)).toContain("₹");
    setMarket("us");
  });

  it("validates NSE symbols with & and -", () => {
    setMarket("in");
    expect(isValidSymbol("RELIANCE")).toBe(true);
    expect(isValidSymbol("M&M")).toBe(true);
    expect(isValidSymbol("BAJAJ-AUTO")).toBe(true);
    expect(isValidSymbol("!!")).toBe(false);
    setMarket("us");
    expect(isValidSymbol("NVDA")).toBe(true);
    expect(isValidSymbol("RELIANCE")).toBe(false);
  });
});
