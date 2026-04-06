import { SUGGESTION_HISTORY_TURNS } from "@/lib/constants";
import type { ChatMessage } from "@/lib/types";

/** Plain-text digest of recent turns for suggestion refresh (keeps tokens bounded). */
export function buildConversationDigest(messages: ChatMessage[]): string {
  const maxMessages = SUGGESTION_HISTORY_TURNS * 2;
  const slice = messages.slice(-maxMessages);
  const lines: string[] = [];
  for (const m of slice) {
    const label = m.role === "user" ? "Recruiter" : "Assistant";
    lines.push(`${label}: ${m.content}`);
  }
  return lines.join("\n\n");
}
