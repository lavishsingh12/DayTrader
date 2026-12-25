import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { TraderNewsPage, TraderLoading, TraderError, newsDemoQuery } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";
import { newsDefaults } from "@/types/trader";
import { getMarket } from "@/services/market";
export const Route = createFileRoute("/news")({
  validateSearch: z.object({ tickers: z.string().default("NVDA, AAPL, TSLA, MSFT, AMD, PLTR").catch("NVDA, AAPL, TSLA, MSFT, AMD, PLTR"), hours: z.string().default("24").catch("24"), tags: z.array(z.string()).default([]).catch([]), onlyNew: z.boolean().default(false).catch(false) }),
  loader: ({ context }) => context.queryClient.ensureQueryData(newsDemoQuery),
  head: () => workspaceHead("News & events", "Filter labeled demo stock news by watched tickers, lookback, tags, and new events."),
  pendingComponent: TraderLoading,
  errorComponent: NewsError,
  notFoundComponent: () => <p>News page not found.</p>,
  component: NewsRoute,
});
function NewsError({ reset }: { reset: () => void }) { const router = useRouter(); return <TraderError retry={() => { void router.invalidate(); reset(); }} />; }
function NewsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(newsDemoQuery);
  const india = getMarket() === "in"; const filters = { ...newsDefaults, ...search, tickers: india && search.tickers === "NVDA, AAPL, TSLA, MSFT, AMD, PLTR" ? "RELIANCE, TCS, HDFCBANK, INFY, SBIN, ITC" : search.tickers }; return <TraderNewsPage initialRows={data.data} filters={filters} onChange={(filters) => { void navigate({ search: filters, replace: true }); }} />;
}
