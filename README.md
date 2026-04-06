# Resume review — grounded AI chat (prototype)

Hiring teams upload a candidate PDF resume, ask multi-turn questions grounded in that document, use **AI-suggested questions** or **free text**, and **flag** assistant answers for later review in-session.

## Run locally

```bash
npm install
cp .env.example .env.local
# Add OPENAI_API_KEY to .env.local
npm run dev
```

Open [http://localhost:3000]

## Tech choices

| Topic       | Choice                                        | Why                                                                                                                                                                                                               |
| ----------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **LLM**     | **OpenAI** (`gpt-4o-mini` by default)         | Broad API support, JSON mode for structured outputs, streaming for responsive UX, and straightforward server-side integration from Next.js Route Handlers.                                                        |
| **Backend** | **Next.js Route Handlers only** (`app/api/*`) | No separate service to deploy; secrets stay on the server; PDF parsing stays in Node. Fits a self-contained prototype and keeps the “frontend is the product” focus while still doing AI correctly on the server. |
| **PDF**     | **`pdf-parse` (v2 `PDFParse`)**               | Server-side text extraction; works for typical text-based PDFs.                                                                                                                                                   |

## Architecture (RSC vs client)

- **`app/page.tsx`** — Server Component shell; no client hooks.
- **`components/resume-workspace.tsx`** — Client Component: session state (multi-resume tabs), upload, chat, flags, and all browser-only APIs.
- **API routes** — Node runtime for PDF + OpenAI; no secrets in the client bundle.

## LLM context structure

### Chat (`POST /api/chat`)

The model receives **one system message** that includes both **instructions** and the **full resume excerpt** (truncated if very long; see `lib/constants.ts`). User/assistant turns are **only the conversation text**—the resume is **not** repeated every turn (token efficiency, clearer separation).

**System message shape (conceptually):**

```text
[Grounding rules + instructions]

--- RESUME ---
[resume text, possibly truncated]
--- END RESUME ---
```

**Turn 3 example** (second user question — two prior Q&A pairs already happened):

```json
{
  "resumeText": "<same full resume string the client holds; server truncates for prompt>",
  "messages": [
    { "role": "user", "content": "What is their most recent role?" },
    { "role": "assistant", "content": "According to the resume, …" },
    { "role": "user", "content": "Any gaps in employment?" },
    { "role": "assistant", "content": "The resume shows …" },
    { "role": "user", "content": "Would they fit a senior frontend role?" }
  ]
}
```

The OpenAI `messages` array sent to the API is:

```json
[
  {
    "role": "system",
    "content": "<CHAT_SYSTEM_PROMPT + --- RESUME --- + text + --- END RESUME --->"
  },
  { "role": "user", "content": "What is their most recent role?" },
  { "role": "assistant", "content": "According to the resume, …" },
  { "role": "user", "content": "Any gaps in employment?" },
  { "role": "assistant", "content": "The resume shows …" },
  { "role": "user", "content": "Would they fit a senior frontend role?" }
]
```

Grounding is enforced by instructions + single pinned resume block in the system message. Temperature is kept low for chat (`0.3`).

### Suggested questions (`POST /api/suggestions`)

Separate call from chat. Inputs:

- `resumeText` (excerpt/truncated similarly)
- `conversationDigest` — optional plain-text digest of the last few turns (`lib/conversation-digest.ts`), so suggestions **evolve** as the thread deepens

Output: JSON object `{ "questions": string[4] }` via `response_format: { type: "json_object" }`, validated with Zod.

### Profile card (`POST /api/profile`)

Structured JSON (`fullName`, `headline`, `yearsExperienceEstimate`, `topSkills`) for the summary panel — same resume excerpt, separate small JSON call after parse.

## Suggested questions — behavior

| Event                              | What happens                                                                                                                                                            |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Resume parsed successfully**     | Triggers suggestion generation with **empty** conversation digest (resume-only questions).                                                                              |
| **Each completed assistant reply** | Suggestions **refresh** automatically with a digest of recent turns so chips stay relevant (e.g. after you ask about leadership, new chips may probe deeper).           |
| **Manual “Refresh ideas”**         | Same endpoint with current resume + current digest; shows loading state on the chip row while preserving prior chips until new ones replace them (stale-while-refresh). |
| **Old chips**                      | Replaced when the new request succeeds; on failure, previous chips remain and an error line appears.                                                                    |

The UI keeps suggestions **above** the composer so free typing is never blocked; chips are optional accelerators.

## Flagged insights — definition

- **Scope:** Per **session** (each uploaded PDF is a session in client state). Switching tabs switches sessions; flags are **not** shared across candidates.
- **Persistence:** **In-memory only** for this prototype (lost on refresh). Export downloads **JSON** for handoff to ATS/email.
- **What gets stored:** Question preview, answer preview, plus full question/answer text in the export payload.

## UI / async states

| Flow        | Loading                                           | Error                                       | Success                  |
| ----------- | ------------------------------------------------- | ------------------------------------------- | ------------------------ |
| PDF parse   | Skeleton + copy in left column                    | Inline error alert                          | Sections + page count    |
| Profile     | Summary card skeleton                             | Amber alert                                 | Filled card              |
| Suggestions | Four skeleton “pills”                             | Amber text; prior chips kept                | Four clickable chips     |
| Chat        | Streaming waveform + copy inside assistant bubble | Red banner; failed assistant bubble removed | Full reply + flag button |

Responses **stream** from `/api/chat` (plain text stream) so long answers feel responsive; the waveform follows an **ElevenLabs-style** horizontal bar motif during generation.

## Resume display limitations

- Text is extracted as **plain text**; complex multi-column or heavily graphical PDFs may come out **out of order** or with odd line breaks. Sections are inferred with **heuristics** (`lib/resume-format.ts`), not a human layout engine.
- **Image-only** (scanned) PDFs with no text layer return a **422** with a clear error.

## Scale considerations

| Concern            | If this grew (hundreds of resumes, long CVs)                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Token limits**   | Chunk resume + retrieval (embeddings) instead of one system block; or summarize once and store a canonical “resume KB” per candidate. |
| **Session memory** | Move chat + flags to a database keyed by `candidateId`; add pagination for message history.                                           |
| **PDF throughput** | Queue parse jobs (worker), cache extracted text by file hash, cap upload size server-side.                                            |
| **Cost**           | Cache suggestion sets per (resume hash, digest hash); batch profile extraction; use smaller models for classification-only steps.     |

## Explicit cut (one thing not built)

**Server-persisted accounts, teams, and audit trails.** The brief allowed a no-backend client-only approach; we still used API routes for secrets, but we did **not** add auth, multi-user storage, or compliance-grade logging. Adding that would require a database, identity, and explicit data retention policies—out of scope for this prototype.

## Assumptions (brief ambiguities)

| Ambiguity          | Resolution                                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| DOCX / images      | **PDF only** (stated in mandatory features).                                                                                     |
| Where flags live   | **Browser session state** + optional JSON export; README documents it.                                                           |
| Suggestion count   | **4** questions per generation for a dense but scannable row.                                                                    |
| “Refresh” timing   | After **each** completed reply (auto) plus **manual** refresh; documented above.                                                 |
| Hallucination risk | Mitigated by instructions + resume-in-system + low temperature; hiring decisions should still **verify** against the source PDF. |

## Project structure (high level)

- `app/api/parse-resume` — PDF → text + sections
- `app/api/profile` — structured summary JSON
- `app/api/suggestions` — contextual question chips
- `app/api/chat` — streaming grounded answers
- `components/resume-workspace.tsx` — main client UX
- `lib/prompts.ts`, `lib/schemas.ts` — prompts + Zod validation
