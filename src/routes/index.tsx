import { createFileRoute, useRouter } from "@tanstack/react-router";
import { OverviewPage, overviewDemoQuery, watchDemoQuery } from "@/features/research-workspaces";
import { TraderLoading, TraderError } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";
export const Route = createFileRoute("/")({

  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(overviewDemoQuery), context.queryClient.ensureQueryData(watchDemoQuery)]),
  head: () => workspaceHead("Market overview", "Market context, watchlists, setups, news, and risk in a labelled demo workspace."),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Market overview page not found.</p>,
  component: Page,
});
function LoadError({ reset }: { reset: () => void }) { const router = useRouter(); return <TraderError retry={() => { void router.invalidate(); reset(); }}/>; }
function Page() {  return <OverviewPage/>; }
