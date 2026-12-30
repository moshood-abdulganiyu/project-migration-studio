import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { AccountRole } from "./dashboard-access";
import { unzipSync, strFromU8 } from "fflate";

export async function requireActiveRole(
  db: SupabaseClient<Database>,
  uid: string,
  role: AccountRole,
) {
  const [r, p] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", uid).single(),
    db.from("profiles").select("suspended").eq("id", uid).single(),
  ]);
  if (r.error || p.error || r.data?.role !== role || p.data?.suspended !== false) {
    throw new Error("This action is not available for your account.");
  }
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function extractXmlText(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\b[^>]*\/?>/g, "\t")
      .replace(/<w:br\b[^>]*\/?>/g, "\n")
      .replace(/<\/w:tc>/g, " | ")
      .replace(/<\/w:tr>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function readDocx(bytes: Uint8Array) {
  const zip = unzipSync(bytes, {
    filter: (entry) => {
      const keep =
        entry.name === "word/document.xml" ||
        entry.name === "[Content_Types].xml" ||
        /^word\/header\d*\.xml$/.test(entry.name);
      if (!keep) return false;
      if (entry.originalSize > 2 * 1024 * 1024) {
        throw new Error("This DOCX is too complex. Use manual entry.");
      }
      return true;
    },
  });
  const doc = zip["word/document.xml"];
  if (!doc || !zip["[Content_Types].xml"]) {
    throw new Error("The file is not a valid DOCX document.");
  }

  const headerParts = Object.keys(zip)
    .filter((name) => /^word\/header\d*\.xml$/.test(name))
    .sort()
    .flatMap((name) => {
      const part = zip[name];
      if (!part) return [];
      const text = extractXmlText(strFromU8(part));
      return text ? [text] : [];
    });

  const bodyText = extractXmlText(strFromU8(doc));
  return [...headerParts, bodyText].join("\n\n").slice(0, 60000);
}
