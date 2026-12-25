import { createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { HistoryPage, historyDemoQuery } from "@/features/workspace-pages";
import { TraderError, TraderLoading } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";

export const Route = createFileRoute("/history")({
  validateSearch: z.object({
    type: z.string().default("all").catch("all"),
    query: z.string().default("").catch(""),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(historyDemoQuery),
  head: () =>
    workspaceHead(
      "Analysis history",
      "Review previous entry, exit, risk, position sizing, and replay demo results.",
    ),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Analysis history page not found.</p>,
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
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <HistoryPage
      filters={search}
      onChange={(next) => {
        void navigate({ search: next, replace: true });
      }}
    />
  );
}
