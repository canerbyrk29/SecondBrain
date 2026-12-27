import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { ConvexHttpClient } from "convex/browser";
import { api } from "./convex/_generated/api.ts";
import {
  buildSummarySnippet,
  deriveTitleFromUrl,
  extractAutoTags,
  normalizeTags,
} from "./convex/lib/text.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function hasConfiguredEnv(key: string, placeholder?: string): boolean {
  const val = process.env[key]?.trim();
  if (!val) return false;
  if (placeholder && val === placeholder) return false;
  return true;
}

function getConvexUrl(): string | null {
  const raw = (process.env.VITE_CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL)?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function createConvexClient(): ConvexHttpClient | null {
  const url = getConvexUrl();
  if (!url) return null;
  return new ConvexHttpClient(url);
}

function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.toLocaleLowerCase("en-US").replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  // Block IPv4 private, loopback, and link-local / metadata ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  // Block IPv6 unique local / link-local
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) {
    return true;
  }
  return false;
}

function validatePublicHttpUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    if (isBlockedPrivateHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

interface RetrievedNotePayload {
  id: string;
  title: string;
  summary: string;
  content: string;
  tags: string[];
  sourceUrl?: string;
}

interface ConvexNoteRow {
  _id: string;
  title: string;
  content: string;
  summary: string;
  kind: "note" | "url";
  status: "ready" | "scraping" | "indexing" | "error";
  sourceUrl?: string;
  normalizedSourceUrl?: string;
  tags: string[];
  supermemoryId?: string;
  namespace: string;
  createdAt: number;
  relatedNotes?: Array<{
    targetNoteId: string;
    targetTitle: string;
    targetKind: "note" | "url";
    score: number;
    reason: string;
    origin: "supermemory" | "tag_overlap" | "manual";
  }>;
}

interface ConvexChatRow {
  _id: string;
  role: "user" | "assistant";
  content: string;
  citations: Array<{
    noteId: string;
    title: string;
    snippet: string;
    sourceUrl?: string;
  }>;
  answerMode?: "llm" | "extractive" | "empty";
  retrieval?: "supermemory" | "convex_fallback";
  namespace: string;
  createdAt: number;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "256kb" }));

  // 1. Runtime integration status (booleans only — never returns keys)
  app.get("/api/status", async (_req, res) => {
    const convexUrlConfigured = Boolean(getConvexUrl());
    const firecrawl = hasConfiguredEnv("FIRECRAWL_API_KEY");
    const supermemory = hasConfiguredEnv("SUPERMEMORY_API_KEY");
    const gemini = hasConfiguredEnv("GEMINI_API_KEY", "MY_GEMINI_API_KEY");

    let convexFunctionsReady = false;
    const client = createConvexClient();
    if (client) {
      try {
        await client.query(api.notes.listTags, {});
        convexFunctionsReady = true;
      } catch {
        convexFunctionsReady = false;
      }
    }

    const isLive = convexFunctionsReady || firecrawl || supermemory || gemini;

    res.json({
      mode: isLive ? "live" : "demo",
      integrations: {
        convex: convexUrlConfigured,
        convexFunctionsReady,
        firecrawl,
        supermemory,
        gemini,
      },
    });
  });

  // 1b. Live Convex Workspace Read/Write Routes (gracefully reports liveConvex: false if not deployed)
  app.get("/api/workspace", async (_req, res) => {
    const client = createConvexClient();
    if (!client) {
      res.json({ liveConvex: false });
      return;
    }

    try {
      const [rawNotes, rawChat] = (await Promise.all([
        client.query(api.notes.listNotes, { namespace: "default" }),
        client.query(api.notes.listChatMessages, { namespace: "default" }),
      ])) as [ConvexNoteRow[], ConvexChatRow[]];

      const notes = rawNotes.map((n) => ({
        id: String(n._id),
        title: n.title,
        content: n.content,
        summary: n.summary,
        kind: n.kind,
        status: n.status,
        sourceUrl: n.sourceUrl,
        normalizedSourceUrl: n.normalizedSourceUrl,
        tags: n.tags,
        supermemoryId: n.supermemoryId,
        namespace: n.namespace,
        createdAt: n.createdAt,
      }));

      const seenPairs = new Set<string>();
      const links: Array<{
        id: string;
        fromNoteId: string;
        toNoteId: string;
        score: number;
        reason: string;
        origin: "supermemory" | "tag_overlap" | "manual";
      }> = [];

      for (const n of rawNotes) {
        const fromId = String(n._id);
        for (const rel of n.relatedNotes ?? []) {
          const toId = String(rel.targetNoteId);
          if (fromId === toId) continue;
          const pairKey = [fromId, toId].sort().join("::");
          if (seenPairs.has(pairKey)) continue;
          seenPairs.add(pairKey);
          links.push({
            id: `cx-${pairKey}`,
            fromNoteId: fromId,
            toNoteId: toId,
            score: rel.score,
            reason: rel.reason,
            origin: rel.origin,
          });
        }
      }

      const chatMessages = rawChat.map((m) => ({
        id: String(m._id),
        role: m.role,
        content: m.content,
        citations: (m.citations ?? []).map((c) => ({
          noteId: String(c.noteId),
          title: c.title,
          snippet: c.snippet,
          sourceUrl: c.sourceUrl,
        })),
        answerMode: m.answerMode,
        retrieval: m.retrieval,
        namespace: m.namespace,
        createdAt: m.createdAt,
      }));

      res.json({ liveConvex: true, notes, links, chatMessages });
    } catch {
      res.json({ liveConvex: false });
    }
  });

  app.post("/api/workspace/capture", async (req, res) => {
    const client = createConvexClient();
    const input = typeof req.body?.input === "string" ? req.body.input.trim() : "";
    if (!input || input.length > 20000) {
      res.status(400).json({ error: "Input must be a non-empty string." });
      return;
    }
    if (!client) {
      res.json({ liveConvex: false });
      return;
    }
    try {
      const result = (await client.mutation(api.notes.captureNote, {
        input,
        namespace: "default",
      })) as { noteId: string; duplicate: boolean; kind: "note" | "url" };
      res.json({ liveConvex: true, ...result, noteId: String(result.noteId) });
    } catch {
      res.json({ liveConvex: false });
    }
  });

  app.delete("/api/workspace/notes/:id", async (req, res) => {
    const client = createConvexClient();
    const noteId = req.params.id?.trim();
    if (!noteId || noteId.length > 128) {
      res.status(400).json({ error: "Invalid note ID." });
      return;
    }
    if (!client) {
      res.json({ liveConvex: false });
      return;
    }
    try {
      const result = (await client.mutation(api.notes.deleteNote, {
        noteId,
      })) as { deleted: boolean };
      res.json({ liveConvex: true, ...result });
    } catch {
      res.json({ liveConvex: false });
    }
  });

  app.post("/api/workspace/ask", async (req, res) => {
    const client = createConvexClient();
    const question =
      typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (!question || question.length > 1000) {
      res.status(400).json({ error: "Question must be between 1 and 1000 characters." });
      return;
    }
    if (!client) {
      res.json({ liveConvex: false });
      return;
    }
    try {
      const result = await client.action(api.notes.askSecondBrain, {
        question,
        namespace: "default",
      });
      res.json({ liveConvex: true, result });
    } catch {
      res.json({ liveConvex: false });
    }
  });

  // 1c. Live Supermemory routes (Search-Before-Index + Semantic Search)
  app.post("/api/supermemory/index", async (req, res) => {
    const apiKey = process.env.SUPERMEMORY_API_KEY?.trim();
    if (!apiKey) {
      res.json({ available: false });
      return;
    }

    const noteId = typeof req.body?.noteId === "string" ? req.body.noteId.slice(0, 120) : "";
    const title = typeof req.body?.title === "string" ? req.body.title.slice(0, 300) : "";
    const summary = typeof req.body?.summary === "string" ? req.body.summary.slice(0, 600) : "";
    const content = typeof req.body?.content === "string" ? req.body.content.slice(0, 12000) : "";
    const kind = req.body?.kind === "url" ? "url" : "note";
    const sourceUrl = typeof req.body?.sourceUrl === "string" ? req.body.sourceUrl.slice(0, 500) : "";
    const namespace = typeof req.body?.namespace === "string" ? req.body.namespace.slice(0, 64) : "default";

    if (!noteId || !title) {
      res.status(400).json({ error: "noteId and title are required." });
      return;
    }

    const headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };

    const relatedHits: Array<{ targetNoteId: string; score: number; reason: string }> = [];

    // Step 1: Search older notes BEFORE adding the new document (prevents self-links)
    try {
      const searchRes = await fetch("https://api.supermemory.ai/v3/search", {
        method: "POST",
        headers,
        body: JSON.stringify({
          q: `${title}\n${summary}`.slice(0, 600),
          containerTags: [namespace],
          limit: 4,
        }),
      });
      if (searchRes.ok) {
        const data = (await searchRes.json()) as {
          results?: Array<{
            score?: number;
            metadata?: { noteId?: string };
          }>;
        };
        for (const hit of data.results ?? []) {
          const candidateId = hit.metadata?.noteId;
          if (!candidateId || candidateId === noteId) continue;
          const score = Number(Math.min(0.99, Math.max(0.5, hit.score ?? 0.72)).toFixed(2));
          relatedHits.push({
            targetNoteId: candidateId,
            score,
            reason: "Semantic similarity via Supermemory",
          });
        }
      }
    } catch {
      // Non-fatal: continue indexing
    }

    // Step 2: Add new document AFTER searching older notes
    let supermemoryId: string | undefined;
    try {
      const addRes = await fetch("https://api.supermemory.ai/v3/documents", {
        method: "POST",
        headers,
        body: JSON.stringify({
          content: `${title}\n\n${summary}\n\n${content}`.slice(0, 12000),
          containerTags: [namespace],
          metadata: {
            noteId,
            title,
            kind,
            sourceUrl,
          },
        }),
      });
      if (addRes.ok) {
        const added = (await addRes.json()) as { id?: string };
        supermemoryId = added.id;
      }
    } catch {
      supermemoryId = undefined;
    }

    res.json({
      available: true,
      supermemoryId,
      relatedHits: relatedHits.slice(0, 3),
    });
  });

  app.post("/api/supermemory/search", async (req, res) => {
    const apiKey = process.env.SUPERMEMORY_API_KEY?.trim();
    if (!apiKey) {
      res.json({ available: false, hits: [] });
      return;
    }

    const query = typeof req.body?.query === "string" ? req.body.query.trim().slice(0, 500) : "";
    const namespace = typeof req.body?.namespace === "string" ? req.body.namespace.slice(0, 64) : "default";
    const limit = Math.min(6, Math.max(1, Number(req.body?.limit ?? 4) || 4));

    if (!query) {
      res.status(400).json({ error: "Query is required." });
      return;
    }

    try {
      const searchRes = await fetch("https://api.supermemory.ai/v3/search", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          q: query,
          containerTags: [namespace],
          limit,
        }),
      });
      if (!searchRes.ok) {
        res.json({ available: false, hits: [] });
        return;
      }
      const data = (await searchRes.json()) as {
        results?: Array<{
          score?: number;
          metadata?: { noteId?: string };
        }>;
      };
      const hits = (data.results ?? [])
        .map((hit) => ({
          noteId: hit.metadata?.noteId ?? "",
          score: Number((hit.score ?? 0.7).toFixed(2)),
        }))
        .filter((h) => h.noteId.length > 0);

      res.json({ available: true, hits });
    } catch {
      res.json({ available: false, hits: [] });
    }
  });

  // 2. Cited RAG synthesis via Gemini Interactions API (graceful fallback if unconfigured)
  app.post("/api/chat", async (req, res) => {
    const rawQuestion = req.body?.question;
    const rawNotes = req.body?.retrievedNotes;
    const lang = req.body?.lang === "tr" ? "tr" : "en";

    if (typeof rawQuestion !== "string" || !rawQuestion.trim() || rawQuestion.length > 1000) {
      res.status(400).json({ error: "Question must be a non-empty string under 1000 characters." });
      return;
    }

    if (!Array.isArray(rawNotes) || rawNotes.length === 0) {
      res.json({ available: false, answerMode: "empty" });
      return;
    }

    const sanitizedNotes: RetrievedNotePayload[] = rawNotes
      .slice(0, 6)
      .filter((n): n is RetrievedNotePayload => Boolean(n && typeof n.title === "string"))
      .map((n) => ({
        id: String(n.id ?? "").slice(0, 120),
        title: String(n.title ?? "").slice(0, 200),
        summary: String(n.summary ?? "").slice(0, 500),
        content: String(n.content ?? "").slice(0, 1600),
        tags: Array.isArray(n.tags) ? n.tags.slice(0, 5).map(String) : [],
        sourceUrl: typeof n.sourceUrl === "string" ? n.sourceUrl.slice(0, 500) : undefined,
      }));

    if (sanitizedNotes.length === 0) {
      res.json({ available: false, answerMode: "empty" });
      return;
    }

    if (!hasConfiguredEnv("GEMINI_API_KEY", "MY_GEMINI_API_KEY")) {
      res.json({ available: false, answerMode: "extractive" });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });

      const contextBlock = sanitizedNotes
        .map(
          (n, idx) =>
            `[${idx + 1}] Title: ${n.title}\nTags: ${n.tags.join(", ")}\nSummary: ${n.summary}\nContent: ${n.content}`
        )
        .join("\n\n---\n\n");

      const languageHint =
        lang === "tr"
          ? "Reply concisely in Turkish unless the user asked in English."
          : "Reply concisely in the same language as the user's question.";

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          `You are Second Brain, a strict cited RAG memory assistant. Answer ONLY using facts explicitly present in the provided retrieved notes. Cite sources inline as [1], [2], etc. Never invent information not supported by the notes. Keep answers crisp (2-4 sentences). ${languageHint}`,
        input: `Question: ${rawQuestion.trim()}\n\nRetrieved Notes:\n${contextBlock}`,
        generation_config: { thinking_level: "low" },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.json({ available: false, answerMode: "extractive" });
        return;
      }

      res.json({ available: true, answer, answerMode: "llm" });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Gemini synthesis unavailable";
      res.status(502).json({
        available: false,
        answerMode: "extractive",
        error: message,
      });
    }
  });

  // 3. Firecrawl scrape proxy (degrades cleanly when FIRECRAWL_API_KEY is unset)
  app.post("/api/scrape", async (req, res) => {
    const safeUrl = validatePublicHttpUrl(req.body?.url);
    if (!safeUrl) {
      res.status(400).json({ error: "Please provide a valid public http(s) URL." });
      return;
    }

    const firecrawlKey = process.env.FIRECRAWL_API_KEY?.trim();
    if (!firecrawlKey) {
      res.json({ available: false, mode: "demo" });
      return;
    }

    const endpoint = "https://api.firecrawl.dev/v1/scrape";
    const headers = {
      Authorization: `Bearer ${firecrawlKey}`,
      "Content-Type": "application/json",
    };

    try {
      interface FirecrawlScrapeData {
        markdown?: string;
        metadata?: { title?: string; description?: string };
        json?: { title?: string; summary?: string; tags?: string[] };
      }
      interface FirecrawlApiBody {
        success?: boolean;
        data?: FirecrawlScrapeData;
      }

      let data: FirecrawlScrapeData | null = null;

      const primaryRes = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          url: safeUrl,
          formats: ["markdown", "json"],
          onlyMainContent: true,
          jsonOptions: {
            prompt:
              "Extract a concise page title, a 2-sentence summary, and up to 3 lowercase English topic tags.",
            schema: {
              type: "object",
              properties: {
                title: { type: "string" },
                summary: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
              },
              required: ["title", "summary", "tags"],
            },
          },
        }),
      });

      if (primaryRes.ok) {
        const body = (await primaryRes.json()) as FirecrawlApiBody;
        if (body.success && body.data) data = body.data;
      }

      // Markdown-only retry fallback if JSON extraction failed
      if (!data?.markdown) {
        const fallbackRes = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            url: safeUrl,
            formats: ["markdown"],
            onlyMainContent: true,
          }),
        });
        if (fallbackRes.ok) {
          const body = (await fallbackRes.json()) as FirecrawlApiBody;
          if (body.success && body.data) data = body.data;
        }
      }

      if (!data) {
        res.status(502).json({ available: false, error: "Firecrawl scrape returned no content." });
        return;
      }

      const markdown = (data.markdown ?? safeUrl).slice(0, 12000);
      const title =
        data.json?.title?.trim() ||
        data.metadata?.title?.trim() ||
        deriveTitleFromUrl(safeUrl);
      const summary =
        data.json?.summary?.trim() ||
        data.metadata?.description?.trim() ||
        buildSummarySnippet(markdown, 240);
      const tags =
        data.json?.tags && data.json.tags.length > 0
          ? normalizeTags(data.json.tags, 3)
          : extractAutoTags(`${title} ${summary} ${markdown.slice(0, 800)}`, 3);

      res.json({ available: true, title, content: markdown, summary, tags });
    } catch {
      res.status(502).json({ available: false, error: "Firecrawl request failed." });
    }
  });

  const distPath = path.resolve(__dirname, "dist");
  const distIndexPath = path.join(distPath, "index.html");
  const hasBuiltDist = fs.existsSync(distIndexPath);
  const useStaticDist =
    hasBuiltDist &&
    (process.env.NODE_ENV === "production" ||
      (process.env.NODE_ENV !== "development" && Boolean(process.env.K_SERVICE)));

  if (useStaticDist) {
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(distIndexPath);
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Second Brain server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
