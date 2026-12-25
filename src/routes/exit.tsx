import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceHead } from "@/features/analysis-workspaces";
import { TraderExitPage } from "@/features/trader-entry-exit";
import { exitDefaults } from "@/types/trader-analysis";

export const Route = createFileRoute("/exit")({
  validateSearch: z.object({ entryPrice: z.string().default(exitDefaults.entryPrice).catch(exitDefaults.entryPrice), stopMethod: z.string().default(exitDefaults.stopMethod).catch(exitDefaults.stopMethod), customStop: z.string().default(exitDefaults.customStop).catch(exitDefaults.customStop), targetR: z.string().default(exitDefaults.targetR).catch(exitDefaults.targetR), flatBy: z.string().default(exitDefaults.flatBy).catch(exitDefaults.flatBy) }),
  head: () => workspaceHead("Exit planning", "Review stop levels, profit targets, and exit considerations."),
  component: WorkspacePage,
});

function WorkspacePage() {
  const inputs = Route.useSearch();
  const navigate = Route.useNavigate();
  return <TraderExitPage key={JSON.stringify(inputs)} inputs={inputs} onChange={(search) => { void navigate({ search, replace: true }); }} />;
}
