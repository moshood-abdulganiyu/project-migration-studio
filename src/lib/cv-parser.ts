/**
 * Pure, dependency-free CV text extractor (PDF streams via fflate) and
 * deterministic structured profile parser used as a seamless fallback whenever
 * the AI extraction gateway is unavailable or rejects a document.
 */
import { unzlibSync, inflateSync } from "fflate";
import { normalizeExtractedProfile, type ExtractedProfile } from "./phase-two";

/** Portable Uint8Array -> base64 conversion (works in Node, Workers, and Nitro). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

const WIN_ANSI_MAP: Record<number, string> = {
  0x85: "...",
  0x91: "'",
  0x92: "'",
  0x93: '"',
  0x94: '"',
  0x95: "•",
  0x96: "–",
  0x97: "—",
  0xa0: " ",
};

function decodeWinAnsiByte(byte: number): string {
  return WIN_ANSI_MAP[byte] ?? String.fromCharCode(byte);
}

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += decodeWinAnsiByte(raw.charCodeAt(i));
      continue;
    }
    const next = raw[++i];
    if (next === "n") out += "\n";
    else if (next === "r") out += "\n";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next && /[0-7]/.test(next)) {
      let oct = next;
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1] ?? "")) oct += raw[++i];
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1] ?? "")) oct += raw[++i];
      out += decodeWinAnsiByte(parseInt(oct, 8));
    } else if (next === "\n" || next === "\r") {
      // line continuation
    } else if (next !== undefined) {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length < 2) return "";
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 2) {
    bytes.push(parseInt(padded.slice(i, i + 2), 16));
  }
  // UTF-16BE BOM
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    let str = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      str += String.fromCharCode(((bytes[i] ?? 0) << 8) | (bytes[i + 1] ?? 0));
    }
    return str;
  }
  return bytes.map((b) => (b >= 32 && b <= 126) || b === 10 || b === 13 || b === 9 ? String.fromCharCode(b) : " ").join("");
}

function extractTextFromPdfStream(content: string): string[] {
  const lines: string[] = [];
  const btBlocks = content.match(/BT[\s\S]*?ET/g) ?? [content];

  for (const block of btBlocks) {
    const tokens: string[] = [];
    // Match TJ arrays, Tj strings, ' / " operators
    const opRegex = /\[((?:\\.|[^\]])*?)\]\s*TJ|\(((?:\\.|[^()])*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*(?:Tj|'|")/g;
    let match: RegExpExecArray | null;
    while ((match = opRegex.exec(block)) !== null) {
      if (match[1] !== undefined) {
        const inner = match[1];
        const partRegex = /\(((?:\\.|[^()])*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g;
        let part: RegExpExecArray | null;
        let chunk = "";
        while ((part = partRegex.exec(inner)) !== null) {
          if (part[1] !== undefined) chunk += decodePdfLiteralString(part[1]);
          else if (part[2] !== undefined) chunk += decodePdfHexString(part[2]);
          else if (part[3] !== undefined && Number(part[3]) < -140) chunk += " ";
        }
        if (chunk.trim()) tokens.push(chunk);
      } else if (match[2] !== undefined) {
        const decoded = decodePdfLiteralString(match[2]);
        if (decoded.trim()) tokens.push(decoded);
      } else if (match[3] !== undefined) {
        const decoded = decodePdfHexString(match[3]);
        if (decoded.trim()) tokens.push(decoded);
      }
    }
    if (tokens.length > 0) {
      lines.push(tokens.join(" ").replace(/[ \t]+/g, " ").trim());
    }
  }
  return lines;
}

/**
 * Best-effort zero-dependency text extractor for legacy Word `.doc` (OLE2 binary)
 * files. Extracts readable ASCII and UTF-16LE runs while filtering out binary noise.
 */
