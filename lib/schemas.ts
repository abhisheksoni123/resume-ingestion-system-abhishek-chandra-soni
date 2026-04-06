import { z } from "zod";

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});

export const chatRequestSchema = z.object({
  resumeText: z.string().min(1),
  messages: z.array(chatMessageSchema).min(1),
});

export const suggestionsRequestSchema = z.object({
  resumeText: z.string().min(1),
  /** Recent turns as plain text for context (optional). */
  conversationDigest: z.string().optional(),
});

export const profileRequestSchema = z.object({
  resumeText: z.string().min(1),
});

export const candidateProfileSchema = z.object({
  fullName: z.string().nullable(),
  headline: z.string().nullable(),
  yearsExperienceEstimate: z.string().nullable(),
  topSkills: z.array(z.string()),
});

export const suggestionsWrapperSchema = z.object({
  questions: z.array(z.string()).length(4),
});
