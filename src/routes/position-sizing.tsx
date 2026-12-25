import { createFileRoute } from "@tanstack/react-router";
import { workspaceHead } from "@/features/analysis-workspaces";

import { PositionSizingPage } from "@/features/paper-workspaces";

export const Route = createFileRoute("/position-sizing")({
  head: () => workspaceHead("Position sizing", "Review a hypothetical position size against account risk and stop-loss exposure."),
  component: PositionSizingPage,
});