export function extractTextFromDocBytes(bytes: Uint8Array): string {
  const asciiChunks: string[] = [];
  let current = "";

  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i] ?? 0;
    const isReadable = (b >= 32 && b <= 126) || b === 0x0a || b === 0x0d || b === 0x09;
    if (isReadable) {
      current += b === 0x0d ? "\n" : String.fromCharCode(b);
    } else {
      if (current.trim().length >= 12) {
        asciiChunks.push(current.trim());
      }
      current = "";
    }
  }
  if (current.trim().length >= 12) asciiChunks.push(current.trim());

  const NOISE = /^(Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|CompObj|Microsoft Word|Normal\.dot|Times New Roman|Calibri|Arial|bjbj)/i;
  const cleanedLines = asciiChunks
    .flatMap((chunk) => chunk.split(/\n+/))
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length >= 4 && !NOISE.test(line) && /[A-Za-z]{2,}/.test(line));

  return cleanedLines.join("\n").slice(0, 60000).trim();
}

/**
 * Pure-JS PDF ASCII85Decode filter (used by ReportLab / Python PDF generators
 * in combination with /FlateDecode).
 */
function decodeAscii85(input: string): Uint8Array {
  const clean = input.replace(/<~|~>|\s+/g, "");
  const out: number[] = [];
  let i = 0;

  while (i < clean.length) {
    if (clean[i] === "z") {
      out.push(0, 0, 0, 0);
      i += 1;
      continue;
    }
    const group = clean.slice(i, i + 5);
    if (group.length < 2) break;
    const pad = 5 - group.length;
    const padded = group + "u".repeat(pad);
    let value = 0;
    for (let j = 0; j < 5; j += 1) {
      value = value * 85 + (padded.charCodeAt(j) - 33);
    }
    const bytes = [
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff,
    ];
    for (let k = 0; k < 4 - pad; k += 1) {
      out.push(bytes[k]!);
    }
    i += group.length;
  }
  return new Uint8Array(out);
}

/**
 * Lightweight PDF text extractor handling uncompressed, FlateDecode, and
 * ASCII85Decode + FlateDecode streams (including ReportLab-generated PDFs).
 * Returns "" for image-only scanned PDFs with no text layer.
 */
export function extractTextFromPdfBytes(bytes: Uint8Array): string {
  const latin1 = new TextDecoder("latin1").decode(bytes);
  const collected: string[] = [];

  const streamRegex = /stream[\t ]*\r?\n/g;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = streamRegex.exec(latin1)) !== null && count < 200) {
    count += 1;
    const start = match.index + match[0].length;
    const end = latin1.indexOf("endstream", start);
    if (end === -1 || end - start > 3 * 1024 * 1024) continue;

    // Trim trailing newline immediately before endstream
    let rawEnd = end;
    if (bytes[rawEnd - 1] === 0x0a) rawEnd -= 1;
    if (bytes[rawEnd - 1] === 0x0d) rawEnd -= 1;
    let slice = bytes.subarray(start, rawEnd);

    const headerStart = Math.max(0, match.index - 320);
    const dict = latin1.slice(headerStart, match.index);
    const isAscii85 = /\/ASCII85Decode\b/.test(dict);
    const isFlate = /\/FlateDecode\b/.test(dict);

    if (isAscii85) {
      try {
        slice = decodeAscii85(new TextDecoder("latin1").decode(slice));
      } catch {
        continue;
      }
    }

    let decodedText = "";
    if (isFlate) {
      try {
        const inflated = unzlibSync(slice);
        decodedText = new TextDecoder("latin1").decode(inflated);
      } catch {
        try {
          const inflated = inflateSync(slice);
          decodedText = new TextDecoder("latin1").decode(inflated);
        } catch {
          continue;
        }
      }
    } else {
      decodedText = new TextDecoder("latin1").decode(slice);
    }

    if (decodedText.includes("BT") || decodedText.includes("Tj") || decodedText.includes("TJ")) {
      collected.push(...extractTextFromPdfStream(decodedText));
    }
  }

  return collected
    .join("\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 60000);
}

type SectionKey =
  | "header"
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "certifications"
  | "projects"
  | "additional";

