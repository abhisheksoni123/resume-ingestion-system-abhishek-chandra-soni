import { PDFParse } from "pdf-parse";
import { NextResponse } from "next/server";

import { splitResumeIntoSections } from "@/lib/resume-format";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ ok: false, error: "Missing PDF file." }, { status: 400 });
    }
    if (file.type !== "application/pdf") {
      return NextResponse.json({ ok: false, error: "Only PDF files are supported." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const parser = new PDFParse({ data: buffer });
    let textResult;
    try {
      textResult = await parser.getText();
    } finally {
      await parser.destroy().catch(() => undefined);
    }

    const text = textResult.text.trim();
    if (text.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No text could be extracted from this PDF. It may be image-only or protected." },
        { status: 422 },
      );
    }

    const sections = splitResumeIntoSections(text);
    return NextResponse.json({
      ok: true,
      text,
      sections,
      pageCount: textResult.total,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to parse PDF.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
