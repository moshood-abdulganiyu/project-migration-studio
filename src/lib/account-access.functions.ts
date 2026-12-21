import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AccountAccess } from "./dashboard-access";

// The server validates the bearer token; roles never come from browser metadata.
export const getAccountAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AccountAccess> => {
    const [roles, profile] = await Promise.all([
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId).maybeSingle(),
      context.supabase.from("profiles").select("email, suspended").eq("id", context.userId).maybeSingle(),
    ]);
    if (roles.error || profile.error) throw new Error("Your account access could not be checked. Please try again.");
    return {
      userId: context.userId,
      email: profile.data?.email ?? "",
      role: roles.data?.role ?? null,
      suspended: profile.data?.suspended ?? true,
    };
  });
