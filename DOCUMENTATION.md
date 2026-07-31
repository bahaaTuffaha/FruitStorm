# Fruitstorm

An AI-assisted brainstorming tool built with Vite + React + TypeScript.

## What it is

Fruitstorm helps you brainstorm by turning a topic into short ideas called **fruits**, with two board modes:

### Guided phases (classic)

- You start with a goal.
- The LLM generates branches of fruits (concise ideas with title + context line).
- You mark fruits as **more**, **exclude**, or **normal**.
- Each new phase uses your selections to narrow and refine the ideas.
- Eventually you can **Finalize** to get a full structured report.

### Open explore

- Same fruit cards and mark actions (**more** / **normal** / **exclude**), but marks are **personal notes only** — they do not steer generation.
- Ideas appear in a **responsive grid**.
- **Generate more** always requests **new unique** ideas (existing titles are sent as a do-not-repeat list).

It supports both local LLMs (Ollama, LM Studio, etc.) and remote OpenAI-compatible providers.

## Accounts & storage

- Data is stored in a **SQLite database** on the server (`DATA_DIR`, default `./data/fruitstorm.db`).
- Users sign in with username/password. Sessions use an **HttpOnly cookie**.
- Roles: **admin** and **user**. Admins can create, update, demote/promote, and delete users.
- Each account has its own boards and LLM settings.
- **First-time setup** (Open WebUI pattern): if the DB has no users, the UI requires creating the **first admin** (username + strong password + confirm). Nothing is pre-seeded with default credentials.
- **Optional headless admin**: set **both** `ADMIN_USERNAME` and `ADMIN_PASSWORD` (password ≥ 8). If either is missing, setup stays in the UI.

## Key Features

- **Accounts** – Login, per-user boards, admin user management.
- **Board modes** – Guided phases or Open explore when creating a board.
- **Multiple Boards** – Create and switch between different brainstorming sessions.
- **Zoomable Canvas** – Pan and zoom the entire set of phases (mouse wheel + drag).
- **Fruits** – Each idea has a short **title** + one line of **context**.
- **Fruit Actions**:
  - `+` → Mark as "more" (LLM should expand on it in Guided phases)
  - `○` → Normal / keep
  - `×` → Exclude (LLM should avoid similar ideas in Guided phases)
  - `⧉` → Open a **deep-dive detail card** (branched, draggable) with longer text
  - Circular arrow → Regenerate an alternative for that fruit
- **Fruit deep-dive card** – Connected on the canvas from the parent fruit; **Regenerate** rewrites the expansion; **Continue generating** appends more text; **Delete** removes the deep-dive (text and card) from the fruit. Body is editable (saves on blur).
- **Drag & Drop** – Reorder fruits within a phase. Visual drop indicators appear while dragging.
- **Next Phase** – Generate the next branch informed by all your previous selections.
- **Expand Branch** – Add more fruits to the current (latest) phase.
- **Focuses** – Persistent additional instructions you type. They appear under the main Objective and are included in every LLM call. Each has an × to remove. "What next?" suggests additional focus ideas.
- **Phase Management** – Delete phases (except the first), fork a phase into a new board, or move a fruit to the latest phase.
- **Finalize Brainstorming** – When you're happy, generate a full professional Markdown report. Includes:
  - Copy to clipboard
  - Export as PDF
  - Regenerate button
- **Loading States** – Clear spinners and "Generating..." states while waiting for the LLM, including per-phase indicators when expanding.
- **Error Handling** – Friendly messages for connection issues, context length limits, bad models, rate limits, etc. + per-phase Retry button.
- **Manual Theme** – Toggle between light and dark mode (persisted).
- **LLM Settings** – Configure any OpenAI-compatible endpoint (local or remote) with presets.
- **Import / Export** – Save or load boards as JSON.

## How to Run

```bash
npm install
npm run dev
```

