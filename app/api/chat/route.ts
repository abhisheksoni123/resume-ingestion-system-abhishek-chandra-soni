import { NextResponse } from "next/server";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

import { buildSystemContentWithResume } from "@/lib/prompts";
import { getOpenAI } from "@/lib/openai-client";
import { chatRequestSchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request.", details: parsed.error.flatten() }, { status: 400 });
  }

  const { resumeText, messages } = parsed.data;

  const systemContent = buildSystemContentWithResume(resumeText);
  const openaiMessages: ChatCompletionMessageParam[] = [
    { role: "system", content: systemContent },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  try {
    const openai = getOpenAI();
    const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
    const completion = await openai.chat.completions.create({
      model,
      messages: openaiMessages,
      stream: true,
      temperature: 0.3,
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of completion) {
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) {
              controller.enqueue(encoder.encode(delta));
            }
          }
        } catch (err) {
          controller.error(err);
          return;
        }
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chat request failed.";
    if (message.includes("OPENAI_API_KEY")) {
      return NextResponse.json({ error: "Server is not configured with an API key." }, { status: 503 });
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
