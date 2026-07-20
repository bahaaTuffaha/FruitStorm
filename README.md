<div align="center">

<img src="src/assets/logo.svg" width="96" alt="Fruitstorm logo" />

# Fruitstorm

**AI-assisted brainstorming sessions**

Turn a single goal into branching phases of ideas — steer with clicks, refine with focus prompts, and finish with a polished report.

<br />

[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Express](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![OpenAI Compatible](https://img.shields.io/badge/LLM-OpenAI%20Compatible-412991?style=for-the-badge&logo=openai&logoColor=white)](#-llm-configuration)

<br />

[Quick Start](#-quick-start) ·
[Features](#-features) ·
[How It Works](#-how-it-works) ·
[Architecture](#-architecture) ·
[Full Docs](DOCUMENTATION.md)

</div>

---

## What is Fruitstorm?

Fruitstorm helps you brainstorm by turning a topic into iterative **phases** of short ideas called **fruits**.

1. Start with a goal.
2. The LLM generates a branch of 10 fruits — concise ideas with a **title** + **context** line.
3. You mark fruits as **more**, **exclude**, or **normal**.
4. Each new phase uses your selections to narrow and refine the ideas.
5. When you're ready, **Finalize** to get a full structured report.

Works with **local LLMs** (Ollama, LM Studio) and **remote** OpenAI-compatible providers. No accounts. No cloud storage. Everything stays in your browser.

---

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### Core Workflow
- **Multiple boards** — separate sessions for different topics
- **Zoomable canvas** — pan & zoom across all phases
- **Fruit actions** — `+` more · `○` keep · `×` exclude · ↻ regenerate
- **Next phase** — branch informed by every prior selection
- **Expand branch** — add more fruits to the latest phase
- **Finalize** — Markdown report with copy, PDF export, regenerate

</td>
<td width="50%" valign="top">

### Power Tools
- **Focuses** — persistent extra instructions under your objective
- **Drag & drop** — reorder fruits within a phase
- **Phase fork** — split a phase into a new board
- **Import / export** — save boards as JSON
- **Background jobs** — generations survive tab close & refresh
- **Light / dark theme** — manual toggle, persisted locally

</td>
</tr>
</table>

| Category | Highlights |
|----------|------------|
| **LLM** | Any OpenAI-compatible endpoint — Ollama, LM Studio, OpenAI, Groq, and more |
| **Resilience** | Friendly errors for connection issues, context limits, rate limits + per-phase retry |
| **Storage** | Boards, phases, fruits, focuses — all in `localStorage` |
| **UI** | Pure CSS + CSS variables — no heavy component libraries |

---

## 🚀 Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) 22+ (uses built-in `node:sqlite`)
- A running LLM server (e.g. [Ollama](https://ollama.com/) on `http://localhost:11434`)

### Run locally

```bash
git clone <your-repo-url>
cd fruitstorm
npm install
npm run dev
```

| Service | URL |
|---------|-----|
| **Frontend** (Vite) | http://localhost:5173 |
| **API + jobs** (Express) | http://localhost:3456 |

Open **http://localhost:5173**. On a **fresh install** you’ll be asked to **create the first admin** (Open WebUI–style) — choose your own username and password. No default credentials are shipped.

Optional headless bootstrap (Docker/K8s only): set **both** `ADMIN_USERNAME` and `ADMIN_PASSWORD` (password ≥ 8 chars). If either is missing, use the UI setup.

> **Note:** The API server is required for auth, board storage, and LLM generation. `npm run dev` starts Vite + Express via `concurrently`.

### Other scripts

```bash
npm run dev:fe    # Frontend only
npm run dev:be    # Background job server only
npm run build     # Production build (Vite → dist/)
npm start         # Serve UI + API from dist/ (production)
npm run preview   # Vite-only preview of the static build
npm run lint      # ESLint
```

### Docker

Production image serves the **built UI and the generation API** on a single port.

```bash
# Build & run
docker compose up --build -d

# Or without Compose
docker build -t fruitstorm .
docker run --rm -p 3456:3456 fruitstorm
```

Open **http://localhost:3456** and sign in.

| Env | Default | Meaning |
|-----|---------|---------|
| `PORT` | `3456` | Container listen port (host map with `-p`) |
| `HOST` | `0.0.0.0` | Bind address inside the container |
| `NODE_ENV` | `production` | Enables static file serving from `dist/` |
| `DATA_DIR` | `/app/data` | SQLite DB directory (compose mounts a volume here) |
| `ADMIN_USERNAME` | _(unset)_ | Optional headless admin — only with `ADMIN_PASSWORD` |
| `ADMIN_PASSWORD` | _(unset)_ | Optional headless admin — min 8 chars; no defaults |

**Local LLMs (Ollama / LM Studio) from Docker:** generation jobs run **inside the container**. Prefer `http://host.docker.internal:1234/v1` (compose includes `host-gateway`). The browser “Test connection” may still fail with that hostname — try a real phase generate, or use a LAN IP both browser and container can reach.

**Remote APIs:** the container needs outbound HTTPS for OpenAI-compatible providers during generation jobs.

---

## 🧠 How It Works

```mermaid
flowchart LR
    A["🎯 Set Objective"] --> B["🌿 Phase 1<br/>10 fruits"]
    B --> C{"Mark fruits<br/>+ ○ ×"}
    C --> D["➡ Next Phase"]
    D --> E["🔀 Refined branch"]
    E --> C
    E --> F["📄 Finalize Report"]
    F --> G["Copy · PDF · Regenerate"]
```

### Step-by-step

1. **Create** a new board and type your goal in the bottom bar → **Start**
2. **Review** the first branch of 10 fruits
3. **Click** fruits to cycle status: `+` (expand on this), `○` (keep), `×` (avoid similar)
4. **Add direction** in the prompt bar → **Next Phase** or **Send** (saved as a **Focus**)
5. **Expand** the current branch, **regenerate** individual fruits, or **drag** to reorder
6. **Fork** a phase, **move** fruits to the latest phase, or **delete** phases (except the first)
7. **Finalize Brainstorming** when you're happy with the direction

> **Tip:** Long-running generations continue on the companion server even if you close or refresh the tab. The UI resumes polling and applies results when you return.

See [DOCUMENTATION.md](DOCUMENTATION.md) for detailed guides on focuses, phases, LLM setup, and architecture.

---

## 🏗 Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser (Vite + React 19)"]
        UI["BoardView · PhaseColumn · FruitPill"]
        Hooks["useGeneration · useBoardActions · useBoards"]
        Store[("localStorage<br/>boards · phases · jobIds")]
    end

    subgraph Server["Companion Server (Express :3456)"]
        API["POST /api/generations"]
        Jobs[("In-memory jobs")]
    end

    subgraph LLM["OpenAI-Compatible Provider"]
        Local["Ollama · LM Studio"]
        Remote["OpenAI · Groq · …"]
    end

    UI --> Hooks
    Hooks --> Store
    Hooks -->|"submit job"| API
    Hooks -->|"poll status"| API
    API --> Jobs
    Jobs -->|"generateFruits · regenerate"| LLM
```

| Operation | Tracked by |
|-----------|------------|
| New phase | `Phase.jobId` |
| Expand branch | `Phase.expandJobId` |
| Fruit alternative | `Fruit.regenJobId` |

---

## ⚙️ LLM Configuration

Click the **⚙** gear icon in any board.

| Setting | Example |
|---------|---------|
| **Base URL** | `http://localhost:11434/v1` (Ollama) · `http://localhost:1234/v1` (LM Studio) |
| **Model** | `llama3.2` · `qwen2.5` · `gpt-4o-mini` |
| **API Key** | Leave empty for local models |

Presets included for Ollama, LM Studio, OpenAI, Groq, and more.

---

## 🛠 Tech Stack

| Layer | Tools |
|-------|-------|
| **Frontend** | Vite 8 · React 19 · TypeScript |
| **Backend** | Express 5 · tsx |
| **LLM** | `openai` package (OpenAI-compatible) |
| **Export** | `jspdf` for PDF reports |
| **Styling** | Pure CSS + CSS variables (light/dark) |

---

<div align="center">

**Storm ideas. Harvest insights.**

📖 [Full documentation →](DOCUMENTATION.md)

</div>