import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { TraderScannerPage, TraderLoading, TraderError, scannerDemoQuery } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";
import { scannerDefaults } from "@/types/trader";
import { getMarket } from "@/services/market";
export const Route = createFileRoute("/scanner")({
  validateSearch: z.object({ q: z.string().default("").catch(""), universe: z.string().default("US stocks").catch("US stocks"), setup: z.string().default("all").catch("all"), minPrice: z.string().default("").catch(""), minVolume: z.string().default("").catch(""), relativeVolume: z.string().default("").catch(""), scanTime: z.string().default("16:00").catch("16:00") }),
  loader: ({ context }) => context.queryClient.ensureQueryData(scannerDemoQuery),
  head: () => workspaceHead("Market scanner", "Screen labeled demo setups by universe, price, volume, relative volume, and scan time."),
  pendingComponent: TraderLoading,
  errorComponent: ScannerError,
  notFoundComponent: () => <p>Scanner page not found.</p>,
  component: ScannerRoute,
});
function ScannerError({ reset }: { reset: () => void }) { const router = useRouter(); return <TraderError retry={() => { void router.invalidate(); reset(); }} />; }
function ScannerRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(scannerDemoQuery);
  const india = getMarket() === "in"; const filters = { ...scannerDefaults, ...search, universe: india && search.universe === "US stocks" ? "Nifty 50" : search.universe, scanTime: india && search.scanTime === "16:00" ? "15:30" : search.scanTime }; return <TraderScannerPage initialRows={data.data} filters={filters} onChange={(filters) => { void navigate({ search: filters, replace: true }); }} />;
}
