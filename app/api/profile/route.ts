import { NextResponse } from "next/server";

import { PROFILE_SYSTEM_PROMPT, truncateResumeForContext } from "@/lib/prompts";
import { getOpenAI } from "@/lib/openai-client";
import { candidateProfileSchema, profileRequestSchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = profileRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request.", details: parsed.error.flatten() }, { status: 400 });
  }

  const { text } = truncateResumeForContext(parsed.data.resumeText);

  try {
    const openai = getOpenAI();
    const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
    const completion = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: PROFILE_SYSTEM_PROMPT },
        { role: "user", content: "--- RESUME ---\n" + text + "\n--- END ---" },
      ],
      temperature: 0.2,
    });

    const raw = completion.choices[0]?.message?.content ?? "";
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "Profile extraction returned invalid JSON." }, { status: 502 });
    }

    const profile = candidateProfileSchema.safeParse(data);
    if (!profile.success) {
      return NextResponse.json({ error: "Profile extraction shape was invalid." }, { status: 502 });
    }

    return NextResponse.json({ profile: profile.data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Profile request failed.";
    if (message.includes("OPENAI_API_KEY")) {
      return NextResponse.json({ error: "Server is not configured with an API key." }, { status: 503 });
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
