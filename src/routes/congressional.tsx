import { createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { CongressionalPage, disclosuresDemoQuery } from "@/features/research-workspaces";
import { TraderLoading, TraderError } from "@/features/trader-pages";
import { workspaceHead } from "@/features/analysis-workspaces";
export const Route = createFileRoute("/congressional")({
  validateSearch: z.object({ member:z.string().default("").catch(""), ticker:z.string().default("").catch(""), side:z.string().default("all").catch("all"), from:z.string().default("").catch(""), to:z.string().default("").catch("") }),
  loader: ({ context }) => context.queryClient.ensureQueryData(disclosuresDemoQuery),
  head: () => workspaceHead("Congressional trades", "Filter fictional congressional disclosures and official reference links."),
  pendingComponent: TraderLoading,
  errorComponent: LoadError,
  notFoundComponent: () => <p>Congressional trades page not found.</p>,
  component: Page,
});
function LoadError({ reset }: { reset: () => void }) { const router = useRouter(); return <TraderError retry={() => { void router.invalidate(); reset(); }}/>; }
function Page() { const search = Route.useSearch(); const navigate = Route.useNavigate(); return <CongressionalPage filters={search} onChange={filters => { void navigate({ search: filters, replace: true }); }}/>; }
