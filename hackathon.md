# Hackathon log

- **Project:** Second Brain
- **Event:** Build Break
- **What it does:** Proactive second-brain and memory workspace with smart note/URL capture, bidirectional related-note linking, and cited RAG chat.
- **Live app:** not deployed
- **Repo:** none
- **Frontend:** not deployed
- **Convex deployment:** not deployed
- **Components:** none
- **Partner stack:** convex, firecrawl, supermemory
- **Convex features:** schema, tables, indexes, full-text search, queries, mutations, actions, scheduled functions
- **Auth:** none
- **AI models:** gemini-helium
- **Started:** 2026-12-24T12:19:08Z
- **Last updated:** 2026-12-27T09:42:50Z

## Partner evidence

- **Convex:** schema tables, indexes, full-text search indexes (`search_notes`, `search_title`), queries, mutations, actions, `ctx.scheduler` background pipelines, and `ConvexHttpClient` workspace endpoints (`convex/schema.ts`, `convex/notes.ts`, `server.ts`, `package.json`)
- **Firecrawl:** scrapes captured URLs for markdown and structured JSON summaries/tags with a markdown-only retry fallback; optional and degrades cleanly when `FIRECRAWL_API_KEY` is unset (`convex/firecrawl.ts`, `server.ts`, `.env.example`)
- **Supermemory:** searches older notes before indexing new documents to prevent self-links and retrieves semantic matches for RAG chat; optional and degrades cleanly to `convex_fallback` when `SUPERMEMORY_API_KEY` is unset (`convex/supermemory.ts`, `convex/notes.ts`, `server.ts`, `.env.example`)

## Log

### 2026-12-24
Built the single-screen Second Brain workspace with smart capture (auto-detecting single URLs vs text notes, duplicate URL protection, locale-safe tag slugification, live search/kind/tag filtering, bidirectional related-note jumping, and cited RAG chat with clickable source cards). Added the Convex backend schema and scheduled Firecrawl/Supermemory pipeline alongside an instant interactive demo store and Express API proxy (`convex/schema.ts`, `convex/notes.ts`, `convex/firecrawl.ts`, `convex/supermemory.ts`, `convex/lib/text.ts`, `server.ts`, `src/App.tsx`, `src/components/`). Convex features: schema, tables, indexes, full-text search, queries, mutations, actions, scheduled functions. Note: Git is not initialized in this workspace yet, so timestamps reflect local file creation time rather than commit history.

### 2026-12-27
Added live `ConvexHttpClient` workspace routes and Supermemory search-before-index proxy endpoints with graceful fallback, and fixed production startup for Node 22 native TypeScript ESM (`node server.ts`) by using explicit `.ts` relative imports, reading `PORT`, and serving `dist/` directly in production or Cloud Run without loading Vite (`server.ts`, `src/App.tsx`). Convex features: queries, mutations, actions via `ConvexHttpClient`. Note: Git is not initialized in this workspace, so this entry uses local file timestamps rather than a commit SHA.