This starts both the frontend (Vite on http://localhost:5173) and the background job server (Express on :3456).

Open http://localhost:5173 and create a board.

**Note**: The companion server is required for all LLM generation (new phases, expand, and fruit alternatives). The single `npm run dev` command handles both.

## How to Use

1. Create a new board.
2. Type your main goal/topic in the bottom bar and press **Start** (or Enter).
3. The LLM generates the first branch (10 fruits).
4. Click fruits to mark them `+` (more), `○` (normal), or `×` (exclude).
5. Optionally type extra direction in the bar and click **Next Phase** or **Send**.
   - Your typed text is automatically saved as a **Focus** under the main objective.
6. Use **Expand current branch** to add more ideas to the latest phase (results survive refresh).
7. Regenerate any single fruit with the circular arrow.
8. You can fork a phase into a new board, reorder fruits (drag & drop), or move a fruit to the latest phase (➡ button).
9. When ready, click **Finalize Brainstorming** to get a full report.

**Tip**: Long-running generations (new phases, expand, fruit alternatives) continue on the companion server even if you close or refresh the tab. The UI will resume polling and apply results when you return.

### Focuses (Additional Prompts)

Any text you type in the bottom bar when generating a new phase is automatically saved as a **Focus**. These appear directly under the main Objective and are sent to the LLM on every generation. You can remove them individually with the × button.

### Phases & Preferences

- Your `more` / `exclude` selections across **all** previous phases are collected and sent every time.
- Changing the status of a fruit in an older phase immediately affects future generations.
- The first phase has a disabled X button (you cannot delete the foundation).

## LLM Configuration

Click the ⚙︎ gear icon in any board.

- **Presets** for Ollama, LM Studio, OpenAI, Groq, etc.
- **Base URL** – Use `http://localhost:11434/v1` for Ollama, `http://localhost:1234/v1` for LM Studio, etc.
- **Model name** – e.g. `llama3.2`, `qwen2.5`, `gpt-4o-mini`
- **API Key** – Usually leave empty for local models.

The app uses the official `openai` npm package and works with any OpenAI-compatible server.

**Tip**: For local models make sure the server is running and (if needed) CORS is enabled.

## Background Generations

Long-running LLM requests are offloaded to a small companion server process so they survive closing the tab or refreshing the page:

- New phases (initial prompt + Next Phase)
- Per-fruit "alternative" regeneration
- Expand current branch

The server returns a `jobId` immediately. The frontend polls for completion and resumes automatically on reload if a job is still pending (via `jobId` / `expandJobId` / `regenJobId` stored on phases and fruits).

- Jobs continue on the server even if you close the browser.
- On return, the UI shows the pending state or applies the finished results.
- All three operations use the same `/api/generations` endpoint (in-memory on the server).

Run with a single command: `npm run dev` starts both the Vite frontend and the Express background job server (via concurrently + Vite proxy).

## Data Storage

- **Users, boards, and LLM settings** live in SQLite (`DATA_DIR/fruitstorm.db`).
- Board payloads (phases, fruits, focuses, objective, mode, positions) are stored as JSON per board, scoped to the owning user.
- Background generation jobs remain **in-memory** on the server process. If the process restarts, in-flight jobs are lost (retry from the UI). Pending `jobId` fields on boards may still be present after reload until cleaned up by a new generation.
- Mount a volume on `DATA_DIR` in Docker so accounts/boards survive container rebuilds.

## Architecture Notes

- **SQLite + auth** (`server/db.ts`, `server/routes/*`) — users/sessions/boards; session cookie; admin user CRUD.
- **Background job server** (`server/index.ts`) — Express API. Long-running work (phase generation, expand, fruit alternatives) via `POST /api/generations` (auth required). Returns immediately with a `jobId`; frontend polls for `completed` / `failed`.
- **Resume on reload** — pending jobs are tracked on `Phase` (`jobId`, `expandJobId`) and `Fruit` (`regenJobId`). On mount the UI automatically restarts polling.
- **`src/services/llm/`** (split modules) — `client.ts`, `generation.ts`, `reports.ts`, `prompts.ts`, `parsers.ts`, `errors.ts`, `tokens.ts`, `connection.ts`. Shared between browser (settings tests, final report) and server.
- **`src/hooks/useGeneration.ts`** — central hook for phase generation jobs, fruit regeneration, polling, and resume logic.
- **`src/hooks/useFruitDetail.ts`** — fruit deep-dive expand / regenerate / continue jobs + polling (reuses `/api/generations` with `task: 'fruit-detail'`).
- **`FruitDetailBox`** — draggable detail card UI; placement integrated in `PhaseGraph` (guided) and explore canvas.
- Expand uses dedicated polling + `expandJobId` (in `BoardView`) so it also survives refresh.
- **`src/hooks/useBoardActions.ts`** — extracted mutations (update status, reorder, move, fork, etc.).
- **Drag & drop** — visual drop targets (before/after indicators) while holding a fruit.
- **Theme** — manual light/dark toggle (no `prefers-color-scheme`); persisted via class + localStorage.
- Emphasis on clean, minimal code, refs to avoid stale closures in pollers, and reliable async state management.

## Tips

- Mark fruits early – they have the biggest effect on direction.
- Use Focuses for big shifts ("only consider electric convertibles").
- Use fruit states for fine steering.
- You can edit the main Objective at any time.
- The canvas is fully zoomable and pannable.

## Tech Stack

- Vite + React 19 + TypeScript
- `openai` package (for LLM calls)
- `jspdf` (for PDF export)
- Pure CSS + CSS variables (no heavy UI libraries)

---

### Theme

Manual light/dark toggle (header button) using CSS custom properties. A cohesive modern palette is applied for both modes.

### Development

- `npm install && npm run dev` — starts everything (Vite + Express background server via concurrently + proxy to `/api`).
- Separate scripts: `npm run dev:fe` and `npm run dev:be`.
- Vite proxies `/api` requests to the companion server on port 3456.