const SECTION_HEADINGS: Array<{ key: SectionKey; pattern: RegExp }> = [
  { key: "summary", pattern: /^(?:professional\s+summary|career\s+summary|summary|profile|objective|about\s+me|executive\s+summary)$/i },
  { key: "experience", pattern: /^(?:work\s+experience|professional\s+experience|employment\s+history|experience|work\s+history|career\s+history)$/i },
  { key: "education", pattern: /^(?:education|academic\s+background|academic\s+qualifications|qualifications)$/i },
  { key: "skills", pattern: /^(?:skills|core\s+skills|technical\s+skills|core\s+competencies|key\s+skills|competencies|tools\s*&?\s*technologies)$/i },
  { key: "certifications", pattern: /^(?:certifications?(?:\s+and\s+training)?|training\s+and\s+certifications?|licenses?|licences?|professional\s+certifications?|memberships?|credentials?)$/i },
  { key: "projects", pattern: /^(?:projects?|key\s+projects?|notable\s+projects?|portfolio)$/i },
  { key: "additional", pattern: /^(?:additional\s+information|other\s+information|languages?|nysc)$/i },
];

const LOCATION_PATTERNS = [
  /\b(Lagos|Abuja|FCT|Port Harcourt|Rivers|Ibadan|Oyo|Kano|Enugu|Kaduna|Benin|Edo|Ogun|Abeokuta|Akure|Ondo|Uyo|Akwa Ibom|Calabar|Cross River|Jos|Plateau|Warri|Delta|Ilorin|Kwara|Owerri|Imo|Aba|Abia|Zaria|Asaba)\b(?:\s*,\s*Nigeria)?/i,
];

const DEGREE_PATTERN = /\b(Ph\.?\s*D\.?|Doctorate|M\.?\s*Sc\.?|M\.?\s*Eng\.?|M\.?\s*A\.?|MBA|B\.?\s*Sc\.?|B\.?\s*Eng\.?|B\.?\s*Tech\.?|B\.?\s*A\.?|B\.?\s*Ed\.?|LL\.?\s*B\.?|HND|OND|NCE|SSCE|WAEC|NECO|Diploma|Bachelor(?:'s)?|Master(?:'s)?)\b/i;

const DATE_RANGE_REGEX =
  /((?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}|\d{4}-\d{2}(?:-\d{2})?)\s*(?:–|—|-|to)\s*(Present|Current|Now|Till\s*date|Ongoing|(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}|\d{4}-\d{2}(?:-\d{2})?)/i;

const CERT_KEYWORDS = /\b(ICAN|ACCA|PMP|CIPM|COREN|NMCN|NIM|CITN|CISA|CISSP|AWS|Azure|GCP|SCRUM|CSM|ITIL|Six Sigma|Certified|Certificate|Licence|License|Chartered)\b/i;

function splitSections(rawText: string): Record<SectionKey, string[]> {
  const sections: Record<SectionKey, string[]> = {
    header: [],
    summary: [],
    experience: [],
    education: [],
    skills: [],
    certifications: [],
    projects: [],
    additional: [],
  };

  let current: SectionKey = "header";
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const headingCandidate = line.replace(/[:\-–—|]+$/g, "").trim();
    const matchedHeading =
      headingCandidate.length <= 48
        ? SECTION_HEADINGS.find((s) => s.pattern.test(headingCandidate))
        : undefined;
    if (matchedHeading) {
      current = matchedHeading.key;
      continue;
    }
    sections[current].push(line);
  }
  return sections;
}

/**
 * Deterministic fallback CV parser. Produces a normalized ExtractedProfile
 * draft for explicit user review before saving.
 */
