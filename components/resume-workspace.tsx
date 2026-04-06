"use client";

import { useCallback, useRef, useState } from "react";

import { CandidateSummaryCard } from "@/components/candidate-summary-card";
import { ResumeDocument } from "@/components/resume-document";
import { WaveformBars } from "@/components/waveform-bars";
import { buildConversationDigest } from "@/lib/conversation-digest";
import {
  postParseResume,
  postProfile,
  postSuggestions,
  streamChatCompletion,
} from "@/lib/client-api";
import type { ApiChatMessage } from "@/lib/types";
import { createEmptySession } from "@/lib/session-factory";
import type { ChatMessage, FlaggedInsight, ResumeSession } from "@/lib/types";

function patchSession(sessions: ResumeSession[], id: string, patch: Partial<ResumeSession>): ResumeSession[] {
  return sessions.map((s) => (s.id === id ? { ...s, ...patch } : s));
}

function findPreviousUserMessage(messages: ChatMessage[], assistantIndex: number): ChatMessage | undefined {
  for (let i = assistantIndex - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && m.role === "user") return m;
  }
  return undefined;
}

export function ResumeWorkspace() {
  const [sessions, setSessions] = useState<ResumeSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [dropHighlight, setDropHighlight] = useState(false);

  const active = sessions.find((s) => s.id === activeId) ?? null;

  const runSuggestions = useCallback(async (sessionId: string, resumeText: string, messages: ChatMessage[]) => {
    const digest = buildConversationDigest(messages);
    setSessions((prev) =>
      patchSession(prev, sessionId, {
        suggestions: { items: prev.find((x) => x.id === sessionId)?.suggestions.items ?? [], status: "loading", error: null },
      }),
    );
    const res = await postSuggestions(resumeText, digest);
    if (!res.ok) {
      setSessions((prev) =>
        patchSession(prev, sessionId, {
          suggestions: {
            items: prev.find((x) => x.id === sessionId)?.suggestions.items ?? [],
            status: "error",
            error: res.error,
          },
        }),
      );
      return;
    }
    setSessions((prev) =>
      patchSession(prev, sessionId, {
        suggestions: { items: res.questions, status: "success", error: null },
      }),
    );
  }, []);

  const ingestFile = useCallback(
    async (file: File) => {
      const session = createEmptySession(file.name);
      setSessions((prev) => [...prev, session]);
      setActiveId(session.id);

      const parsed = await postParseResume(file);
      if (!parsed.ok) {
        setSessions((prev) =>
          patchSession(prev, session.id, {
            isParsing: false,
            parseError: parsed.error,
          }),
        );
        return;
      }

      setSessions((prev) =>
        patchSession(prev, session.id, {
          isParsing: false,
          parseError: null,
          resumeText: parsed.text,
          sections: parsed.sections,
          pageCount: parsed.pageCount,
          profileLoading: true,
          profileError: null,
        }),
      );

      void runSuggestions(session.id, parsed.text, []);

      const profileResult = await postProfile(parsed.text);
      if (!profileResult.ok) {
        setSessions((prev) =>
          patchSession(prev, session.id, {
            profileLoading: false,
            profileError: profileResult.error,
          }),
        );
      } else {
        setSessions((prev) =>
          patchSession(prev, session.id, {
            profileLoading: false,
            profile: profileResult.profile,
            profileError: null,
          }),
        );
      }
    },
    [runSuggestions],
  );

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void ingestFile(file);
  };

  const onDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setDropHighlight(false);
    const file = e.dataTransfer.files?.[0];
    if (file?.type === "application/pdf") void ingestFile(file);
  };

  const sendMessage = useCallback(
    async (sessionId: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: trimmed,
        createdAt: Date.now(),
      };
      const asstId = crypto.randomUUID();
      const asstPlaceholder: ChatMessage = {
        id: asstId,
        role: "assistant",
        content: "",
        createdAt: Date.now(),
      };

      let resumeTextForApi = "";
      let apiMessages: ApiChatMessage[] = [];

      setSessions((prev) => {
        const session = prev.find((s) => s.id === sessionId);
        if (!session || session.isParsing || !session.resumeText) return prev;
        resumeTextForApi = session.resumeText;
        apiMessages = [
          ...session.messages.map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: trimmed },
        ];
        return patchSession(prev, sessionId, {
          messages: [...session.messages, userMsg, asstPlaceholder],
          chatLoading: true,
          chatError: null,
        });
      });

      if (!resumeTextForApi || apiMessages.length === 0) return;

      const streamResult = await streamChatCompletion(resumeTextForApi, apiMessages, (chunk) => {
        setSessions((prev) =>
          patchSession(prev, sessionId, {
            messages: (prev.find((s) => s.id === sessionId)?.messages ?? []).map((m) =>
              m.id === asstId ? { ...m, content: m.content + chunk } : m,
            ),
          }),
        );
      });

      if (!streamResult.ok) {
        setSessions((prev) =>
          patchSession(prev, sessionId, {
            chatLoading: false,
            chatError: streamResult.error,
            messages: (prev.find((s) => s.id === sessionId)?.messages ?? []).filter((m) => m.id !== asstId),
          }),
        );
        return;
      }

      setSessions((prev) => {
        const s = prev.find((x) => x.id === sessionId);
        const msgs = s?.messages ?? [];
        const last = msgs[msgs.length - 1];
        if (last?.role === "assistant" && last.id === asstId && last.content.trim().length === 0) {
          return patchSession(prev, sessionId, {
            chatLoading: false,
            chatError: "The assistant returned an empty reply.",
            messages: msgs.filter((m) => m.id !== asstId),
          });
        }
        const next = patchSession(prev, sessionId, { chatLoading: false, chatError: null });
        const updated = next.find((x) => x.id === sessionId);
        if (updated?.resumeText) {
          const rt = updated.resumeText;
          const ms = updated.messages;
          queueMicrotask(() => {
            void runSuggestions(sessionId, rt, ms);
          });
        }
        return next;
      });
    },
    [runSuggestions],
  );

  const onSubmitComposer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    const v = composerRef.current?.value ?? "";
    if (composerRef.current) composerRef.current.value = "";
    void sendMessage(activeId, v);
  };

  const flagAssistantMessage = (sessionId: string, messageId: string) => {
    setSessions((prev) => {
      const s = prev.find((x) => x.id === sessionId);
      if (!s) return prev;
      const idx = s.messages.findIndex((m) => m.id === messageId);
      if (idx < 0) return prev;
      const asst = s.messages[idx];
      if (asst.role !== "assistant" || !asst.content.trim()) return prev;
      if (s.flags.some((f) => f.messageId === messageId)) return prev;
      const user = findPreviousUserMessage(s.messages, idx);
      const question = user?.content ?? "(no prior question)";
      const insight: FlaggedInsight = {
        id: crypto.randomUUID(),
        messageId,
        questionPreview: question.slice(0, 120) + (question.length > 120 ? "…" : ""),
        answerPreview: asst.content.slice(0, 200) + (asst.content.length > 200 ? "…" : ""),
        fullQuestion: question,
        fullAnswer: asst.content,
        createdAt: Date.now(),
      };
      return patchSession(prev, sessionId, { flags: [...s.flags, insight] });
    });
  };

  const removeFlag = (sessionId: string, flagId: string) => {
    setSessions((prev) => {
      const s = prev.find((x) => x.id === sessionId);
      if (!s) return prev;
      return patchSession(prev, sessionId, { flags: s.flags.filter((f) => f.id !== flagId) });
    });
  };

  const exportFlags = (session: ResumeSession) => {
    const blob = new Blob([JSON.stringify(session.flags, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `flagged-insights-${session.fileName.replace(/\.[^.]+$/, "")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">Resume review</h1>
            <p className="mt-0.5 text-sm text-zinc-400">Upload a PDF, ask grounded questions, flag insights for this session.</p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-violet-950/40 transition hover:bg-violet-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            Add candidate PDF
          </button>
        </div>
        <input ref={fileInputRef} type="file" accept="application/pdf" className="hidden" onChange={onFileChange} />
      </header>

      {sessions.length > 0 ? (
        <div className="border-b border-zinc-800/80 bg-zinc-900/30">
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2">
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveId(s.id)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  s.id === activeId ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
                }`}
              >
                {s.fileName}
                {s.isParsing ? <span className="ml-2 inline-block h-2 w-2 animate-pulse rounded-full bg-violet-400" /> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mx-auto max-w-7xl px-4 py-6">
        {sessions.length === 0 ? (
          <div
            className={`flex min-h-[50vh] flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center transition-colors ${
              dropHighlight ? "border-violet-500 bg-violet-950/20" : "border-zinc-700 bg-zinc-900/20"
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDropHighlight(true);
            }}
            onDragLeave={() => setDropHighlight(false)}
            onDrop={onDropFile}
          >
            <p className="text-lg font-medium text-zinc-200">No resume yet</p>
            <p className="mt-2 max-w-md text-sm text-zinc-500">
              Drop a PDF here or use the button to parse, review, and start a grounded conversation.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-6 rounded-lg border border-zinc-600 bg-zinc-900 px-5 py-2.5 text-sm font-medium text-zinc-100 hover:bg-zinc-800"
            >
              Upload PDF
            </button>
          </div>
        ) : active ? (
          <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
            <div className="space-y-4 lg:sticky lg:top-6">
              <CandidateSummaryCard profile={active.profile} loading={active.profileLoading} error={active.profileError} />

              {active.parseError ? (
                <div className="rounded-xl border border-red-900/50 bg-red-950/40 p-4 text-sm text-red-200" role="alert">
                  {active.parseError}
                </div>
              ) : null}

              {!active.parseError && active.isParsing ? (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
                  <p className="text-sm font-medium text-zinc-300">Parsing PDF…</p>
                  <p className="mt-2 text-xs text-zinc-500">Extracting text and structuring sections. Large or scanned PDFs may take longer.</p>
                  <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full w-1/2 animate-pulse rounded-full bg-violet-500/80" />
                  </div>
                </div>
              ) : null}

              {!active.isParsing && !active.parseError && active.sections.length > 0 ? (
                <details className="group rounded-xl border border-zinc-800 bg-zinc-900/30 open:bg-zinc-900/50 lg:open:bg-transparent" open>
                  <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-zinc-300 lg:cursor-default lg:px-0 lg:py-0">
                    <span className="lg:hidden">Parsed resume ({active.pageCount} pg)</span>
                    <span className="hidden lg:inline">Parsed resume</span>
                  </summary>
                  <div className="border-t border-zinc-800 px-4 pb-4 pt-2 lg:border-0 lg:p-0">
                    <p className="mb-3 text-xs text-zinc-500">{active.pageCount} page(s) · sections inferred from text flow</p>
                    <ResumeDocument sections={active.sections} />
                  </div>
                </details>
              ) : null}
            </div>

            <div className="flex min-h-[420px] flex-col rounded-2xl border border-zinc-800 bg-zinc-900/25">
              <div className="border-b border-zinc-800/80 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-zinc-200">Suggested questions</h2>
                  <button
                    type="button"
                    disabled={
                      active.suggestions.status === "loading" || !active.resumeText || active.isParsing || !!active.parseError
                    }
                    onClick={() => void runSuggestions(active.id, active.resumeText, active.messages)}
                    className="text-xs font-medium text-violet-400 hover:text-violet-300 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Refresh ideas
                  </button>
                </div>
                <p className="mt-1 text-xs text-zinc-500">Click a chip to send it as your message. You can still type freely below.</p>

                {active.suggestions.status === "loading" ? (
                  <div className="mt-3 flex flex-wrap gap-2" aria-busy="true" aria-label="Loading suggestions">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="h-9 w-full min-w-[200px] max-w-sm animate-pulse rounded-full bg-zinc-800 sm:w-72" />
                    ))}
                  </div>
                ) : active.suggestions.status === "error" ? (
                  <p className="mt-3 text-sm text-amber-200/90" role="alert">
                    {active.suggestions.error}
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Suggested questions">
                    {active.suggestions.items.map((q, i) => (
                      <button
                        key={`${q}-${i}`}
                        type="button"
                        disabled={active.chatLoading}
                        onClick={() => void sendMessage(active.id, q)}
                        className="max-w-full rounded-full border border-zinc-700/80 bg-zinc-800/60 px-3 py-2 text-left text-xs leading-snug text-zinc-200 transition hover:border-violet-500/50 hover:bg-zinc-800 disabled:opacity-50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="min-h-[200px] flex-1 space-y-4 overflow-y-auto rounded-xl bg-zinc-950/50 p-3" role="log" aria-live="polite" aria-relevant="additions">
                  {active.messages.length === 0 ? (
                    <p className="text-sm text-zinc-500">Ask anything about this candidate. Answers use only the parsed resume.</p>
                  ) : null}
                  {active.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[95%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-[85%] ${
                          m.role === "user" ? "bg-violet-600 text-white" : "border border-zinc-700 bg-zinc-900 text-zinc-100"
                        }`}
                      >
                        {m.role === "assistant" && !m.content.trim() && active.chatLoading ? (
                          <div className="flex flex-col gap-2">
                            <WaveformBars active />
                            <span className="text-xs text-zinc-500">Generating grounded answer…</span>
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap">{m.content}</p>
                        )}
                        {m.role === "assistant" && m.content.trim().length > 0 ? (
                          <button
                            type="button"
                            onClick={() => flagAssistantMessage(active.id, m.id)}
                            className="mt-2 text-xs font-medium text-violet-400/90 hover:text-violet-300"
                          >
                            Flag for review
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>

                {active.chatError ? (
                  <div className="mt-2 rounded-lg border border-red-900/40 bg-red-950/30 px-3 py-2 text-sm text-red-200/90" role="alert">
                    {active.chatError}
                  </div>
                ) : null}

                <form onSubmit={onSubmitComposer} className="mt-4">
                  <label htmlFor="composer" className="sr-only">
                    Your question
                  </label>
                  <textarea
                    id="composer"
                    ref={composerRef}
                    rows={3}
                    placeholder="Type a question (Enter to send, Shift+Enter for newline)"
                    disabled={active.chatLoading || active.isParsing || !!active.parseError || !active.resumeText}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void sendMessage(active.id, composerRef.current?.value ?? "");
                        if (composerRef.current) composerRef.current.value = "";
                      }
                    }}
                    className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500/60 focus:outline-none focus:ring-1 focus:ring-violet-500/40 disabled:opacity-50"
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={active.chatLoading || active.isParsing || !!active.parseError || !active.resumeText}
                      className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Send
                    </button>
                  </div>
                </form>
              </div>

              <aside className="border-t border-zinc-800 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-200">Flagged insights</h3>
                  <button
                    type="button"
                    disabled={active.flags.length === 0}
                    onClick={() => exportFlags(active)}
                    className="text-xs font-medium text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                  >
                    Export JSON
                  </button>
                </div>
                <p className="mt-1 text-xs text-zinc-500">Stored in memory for this browser session only (see README).</p>
                {active.flags.length === 0 ? (
                  <p className="mt-3 text-sm text-zinc-600">No flags yet. Flag an assistant reply to save it here.</p>
                ) : (
                  <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
                    {active.flags.map((f) => (
                      <li key={f.id} className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs">
                        <p className="font-medium text-zinc-300">{f.questionPreview}</p>
                        <p className="mt-1 text-zinc-500">{f.answerPreview}</p>
                        <button
                          type="button"
                          onClick={() => removeFlag(active.id, f.id)}
                          className="mt-2 text-zinc-500 hover:text-red-400"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </aside>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
