# DeepNoema Atoms Studio

An AI-Native **Multi-Agent App Builder** inspired by [Atoms](https://atoms.dev/), built with **Next.js 15 (App Router)**, **Gemini 3.1 Pro / 3.5 Flash**, **Neon PostgreSQL**, and a **zero-external-CDN in-browser React + TypeScript sandbox**.

Live Demo: `https://atoms.deepnoema.com`

## Core Capabilities

- **Zero-Friction Full-Stack Persistence**: No signup required; anonymous workspace sessions automatically persist projects, multi-turn timelines, immutable version snapshots, and generated app business data in Neon PostgreSQL.
- **SOP-Driven Multi-Agent Workflow (`Mike · Emma · Alex · QA`)**:
  - **Mike (Orchestrator)**: Hybrid rule + `gemini-3.5-flash-lite` intent router separating pure Q&A (`ask` — never mutates code), full builds (`build`), incremental edits (`edit`), Visual Editor surgical edits (`visual_edit`), and QA fixes (`fix_error`).
  - **Emma (PM & Architect)**: Generates structured product blueprints (feature checklist, design system, Cloud DB collections, file plan) with an optional **Human-in-the-Loop Plan Approval** gate persisted in PostgreSQL.
  - **Alex (Full-Stack Engineer)**: Streams multi-file React + TS + Tailwind applications via an XML-tag streaming protocol (`<thought>`, `<file>`, `<db_init>`, `<summary>`, `<suggestions>`) using `gemini-3.1-pro-preview` (or `gemini-3.5-flash`).
  - **QA (Sandbox Verifier)**: Captures compile-time (`sucrase`) and runtime (`ErrorBoundary` / `window.onerror`) errors and surfaces a transparent one-click **Auto-Fix** diagnostic bar.
- **Feature A — Visual Editor (Click-to-Edit)**:
  - Hover & select any element inside the live preview iframe with React Fiber component detection.
  - Supports **0ms instant literal copy editing** (no LLM round-trip) OR **AI-assisted surgical styling/logic editing** with component & DOM context.
- **Feature C — Mini Atoms Cloud DB & Atomic Publishing**:
  - Every generated app automatically receives `window.atomsDB` (`list / create / update / remove`) backed by real PostgreSQL (`app_records`).
  - Live **Cloud DB** workbench tab to inspect, delete, clear, or export records in real time.
  - **Atomic Publish (`/s/[slug]`)**: Publish a pinned snapshot to a clean standalone URL while continuing development safely on newer snapshots; supports custom slugs, version rollback, and one-click **Export Runnable Vite ZIP**.

## Architecture & Extensibility

- `src/lib/agents/registry.ts` — Declarative Agent Registry for plugging in new specialists (e.g., Bob/Architect, Sarah/SEO, or parallel Race Mode).
- `src/lib/llm/provider.ts` — Model-agnostic `LLMProvider` streaming interface (currently backed by native `@google/genai`, extensible to Claude/OpenAI/DeepSeek).
- `src/lib/sandbox/` — Decoupled `compiler.ts` (in-browser `sucrase` + local pre-bundled `public/sandbox/vendor.js` & `@tailwindcss/browser`) and `runtime-bridge.ts` (pluggable SDK/probe injection).

## Local Setup

```bash
npm install
cp .env.example .env.local
# Fill DATABASE_URL and GEMINI_API_KEY in .env.local

npm run db:push
npm run seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