export function parseCvTextToProfile(
  rawText: string,
  knownSkills: readonly string[] = [],
): ExtractedProfile {
  const cleaned = rawText.replace(/\r/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned) {
    return normalizeExtractedProfile({
      headline: null,
      summary: null,
      location: null,
      education: [],
      experience: [],
      skills: [],
      certifications: [],
      projects: [],
    });
  }

  const sections = splitSections(cleaned);

  // Location
  let location: string | null = null;
  const headerText = sections.header.join("\n");
  for (const pattern of LOCATION_PATTERNS) {
    const m = pattern.exec(headerText) ?? pattern.exec(cleaned.slice(0, 1200));
    if (m) {
      location = m[0].trim();
      break;
    }
  }

  // Headline: short descriptive line in header that isn't an email/phone/URL
  let headline: string | null = null;
  const headerLines = sections.header.filter(
    (l) =>
      !/[@]/.test(l) &&
      !/https?:\/\/|linkedin\.com|github\.com/i.test(l) &&
      !/\+?\d[\d\s\-()]{7,}/.test(l) &&
      l.length >= 4 &&
      l.length <= 90,
  );
  if (headerLines.length >= 2) {
    headline = headerLines[1] ?? null;
  } else if (headerLines.length === 1 && !/^[A-Z][a-z]+\s+[A-Z][a-z]+$/.test(headerLines[0] ?? "")) {
    headline = headerLines[0] ?? null;
  }

  // Summary
  const summary =
    sections.summary.length > 0
      ? sections.summary.join(" ").replace(/\s+/g, " ").trim().slice(0, 2000)
      : null;

  // Skills: parse Skills section + scan known taxonomy skills across entire CV
  const foundSkills: string[] = [];
  const seenSkills = new Set<string>();
  const pushSkill = (value: string) => {
    const clean = value.replace(/^[\u2022•\-*·]\s*/, "").replace(/[.;]+$/, "").trim();
    if (!clean || clean.length < 2 || clean.length > 60) return;
    if (/@|http|\d{4}/.test(clean)) return;
    const key = clean.toLowerCase();
    if (seenSkills.has(key)) return;
    seenSkills.add(key);
    foundSkills.push(clean);
  };

  for (const line of sections.skills) {
    const stripped = line.replace(/^[A-Za-z &/]+:\s*/, "");
    for (const token of stripped.split(/[,;|•·]/)) {
      pushSkill(token);
    }
  }

  const lowerFull = cleaned.toLowerCase();
  for (const taxonomyName of knownSkills) {
    const clean = taxonomyName.trim();
    if (!clean || clean.length < 2) continue;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^a-z0-9+#])${escaped}([^a-z0-9+#]|$)`, "i");
    if (regex.test(lowerFull)) {
      pushSkill(clean);
    }
  }

  // Experience
  const experience: Array<{
    title: string;
    company: string | null;
    start_date: string | null;
    end_date: string | null;
    is_current: boolean;
    description: string | null;
    years: number;
  }> = [];

  for (let i = 0; i < sections.experience.length; i += 1) {
    const line = sections.experience[i]!;
    const range = DATE_RANGE_REGEX.exec(line);
    if (range) {
      const before = line.slice(0, range.index).replace(/[\s|–—,\-]+$/, "").trim();
      const sourceHeader =
        before.length >= 2
          ? before
          : i > 0 && (sections.experience[i - 1] ?? "").length <= 120
            ? (sections.experience[i - 1] ?? "")
            : "";
      const parts = sourceHeader.split(/\s*(?:\||—|–|\bat\b|,)\s*/).filter(Boolean);
      const title = (parts[0] || "Role").slice(0, 180);
      const company = parts[1] ? parts[1].slice(0, 180) : null;
      const endRaw = range[2] ?? "";
      const isCurrent = /present|current|now|till\s*date|ongoing/i.test(endRaw);
      experience.push({
        title,
        company,
        start_date: range[1] ?? null,
        end_date: isCurrent ? null : endRaw || null,
        is_current: isCurrent,
        description: null,
        years: 0,
      });
    } else if (experience.length > 0 && line.length > 12) {
      const last = experience[experience.length - 1]!;
      const cleanedBullet = line.replace(/^[\u2022•\-*·]\s*/, "").trim();
      last.description = last.description
        ? `${last.description}\n${cleanedBullet}`.slice(0, 2000)
        : cleanedBullet.slice(0, 2000);
    }
  }

  // Education
  const education: Array<{
    institution: string;
    degree: string | null;
    field: string | null;
    start_year: number | null;
    end_year: number | null;
  }> = [];

  for (const line of sections.education) {
    const degMatch = DEGREE_PATTERN.exec(line);
    const years = line.match(/\b(19|20)\d{2}\b/g)?.map(Number) ?? [];
    if (degMatch || /university|polytechnic|college|institute|school/i.test(line)) {
      const degree = degMatch ? degMatch[0] : null;
      const parts = line
        .replace(DATE_RANGE_REGEX, "")
        .split(/\s*(?:\||,|–|—|-)\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
      const inst =
        parts.find((p) => /university|polytechnic|college|institute|school/i.test(p)) ??
        parts[0] ??
        "Qualification";
      const fieldMatch = /\bin\s+([A-Za-z &/]+)/i.exec(line);
      let inferredField = fieldMatch?.[1]?.trim() ?? null;
      if (!inferredField && degMatch) {
        const degreePart =
          parts.find((p) => DEGREE_PATTERN.test(p)) ?? line;
        const remainder = degreePart
          .replace(DEGREE_PATTERN, "")
          .replace(/^[\s.,:\-–—]+/, "")
          .replace(/\b(19|20)\d{2}\b/g, "")
          .replace(/[|]/g, "")
          .trim();
        if (remainder.length >= 2 && !/university|polytechnic|college|institute/i.test(remainder)) {
          inferredField = remainder;
        }
      }
      education.push({
        institution: inst.slice(0, 180),
        degree,
        field: inferredField ? inferredField.slice(0, 120) : null,
        start_year: years.length >= 2 ? years[0]! : null,
        end_year: years.length >= 2 ? years[1]! : years[0] ?? null,
      });
    }
  }

  // Certifications
  const certifications: Array<{ name: string; issuer: string | null; year: number | null }> = [];
  for (const line of sections.certifications) {
    const clean = line.replace(/^[\u2022•\-*·]\s*/, "").trim();
    if (clean.length < 2) continue;
    const yr = clean.match(/\b(19|20)\d{2}\b/);
    certifications.push({
      name: clean.replace(/\b(19|20)\d{2}\b/, "").replace(/[(),\-–—]+$/g, "").trim().slice(0, 180) || clean.slice(0, 180),
      issuer: null,
      year: yr ? Number(yr[0]) : null,
    });
  }
  if (certifications.length === 0) {
    for (const match of cleaned.matchAll(new RegExp(CERT_KEYWORDS.source, "gi"))) {
      const token = match[0];
      if (!/^(certified|certificate|licence|license|chartered)$/i.test(token)) {
        if (!certifications.some((c) => c.name.toLowerCase() === token.toLowerCase())) {
          certifications.push({ name: token.toUpperCase(), issuer: null, year: null });
        }
      }
    }
  }

  for (const line of sections.additional) {
    if (/nysc/i.test(line)) {
      const yr = line.match(/\b(19|20)\d{2}\b/);
      certifications.push({
        name: line.replace(/\b(19|20)\d{2}\b/, "").replace(/[(),\-–—:]+$/g, "").trim().slice(0, 180) || "NYSC",
        issuer: "NYSC",
        year: yr ? Number(yr[0]) : null,
      });
    }
  }

  // Projects
  const projects: Array<{ name: string; description: string | null }> = [];
  for (const line of sections.projects) {
    const clean = line.replace(/^[\u2022•\-*·]\s*/, "").trim();
    if (clean.length < 3) continue;
    const [pName, ...rest] = clean.split(/:\s+/);
    projects.push({
      name: (pName || clean).slice(0, 160),
      description: rest.length > 0 ? rest.join(": ").slice(0, 1000) : null,
    });
  }

  return normalizeExtractedProfile({
    headline,
    summary,
    location,
    education: education.slice(0, 20),
    experience: experience.slice(0, 20),
    skills: foundSkills.slice(0, 60),
    certifications: certifications.slice(0, 20),
    projects: projects.slice(0, 20),
  });
}

export function extractContactFromCvText(rawText: string): {
  full_name: string | null;
  email: string | null;
  phone: string | null;
} {
  const top = rawText.slice(0, 800);
  const emailMatch = top.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  const phoneMatch = top.match(/\+?\d[\d\s\-()]{8,18}\d/);
  const lines = top
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length >= 3 &&
        l.length <= 60 &&
        !/[@|]|https?:\/\/|\d/.test(l),
    );
  return {
    full_name: lines[0] ?? null,
    email: emailMatch?.[0] ?? null,
    phone: phoneMatch?.[0]?.replace(/\s+/g, " ").trim() ?? null,
  };
}

export function hasExtractedContent(profile: ExtractedProfile): boolean {
  return Boolean(
    profile.headline ||
      profile.summary ||
      profile.location ||
      profile.skills.length > 0 ||
      profile.experience.length > 0 ||
      profile.education.length > 0 ||
      profile.certifications.length > 0 ||
      profile.projects.length > 0,
  );
}
