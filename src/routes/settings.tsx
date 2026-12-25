import { createFileRoute, useRouter } from "@tanstack/react-router";
import { SettingsPage, settingsDemoQuery } from "@/features/workspace-pages";
import { TraderError, TraderLoading } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";

export const Route = createFileRoute("/settings")({
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsDemoQuery),
  head: () =>
    workspaceHead(
      "Settings",
      "Configure local demo defaults, API URL validation, timezone, and analysis-only safeguards.",
    ),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Settings page not found.</p>,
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
  return <SettingsPage />;
}
