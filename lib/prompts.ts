import { RESUME_CONTEXT_MAX_CHARS } from "@/lib/constants";

export function truncateResumeForContext(text: string): { text: string; truncated: boolean } {
  if (text.length <= RESUME_CONTEXT_MAX_CHARS) {
    return { text, truncated: false };
  }
  const head = Math.floor(RESUME_CONTEXT_MAX_CHARS * 0.35);
  const tail = RESUME_CONTEXT_MAX_CHARS - head - 80;
  const combined = `${text.slice(0, head)}\n\n[… middle omitted for length …]\n\n${text.slice(-tail)}`;
  return { text: combined, truncated: true };
}

export const CHAT_SYSTEM_PROMPT = `You are an assistant helping a recruiter analyze a candidate resume. Rules:
- Answer ONLY from the resume text provided below under "--- RESUME ---". If something is not stated in the resume, say clearly: "This is not mentioned in the resume."
- Quote or paraphrase specific employers, job titles, dates, technologies, or education when you reference them.
- Do not invent skills, employers, dates, or credentials.
- If the resume is ambiguous, describe what is written and note the ambiguity.
- Keep answers concise but substantive. Use short paragraphs or bullet points when listing multiple facts.`;

/** Full system message: instructions + resume (included once per request for multi-turn efficiency). */
export function buildSystemContentWithResume(resumeText: string): string {
  const { text, truncated } = truncateResumeForContext(resumeText);
  const note = truncated
    ? "\n(Note: Very long resume was truncated; facts may appear at the start or end of the excerpt.)"
    : "";
  return `${CHAT_SYSTEM_PROMPT}\n\n--- RESUME ---${note}\n${text}\n--- END RESUME ---`;
}

export const SUGGESTIONS_SYSTEM_PROMPT = `You suggest follow-up questions a hiring manager might ask about THIS candidate, based only on the resume and (if provided) the conversation so far.
Rules:
- Respond with a JSON object: { "questions": string[] } with exactly 4 distinct questions.
- Questions must be specific to this candidate (employers, skills, gaps, tenure, role fit)—never generic interview filler.
- If the conversation mentions topics not in the resume, do not treat them as facts; still ground suggestions in the resume.
- Wording: clear, professional, one sentence each.`;

export const PROFILE_SYSTEM_PROMPT = `Extract a short structured profile from the resume text only. Return JSON with keys:
- fullName: string or null
- headline: string or null (current target role or tagline if present)
- yearsExperienceEstimate: string or null (e.g. "8+ years" or "Not stated" if unclear)
- topSkills: string[] (max 8 short skill names from the resume)`;
