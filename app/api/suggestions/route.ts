import { NextResponse } from "next/server";

import { SUGGESTIONS_SYSTEM_PROMPT, truncateResumeForContext } from "@/lib/prompts";
import { getOpenAI } from "@/lib/openai-client";
import { suggestionsRequestSchema, suggestionsWrapperSchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const maxDuration = 60;

function safeParseSuggestionJson(raw: string): string[] | null {
  const trimmed = raw.trim();
  try {
    const data: unknown = JSON.parse(trimmed);
    const w = suggestionsWrapperSchema.safeParse(data);
    if (w.success) {
      return w.data.questions.slice(0, 4);
    }
  } catch {
    // try to extract JSON object from markdown fence
    const match = trimmed.match(/\{[\s\S]*"questions"[\s\S]*\}/);
    if (match) {
      try {
        const data: unknown = JSON.parse(match[0]);
        const w = suggestionsWrapperSchema.safeParse(data);
        if (w.success) return w.data.questions.slice(0, 4);
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = suggestionsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request.", details: parsed.error.flatten() }, { status: 400 });
  }

  const { resumeText, conversationDigest } = parsed.data;
  const { text: resumeExcerpt } = truncateResumeForContext(resumeText);

  const userParts = [
    "--- RESUME (excerpt) ---\n" + resumeExcerpt + "\n--- END ---",
    conversationDigest && conversationDigest.trim().length > 0
      ? "\n--- RECENT CONVERSATION (for follow-up ideas only; facts must still match resume) ---\n" +
        conversationDigest.trim()
      : "",
    "\nProduce the JSON object with exactly 4 questions.",
  ].join("");

  try {
    const openai = getOpenAI();
    const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
    const completion = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SUGGESTIONS_SYSTEM_PROMPT },
        { role: "user", content: userParts },
      ],
      temperature: 0.5,
    });

    const raw = completion.choices[0]?.message?.content ?? "";
    const questions = safeParseSuggestionJson(raw);
    if (!questions || questions.length < 3) {
      return NextResponse.json(
        { error: "Suggestions response was malformed. Try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({ questions });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Suggestions request failed.";
    if (message.includes("OPENAI_API_KEY")) {
      return NextResponse.json({ error: "Server is not configured with an API key." }, { status: 503 });
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
