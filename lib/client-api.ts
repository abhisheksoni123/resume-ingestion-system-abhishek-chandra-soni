import type { ApiChatMessage, CandidateProfile, ParseResumeError, ParseResumeSuccess } from "@/lib/types";

export async function postParseResume(file: File): Promise<ParseResumeSuccess | ParseResumeError> {
  const form = new FormData();
  form.set("file", file);
  const res = await fetch("/api/parse-resume", {
    method: "POST",
    body: form,
  });
  const data: unknown = await res.json();
  if (!res.ok && typeof data === "object" && data !== null && "ok" in data && (data as { ok: boolean }).ok === false) {
    return { ok: false, error: String((data as { error?: string }).error ?? "Parse failed.") };
  }
  if (!res.ok) {
    return { ok: false, error: "Parse failed." };
  }
  if (
    typeof data === "object" &&
    data !== null &&
    "ok" in data &&
    (data as { ok: boolean }).ok === true &&
    "text" in data &&
    "sections" in data
  ) {
    return data as ParseResumeSuccess;
  }
  return { ok: false, error: "Unexpected parse response." };
}

export async function postProfile(resumeText: string): Promise<{ ok: true; profile: CandidateProfile } | { ok: false; error: string }> {
  const res = await fetch("/api/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resumeText }),
  });
  const data: unknown = await res.json();
  if (!res.ok) {
    const err = typeof data === "object" && data !== null && "error" in data ? String((data as { error: string }).error) : "Profile failed.";
    return { ok: false, error: err };
  }
  if (typeof data === "object" && data !== null && "profile" in data) {
    return { ok: true, profile: (data as { profile: CandidateProfile }).profile };
  }
  return { ok: false, error: "Unexpected profile response." };
}

export async function postSuggestions(
  resumeText: string,
  conversationDigest: string,
): Promise<{ ok: true; questions: string[] } | { ok: false; error: string }> {
  const res = await fetch("/api/suggestions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resumeText, conversationDigest }),
  });
  const data: unknown = await res.json();
  if (!res.ok) {
    const err = typeof data === "object" && data !== null && "error" in data ? String((data as { error: string }).error) : "Suggestions failed.";
    return { ok: false, error: err };
  }
  if (typeof data === "object" && data !== null && "questions" in data) {
    return { ok: true, questions: (data as { questions: string[] }).questions };
  }
  return { ok: false, error: "Unexpected suggestions response." };
}

export async function streamChatCompletion(
  resumeText: string,
  messages: ApiChatMessage[],
  onDelta: (chunk: string) => void,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resumeText, messages }),
  });

  if (!res.ok) {
    let message = "Chat request failed.";
    try {
      const err: unknown = await res.json();
      if (typeof err === "object" && err !== null && "error" in err) {
        message = String((err as { error: string }).error);
      }
    } catch {
      /* ignore */
    }
    return { ok: false, error: message };
  }

  const reader = res.body?.getReader();
  if (!reader) {
    return { ok: false, error: "No response stream." };
  }

  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      onDelta(decoder.decode(value, { stream: true }));
    }
  } catch {
    return { ok: false, error: "Stream interrupted." };
  }

  return { ok: true };
}
