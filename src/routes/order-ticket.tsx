import { createFileRoute } from "@tanstack/react-router";
import { OrderTicketPage } from "@/features/analysis-workspaces";
import { workspaceHead } from "@/features/analysis-workspaces";

export const Route = createFileRoute("/order-ticket")({
  head: () => workspaceHead("Order ticket", "Paper UI preview only. Execution is disabled and no broker is connected."),
  component: OrderTicketPage,
});
