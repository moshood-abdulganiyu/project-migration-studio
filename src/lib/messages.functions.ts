import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type MessageRecord = {
  id: string;
  application_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  is_mine: boolean;
};

type DynamicSupabase = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        order: (col: string, opts: { ascending: boolean }) => {
          limit: (n: number) => Promise<{
            data: Array<{
              id: string;
              application_id: string;
              sender_id: string;
              body: string;
              created_at: string;
            }> | null;
            error: { code?: string; message?: string } | null;
          }>;
        };
      };
    };
    insert: (row: Record<string, unknown>) => {
      select: (cols: string) => {
        single: () => Promise<{
          data: {
            id: string;
            application_id: string;
            sender_id: string;
            body: string;
            created_at: string;
          } | null;
          error: { code?: string; message?: string } | null;
        }>;
      };
    };
  };
};

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("public.messages"))
  );
}

export const getConversationMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ applicationId: z.uuid() }))
  .handler(
    async ({
      context,
      data,
    }): Promise<{ messages: MessageRecord[]; tableMissing: boolean }> => {
      const db = context.supabase as unknown as DynamicSupabase;
      const res = await db
        .from("messages")
        .select("id,application_id,sender_id,body,created_at")
        .eq("application_id", data.applicationId)
        .order("created_at", { ascending: true })
        .limit(200);

      if (res.error) {
        if (isMissingTable(res.error)) {
          return { messages: [], tableMissing: true };
        }
        throw new Error("Could not load conversation messages.");
      }

      return {
        tableMissing: false,
        messages: (res.data ?? []).map((row) => ({
          ...row,
          is_mine: row.sender_id === context.userId,
        })),
      };
    },
  );

export const sendApplicationMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      applicationId: z.uuid(),
      body: z.string().trim().min(1, "Write a message first.").max(4000),
    }),
  )
  .handler(async ({ context, data }): Promise<MessageRecord> => {
    const db = context.supabase as unknown as DynamicSupabase;
    const res = await db
      .from("messages")
      .insert({
        application_id: data.applicationId,
        sender_id: context.userId,
        body: data.body,
      })
      .select("id,application_id,sender_id,body,created_at")
      .single();

    if (res.error || !res.data) {
      if (isMissingTable(res.error)) {
        throw new Error(
          "Messaging database table (public.messages) has not been added to Supabase yet.",
        );
      }
      throw new Error("Could not send message. Please try again.");
    }

    return {
      ...res.data,
      is_mine: true,
    };
  });
