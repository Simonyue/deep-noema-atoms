# DeepNoema Atoms Studio

An AI-Native **Multi-Agent App Builder** inspired by [Atoms](https://atoms.dev/), powered by **Next.js 15 (App Router)**, **Gemini 3.1 Pro / 3.5 Flash**, **Vercel Firecracker Backend Execution Sandboxes (`@vercel/sandbox`)**, and **Neon PostgreSQL**.

Live Demo: `https://atoms.deepnoema.com`

## Core Capabilities

- **Real Backend Execution Sandbox (`@vercel/sandbox` Firecracker MicroVMs)**:
  - Each project forks an isolated Ubuntu Linux Firecracker microVM (`sin1` region) from a pre-warmed Vite 6 + React 19 + TypeScript + Tailwind CSS v4 base snapshot.
  - Writes multi-file project code to the real VM filesystem, installs any newly requested npm packages (`npm install`), executes real `npx vite build`, and streams live build stdout/stderr to the workspace.
  - Includes an interactive **`Terminal`** tab inside the workbench to inspect container build logs and execute live shell commands (`uname -a`, `ls -la`, `node -v`, `npx vite build`) directly inside the isolated Firecracker microVM.
- **SOP-Driven Multi-Agent Workflow (`Mike · Emma · Alex · QA`)**:
  - **Mike (Orchestrator)**: Hybrid rule + `gemini-3.5-flash-lite` intent router separating pure Q&A (`ask`), full builds (`build`), incremental edits (`edit`), Visual Editor surgical edits (`visual_edit`), and QA fixes (`fix_error`).
  - **Emma (PM & Architect)**: Generates structured product blueprints (features, design system, storage strategy, file plan) with an optional **Human-in-the-Loop Plan Approval** gate persisted in PostgreSQL.
  - **Alex (Full-Stack Engineer)**: Streams multi-file React + TS + Tailwind applications via an XML-tag streaming protocol (`gemini-3.1-pro-preview` / `gemini-3.5-flash`).
  - **QA (Sandbox Verifier)**: Captures real backend Vite build errors and frontend runtime exceptions with one-click **Alex Fix**.
- **Strict Storage Fidelity (`Local Storage` & Optional `Cloud DB`)**:
  - Preview and published apps are served from a stable same-origin HTTP endpoint (`/api/sandbox/[projectId]/render`), enabling genuine browser `window.localStorage` / `IndexedDB` persistence across full page refreshes.
  - Strictly honors user storage requirements (browser `localStorage` by default for personal/local apps; `window.atomsDB` backed by Neon Postgres only when cloud storage is requested).
  - Dual-mode **`Storage`** inspector panel (`Local Storage` + `Cloud DB`).
- **Visual Editor & Atomic Publishing**:
  - Click-to-edit inside live preview with React Fiber component detection (**0ms instant copy edit** + **AI surgical style/logic edit**).
  - Immutable version snapshots with one-click rollback, atomic publishing to standalone `/s/[slug]` URLs, and one-click **Export Runnable Vite ZIP**.

## Local Setup

```bash
npm install
cp .env.example .env.local
# Fill DATABASE_URL and GEMINI_API_KEY in .env.local
# Optional for local Firecracker sandbox: vercel link && vercel env pull

npm run db:push
npm run seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
