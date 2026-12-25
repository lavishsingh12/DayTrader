import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OrderTicketPage } from "@/features/analysis-workspaces";
import { scannerService } from "@/services/scanner.service";
import { marketService } from "@/services/market.service";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));

describe("Frontend preview safety", () => {
  it("keeps order execution disabled after inputs are entered", () => {
    render(<OrderTicketPage />);
    fireEvent.change(screen.getByLabelText("Symbol"), { target: { value: "NVDA" } });
    fireEvent.change(screen.getByLabelText("Shares"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Limit price"), { target: { value: "100" } });
    expect(screen.getByRole("button", { name: "Execution disabled" })).toBeDisabled();
    expect(screen.getByText("No order submitted")).toBeInTheDocument();
  });

  it("falls back to labeled market and scanner demos when the backend is unreachable", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const overview = await marketService.getOverview();
      const scan = await scannerService.runScan({ query: "NVDA", setup: "all", minPrice: null, maxPrice: null, minVolume: null, minChange: null, maxChange: null, minRsi: null, maxRsi: null });
      expect(overview.source).toBe("demo");
      expect(scan.source).toBe("demo");
      expect(scan.data.map((row) => row.symbol)).toEqual(["NVDA"]);
      expect(fetchSpy).toHaveBeenCalled(); // backend attempted, demo fallback labelled
    } finally {
      fetchSpy.mockRestore();
    }
  });
});