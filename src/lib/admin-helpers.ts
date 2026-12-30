/**
 * Pure Admin helpers: deterministic job moderation auto-flagger and safe CSV export.
 * Never exports passwords, CVs, or private message content.
 */

export type JobFlag = {
  code: "fee_request" | "off_platform" | "unrealistic_pay" | "discrimination";
  label: string;
  detail: string;
};

const FLAG_RULES: Array<{
  code: JobFlag["code"];
  label: string;
  detail: string;
  pattern: RegExp;
}> = [
  {
    code: "fee_request",
    label: "Asks applicants for money",
    detail: "Mentions a training, application, registration, or processing fee.",
    pattern: /\b(training|registration|application|processing|form|interview)\s+fee\b|\bpay\s*(?:₦|ngn|naira|\d)/i,
  },
  {
    code: "off_platform",
    label: "Contact outside SmartRecruit",
    detail: "Asks applicants to send CVs or receipts via WhatsApp or Telegram.",
    pattern: /\b(whatsapp|telegram)\b/i,
  },
  {
    code: "discrimination",
    label: "Possible discrimination",
    detail: "Contains restrictive age or gender wording that should be reviewed.",
    pattern: /\b(under\s+(?:2[0-9]|3[0-5])\s+only|women\s+only|men\s+only|female\s+only|male\s+only|single\s+(?:ladies|men)\s+only)\b/i,
  },
  {
    code: "unrealistic_pay",
    label: "Unusually high remote pay claim",
    detail: "Contains phrases commonly associated with spam postings.",
    pattern: /\b(guaranteed\s+income|work\s+from\s+home\s*₦?\s*[3-9]\d{2}k\s*\/\s*week|earn\s+daily)\b/i,
  },
];

export function detectJobFlags(title: string, description: string): JobFlag[] {
  const haystack = `${title}\n${description}`;
  const flags: JobFlag[] = [];
  for (const rule of FLAG_RULES) {
    if (rule.pattern.test(haystack)) {
      flags.push({ code: rule.code, label: rule.label, detail: rule.detail });
    }
  }
  return flags;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvReport(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

export function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
