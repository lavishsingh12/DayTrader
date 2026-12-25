import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceHead } from "@/features/analysis-workspaces";
import { TraderEntryPage } from "@/features/trader-entry-exit";
import { entryDefaults } from "@/types/trader-analysis";

export const Route = createFileRoute("/entry")({
  validateSearch: z.object({ symbol: z.string().default(entryDefaults.symbol).catch(entryDefaults.symbol), setup: z.string().default(entryDefaults.setup).catch(entryDefaults.setup), trigger: z.string().default(entryDefaults.trigger).catch(entryDefaults.trigger), interval: z.string().default(entryDefaults.interval).catch(entryDefaults.interval) }),
  head: () => workspaceHead("Entry analysis", "Review potential entries, confirmation signals, and invalidation conditions."),
  component: WorkspacePage,
});

function WorkspacePage() {
  const inputs = Route.useSearch();
  const navigate = Route.useNavigate();
  return <TraderEntryPage key={JSON.stringify(inputs)} inputs={inputs} onChange={(search) => { void navigate({ search, replace: true }); }} />;
}
