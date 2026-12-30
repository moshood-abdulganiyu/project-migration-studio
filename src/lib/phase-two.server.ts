import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { AccountRole } from './dashboard-access';
import { unzipSync, strFromU8 } from 'fflate';
export async function requireActiveRole(db:SupabaseClient<Database>,uid:string,role:AccountRole) {
 const [r,p]=await Promise.all([db.from('user_roles').select('role').eq('user_id',uid).single(),db.from('profiles').select('suspended').eq('id',uid).single()]);
 if(r.error || p.error || r.data?.role!==role || p.data?.suspended!==false) throw new Error('This action is not available for your account.');
}
export function readDocx(bytes:Uint8Array) {
 const zip=unzipSync(bytes,{filter:entry => {
  if(entry.name!=='word/document.xml' && entry.name!=='[Content_Types].xml') return false;
  if(entry.originalSize>2*1024*1024) throw new Error('This DOCX is too complex. Use manual entry.');
  return true;
 }});
 const doc=zip['word/document.xml'];
 if(!doc || !zip['[Content_Types].xml']) throw new Error('The file is not a valid DOCX document.');
 return strFromU8(doc).replace(/<\/w:p>/g,'\n').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').slice(0,60000);
}


/**
 * Consume one CV extraction attempt from a database-backed rolling-hour quota.
 * The RPC must be installed by Lovable before extraction is enabled. We fail
 * closed when it is missing or returns an unexpected payload.
 */
export async function consumeCvExtractionQuota(
  db: SupabaseClient<Database>,
  userId: string,
): Promise<void> {
  // Call as a method: supabase-js rpc() needs its client as `this`.
  const client = db as unknown as {
    rpc(
      name: string,
      args: Record<string, unknown>,
    ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  const result = await client.rpc("consume_cv_extraction_quota", { p_user_id: userId });
  if (result.error) {
    console.error("CV extraction quota check failed.", result.error.message);
    throw new Error("CV extraction is temporarily unavailable. Please try again later.");
  }

  const payload = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!payload || typeof payload !== "object" || !("allowed" in payload)) {
    throw new Error("CV extraction is temporarily unavailable. Please try again later.");
  }

  const quota = payload as { allowed: boolean; retry_after_seconds?: number };
  if (quota.allowed !== true) {
    const minutes = Math.max(1, Math.ceil((quota.retry_after_seconds ?? 3600) / 60));
    throw new Error(`You have reached the CV extraction limit. Try again in about ${minutes} minute(s).`);
  }
}
