import { createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { WatchlistPage, watchDemoQuery } from "@/features/research-workspaces";
import { TraderLoading, TraderError } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";
export const Route = createFileRoute("/watchlist")({
  validateSearch: z.object({ q: z.string().default("").catch("") }),
  loader: ({ context }) => context.queryClient.ensureQueryData(watchDemoQuery),
  head: () => workspaceHead("Watchlist", "Organize demo symbols, quotes, setups, and temporary notes."),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Watchlist page not found.</p>,
  component: Page,
});
function LoadError({ reset }: { reset: () => void }) { const router = useRouter(); return <TraderError retry={() => { void router.invalidate(); reset(); }}/>; }
function Page() { const search = Route.useSearch(); const navigate = Route.useNavigate(); return <WatchlistPage query={search.q} onQueryChange={q => { void navigate({ search: { q }, replace: true }); }}/>; }
