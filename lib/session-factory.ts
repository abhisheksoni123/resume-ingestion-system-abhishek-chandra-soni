import type { ResumeSession, SuggestionState } from "@/lib/types";

const idleSuggestions = (): SuggestionState => ({
  items: [],
  status: "idle",
  error: null,
});

export function createEmptySession(fileName: string): ResumeSession {
  return {
    id: crypto.randomUUID(),
    fileName,
    resumeText: "",
    sections: [],
    pageCount: 0,
    isParsing: true,
    parseError: null,
    profile: null,
    profileLoading: false,
    profileError: null,
    messages: [],
    chatLoading: false,
    chatError: null,
    flags: [],
    suggestions: idleSuggestions(),
  };
}
