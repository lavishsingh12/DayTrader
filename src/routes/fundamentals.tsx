import { createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { FundamentalsPage, fundamentalsDemoQuery } from "@/features/research-workspaces";
import { TraderLoading, TraderError } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";
export const Route = createFileRoute("/fundamentals")({
  validateSearch: z.object({ symbol: z.string().default("NVDA").catch("NVDA"), quarters: z.string().default("4").catch("4") }),
  loader: ({ context }) => context.queryClient.ensureQueryData(fundamentalsDemoQuery),
  head: () => workspaceHead("Fundamentals", "Review fictional quarterly revenue, EPS, margins, and filing references."),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Fundamentals page not found.</p>,
  component: Page,
});
function LoadError({ reset }: { reset: () => void }) { const router = useRouter(); return <TraderError retry={() => { void router.invalidate(); reset(); }}/>; }
function Page() { const search = Route.useSearch(); const navigate = Route.useNavigate(); return <FundamentalsPage symbol={search.symbol} quarters={search.quarters} onChange={(symbol,quarters) => { void navigate({ search: { symbol,quarters }, replace: true }); }}/>; }
