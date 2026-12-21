import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";

import { Brand } from "@/components/Brand";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/workspace")({
  head: () => ({
    meta: [
      { title: "Your SmartRecruit workspace" },
      { name: "description", content: "View your SmartRecruit account and role-aware recruitment workspace." },
      { property: "og:title", content: "Your SmartRecruit workspace" },
      { property: "og:description", content: "Your SmartRecruit account, ready for clearer recruitment decisions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: WorkspacePage,
});

function WorkspacePage() {
  const { session, role, loading } = useAuth();

  if (loading) return <Loading />;
  if (!session) return <Navigate to="/auth" replace />;

  if (!role) {
    return <main className="workspace-message"><Brand /><h1>Your account role could not be loaded.</h1><p>Ask an administrator to verify your account, then try again.</p><SignOutButton /></main>;
  }

  return (
    <main className="workspace-message">
      <Brand />
      <p className="eyebrow">Account ready</p>
      <h1>Welcome to SmartRecruit.</h1>
      <p>Signed in as <strong>{session.user.email ?? ""}</strong> · {role === "job_seeker" ? "Job seeker" : role === "employer" ? "Employer" : "Administrator"}</p>
      <p className="workspace-next">The recruitment workspace will be available here as the next implementation phase.</p>
      <SignOutButton />
    </main>
  );
}

function SignOutButton() {
  const navigate = useNavigate();
  return <button className="button button-secondary" onClick={() => {
    void supabase.auth.signOut().then(({ error }) => {
      if (error) console.error("Could not sign out.", error);
      else navigate({ to: "/" });
    });
  }}>Sign out</button>;
}

function Loading() {
  return <main className="loading-screen" role="status"><div className="loading-dot" />Loading your account…</main>;
}
