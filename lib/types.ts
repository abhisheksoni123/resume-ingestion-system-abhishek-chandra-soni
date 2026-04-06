export type ChatRole = "user" | "assistant";

/** Messages sent to /api/chat (no client-side ids). */
export type ApiChatMessage = { role: ChatRole; content: string };

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
};

export type ResumeSection = {
  id: string;
  title: string;
  body: string;
};

export type ParseResumeSuccess = {
  ok: true;
  text: string;
  sections: ResumeSection[];
  pageCount: number;
};

export type ParseResumeError = {
  ok: false;
  error: string;
};

export type CandidateProfile = {
  fullName: string | null;
  headline: string | null;
  yearsExperienceEstimate: string | null;
  topSkills: string[];
};

export type FlaggedInsight = {
  id: string;
  messageId: string;
  questionPreview: string;
  answerPreview: string;
  fullQuestion: string;
  fullAnswer: string;
  createdAt: number;
};

export type AsyncStatus = "idle" | "loading" | "success" | "error";

export type SuggestionState = {
  items: string[];
  status: AsyncStatus;
  error: string | null;
};

export type ResumeSession = {
  id: string;
  fileName: string;
  resumeText: string;
  sections: ResumeSection[];
  pageCount: number;
  isParsing: boolean;
  parseError: string | null;
  profile: CandidateProfile | null;
  profileLoading: boolean;
  profileError: string | null;
  messages: ChatMessage[];
  /** True while waiting for first token or streaming. */
  chatLoading: boolean;
  chatError: string | null;
  flags: FlaggedInsight[];
  suggestions: SuggestionState;
};
