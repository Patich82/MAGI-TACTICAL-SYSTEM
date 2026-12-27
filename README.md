# NERV // MAGI Tactical System

**Version:** `1.0.0`

Tri-node AI deliberation console inspired by the NERV MAGI supercomputer (`MELCHIOR-1`, `BALTHASAR-2`, `CASPER-3`), featuring 2-phase consensus evaluation, multimodal document ingestion, real-time CrossRef & Semantic Scholar academic grounding, APA 7 citation auditing, and structured NERV report synthesis (PDF, DOCX, Markdown).

---

## Core Modules

1. **MAGI Core (`MAGI_CORE`)**
   - **2-Phase Deliberation Engine** streamed over Server-Sent Events (`/api/magi/deliberate`):
     - **Phase 0 (Optional):** Extracts scientific search queries and retrieves peer-reviewed evidence from CrossRef and Semantic Scholar (`[VERIFIED_EVIDENCE]`).
     - **Phase 1:** Independent evaluation by `BALTHASAR-2` (Mother / Operational Pragmatist), `CASPER-3` (Woman / Ethical & Human Strategist), and `MELCHIOR-1` (Scientist / Empirical Rigor).
     - **Phase 2:** Cross-node rebuttal and final binding vote (`ALL GREEN`, `RESTRICTED PASS`, `LOCKOUT`).
   - **Operator Override Panel:** Authorized manual state overrides (`AFFIRMATIVE`, `HOLD`, `NEGATIVE`, `AUTO`) for tactical simulation.
2. **Multimodal Data Ingest (`DATA_INGEST`)**
   - Supports `.pdf`, `.docx`, `.txt`, and `.md` up to **20 MB** per file, plus direct text/Markdown memos.
   - Extracts prose, Markdown tables, executive abstracts, and key topics into active MAGI deliberation memory.
3. **Academic Grounding & APA 7 Auditor (`ACADEMIC_GROUNDING`)**
   - Live literature search across **CrossRef** and **Semantic Scholar** with rate-limiting and retry protection.
   - Traffic-light citation verification (`VERIFIED`, `PARTIAL`, `UNVERIFIED`) to detect hallucinated references and auto-format APA 7 entries.
4. **Document Synthesis & Export (`DOC_SYNTHESIS`)**
   - Direct NERV Consensus Report export (**PDF** & **DOCX**).
   - Grounded document generator (`TACTICAL_BRIEFING`, `ACADEMIC_SYNTHESIS_APA7`, `EXECUTIVE_MEMORANDUM`, `RESEARCH_PROPOSAL`) with **PDF**, **DOCX**, and **Markdown** export.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons, `jspdf`, `docx`
- **Backend:** Express 4, TypeScript (`tsx`), `@google/genai`, `mammoth`
- **External APIs (Server-Side Only):** Google Gemini API, DeepSeek API *(optional)*, Moonshot/Kimi API *(optional)*, CrossRef API, Semantic Scholar API

---

## Environment Variables

Copy `.env.example` to `.env` for local development, or configure these as **server-side secrets** in your hosting platform (never expose with `VITE_`):

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | **Yes** | Google Gemini API key (primary engine, multimodal ingestion, synthesis, and automatic fallback). |
| `DEEPSEEK_API_KEY` | Optional | Routes `MELCHIOR-1` to DeepSeek (`deepseek-chat`). Falls back to Gemini if unset or unavailable. |
| `MOONSHOT_API_KEY` | Optional | Routes `CASPER-3` to Moonshot/Kimi (`moonshot-v1-8k`). Alias `KIMI_API_KEY` is also supported. |
| `MOONSHOT_BASE_URL` | Optional | Defaults to `https://api.moonshot.cn/v1`. Set to `https://api.moonshot.ai/v1` for international Moonshot keys. |
| `SEMANTIC_SCHOLAR_API_KEY` | Optional | Increases Semantic Scholar API rate limits. |
| `APP_URL` | Optional | Public deployment URL (injected automatically by Cloud Run / AI Studio). |

---

## Local Development & Build

Requires **Node.js 22+**.

```bash
# Install dependencies
npm install

# Run development server (Express + Vite HMR on http://localhost:3000)
npm run dev

# Type-check with TypeScript
npm run lint

# Build production frontend bundle
npm run build

# Run production server
NODE_ENV=production npm start
```

---

## Deployment

### Google Cloud Run (Recommended)

A multi-stage `Dockerfile` and `.dockerignore` are included for one-step Cloud Run deployment (port `8080`, non-root `node` user, native SSE streaming and 20 MB document uploads):

```bash
gcloud run deploy magi-tactical-system \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest
```

### Vercel

`vercel.json` is included for static SPA routing of `dist/`. Note that Vercel Serverless Functions enforce a 4.5 MB request body limit and do not run `server.ts` directly; for full SSE and 20 MB PDF support, deploy the backend container on **Google Cloud Run**.

---

## Security Notes

- All API keys are strictly server-side (`server.ts`, `server/gemini.ts`, `server/magiEngine.ts`, `server/academic.ts`).
- `.env*` files are excluded via `.gitignore` and `.dockerignore`.
- Health check endpoint: `GET /api/health`
