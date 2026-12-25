import { createFileRoute } from "@tanstack/react-router";
import { workspaceHead } from "@/features/analysis-workspaces";

import { RiskManagementPage } from "@/features/paper-workspaces";

export const Route = createFileRoute("/risk")({
  head: () => workspaceHead("Risk management", "Review proposed position risk and the conditions that need attention."),
  component: RiskManagementPage,
});
