import { createFileRoute, useRouter } from "@tanstack/react-router";
import { AlertsPage, alertsDemoQuery } from "@/features/research-workspaces";
import { TraderLoading, TraderError } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";
export const Route = createFileRoute("/alerts")({

  loader: ({ context }) => context.queryClient.ensureQueryData(alertsDemoQuery),
  head: () => workspaceHead("Alerts", "Create illustrative alert rules and manually inspect trigger history."),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Alerts page not found.</p>,
  component: Page,
});
function LoadError({ reset }: { reset: () => void }) { const router = useRouter(); return <TraderError retry={() => { void router.invalidate(); reset(); }}/>; }
function Page() {  return <AlertsPage/>; }
