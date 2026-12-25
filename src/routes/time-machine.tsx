import { createFileRoute } from "@tanstack/react-router";
import { workspaceHead } from "@/features/analysis-workspaces";

import { TimeMachinePage } from "@/features/paper-workspaces";

export const Route = createFileRoute("/time-machine")({
  head: () => workspaceHead("Time Machine", "Explore historical setup replays and simulation assumptions."),
  component: TimeMachinePage,
});
