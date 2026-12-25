import { createFileRoute, useRouter } from "@tanstack/react-router";
import { PortfolioPage, portfolioDemoQuery } from "@/features/workspace-pages";
import { TraderError, TraderLoading } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";

export const Route = createFileRoute("/portfolio")({
  loader: ({ context }) => context.queryClient.ensureQueryData(portfolioDemoQuery),
  head: () =>
    workspaceHead(
      "Portfolio",
      "Review paper positions, unrealized P&L, cash balance, and allocation without trading.",
    ),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Portfolio page not found.</p>,
  component: Page,
});

function LoadError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <TraderError
      retry={() => {
        void router.invalidate();
        reset();
      }}
    />
  );
}

function Page() {
  return <PortfolioPage />;
}
