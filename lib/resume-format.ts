import type { ResumeSection } from "@/lib/types";

const SECTION_KEYWORDS = [
  "summary",
  "profile",
  "objective",
  "about",
  "experience",
  "employment",
  "work history",
  "professional experience",
  "education",
  "academic",
  "skills",
  "technical skills",
  "core competencies",
  "projects",
  "certifications",
  "awards",
  "publications",
  "languages",
  "references",
];

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function looksLikeSectionHeader(line: string): boolean {
  const t = normalizeLine(line);
  if (t.length < 3 || t.length > 80) return false;
  const lower = t.toLowerCase().replace(/[^a-z0-9\s]/g, "");
  if (SECTION_KEYWORDS.some((k) => lower === k || lower.startsWith(`${k} `))) {
    return true;
  }
  // Short ALL CAPS or Title Case single-line headers common in PDFs
  if (/^[A-Z][A-Za-z0-9 &/\-]{2,50}$/.test(t) && t === t.split(/\s+/).map((w) => w[0]?.toUpperCase() + w.slice(1).toLowerCase()).join(" ")) {
    const words = t.split(/\s+/);
    if (words.length <= 5 && words.every((w) => /^[A-Z]/.test(w))) return true;
  }
  return false;
}

/**
 * Heuristic split of plain text from PDF extraction into titled sections for display.
 * Complex multi-column PDFs may interleave lines; we document that in README.
 */
export function splitResumeIntoSections(raw: string): ResumeSection[] {
  const lines = raw.split(/\r?\n/).map(normalizeLine);
  const blocks: { title: string; lines: string[] }[] = [];
  let currentTitle = "Resume";
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").trim();
    if (body.length > 0) {
      blocks.push({ title: currentTitle, lines: buffer });
    }
    buffer = [];
  };

  for (const line of lines) {
    if (line.length === 0) {
      buffer.push("");
      continue;
    }
    if (looksLikeSectionHeader(line) && buffer.some((l) => l.trim().length > 0)) {
      flush();
      currentTitle = line.replace(/^[-–—]\s*/, "").trim();
      continue;
    }
    buffer.push(line);
  }
  flush();

  if (blocks.length === 0) {
    const body = lines.join("\n").trim();
    return [
      {
        id: "sec-0",
        title: "Resume",
        body: body.length > 0 ? body : "(No text could be extracted.)",
      },
    ];
  }

  return blocks.map((b, i) => ({
    id: `sec-${i}`,
    title: b.title,
    body: b.lines.join("\n").trim(),
  }));
}
