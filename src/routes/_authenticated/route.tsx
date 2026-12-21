import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { getAccountAccess } from "@/lib/account-access.functions";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    const account = await getAccountAccess();
    return { account };
  },
  pendingComponent: () => <main className="loading-screen" role="status">Checking your account…</main>,
  component: () => <Outlet />,
});
