/** Max chars of resume text injected into LLM prompts (tail preserved for recency). */
export const RESUME_CONTEXT_MAX_CHARS = 14_000;

/** Recent conversation turns for suggestions (each turn = user + assistant). */
export const SUGGESTION_HISTORY_TURNS = 4;
