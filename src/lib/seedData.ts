import type {
  AnswerMode,
  LinkOrigin,
  NoteKind,
  NoteStatus,
  RetrievalMethod,
} from "../../convex/lib/text";

export interface NoteRecord {
  id: string;
  title: string;
  content: string;
  summary: string;
  kind: NoteKind;
  status: NoteStatus;
  sourceUrl?: string;
  normalizedSourceUrl?: string;
  tags: string[];
  supermemoryId?: string;
  namespace: string;
  createdAt: number;
}

export interface TagRecord {
  slug: string;
  label: string;
  noteCount: number;
}

export interface RelatedLinkRecord {
  id: string;
  fromNoteId: string;
  toNoteId: string;
  score: number;
  reason: string;
  origin: LinkOrigin;
}

export interface CitationRecord {
  noteId: string;
  title: string;
  snippet: string;
  sourceUrl?: string;
}

export interface ChatMessageRecord {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: CitationRecord[];
  answerMode?: AnswerMode;
  retrieval?: RetrievalMethod;
  namespace: string;
  createdAt: number;
}

const BASE_TIME = Date.parse("2026-12-23T14:30:00Z");

export const SEED_NOTES: NoteRecord[] = [
  {
    id: "note-agent-memory",
    title: "AI Agent Memory Loops & Search-Before-Index Pattern",
    summary:
      "Always query Supermemory for semantically similar older notes before indexing a freshly captured note so self-links are structurally impossible.",
    content:
      "When building proactive AI agents with long-term memory, the ordering of semantic indexing matters. Before calling Supermemory to add a new document, run a similarity search against the existing namespace first. That way every returned hit is guaranteed to be an older note, preventing self-referential links while surfacing cross-topic connections alongside deterministic tag_overlap edges.",
    kind: "note",
    status: "ready",
    tags: ["ai-agents", "supermemory", "rag"],
    supermemoryId: "sm_doc_91a8f2",
    namespace: "default",
    createdAt: BASE_TIME + 1000 * 60 * 180,
  },
  {
    id: "note-convex-search",
    title: "Convex Reactive Schema & Full-Text Search Fallback",
    summary:
      "Convex tables pair reactive queries with search_title and search_notes indexes plus ctx.scheduler background pipelines for zero-latency note capture.",
    content:
      "Convex supports defining dedicated full-text search indexes directly on schema tables using .searchIndex('search_notes', { searchField: 'content', filterFields: ['namespace', 'kind'] }) and .searchIndex('search_title', ...). Mutations persist captured notes immediately and schedule background scraping or indexing actions via ctx.scheduler.runAfter(0, ...). When external semantic search keys are unset, Convex full-text search provides a reliable convex_fallback retrieval layer.",
    kind: "url",
    status: "ready",
    sourceUrl: "https://docs.convex.dev/search/text-search",
    normalizedSourceUrl: "https://docs.convex.dev/search/text-search",
    tags: ["convex", "full-text-search", "architecture"],
    supermemoryId: "sm_doc_74c1e0",
    namespace: "default",
    createdAt: BASE_TIME + 1000 * 60 * 110,
  },
  {
    id: "note-cited-rag",
    title: "Cited RAG Architecture: Grounded Extractive vs LLM Synthesis",
    summary:
      "Strict RAG assistants separate retrieval from synthesis, degrade cleanly from llm to extractive passages when API keys are absent, and report empty when nothing matches.",
    content:
      "A trustworthy Second Brain chat must never fabricate answers beyond retrieved memory. Track both retrieval provenance (supermemory vs convex_fallback) and answerMode (llm, extractive, or empty) on every persisted assistant turn. Attach clickable Source Cards containing the exact noteId, title, relevant snippet, and optional sourceUrl so users can jump straight to the underlying note or original article.",
    kind: "note",
    status: "ready",
    tags: ["rag", "citations", "ai-agents"],
    supermemoryId: "sm_doc_52b0d9",
    namespace: "default",
    createdAt: BASE_TIME + 1000 * 60 * 55,
  },
  {
    id: "note-firecrawl-pipeline",
    title: "Firecrawl Markdown & Structured JSON Extraction Resilience",
    summary:
      "Scrape captured URLs with Firecrawl for clean markdown, concise summaries, and 3 normalized tags—falling back to markdown-only retry if structured JSON extraction fails.",
    content:
      "Firecrawl converts arbitrary web articles and documentation pages into clean LLM-ready markdown while extracting structured JSON fields (title, summary, tags). To stay resilient on unusual DOM layouts, run a markdown-only retry fallback whenever JSON extraction fails, then normalize every tag using English locale-safe lowercasing so uppercase 'I' in 'AI' never breaks into dotless 'ı'.",
    kind: "url",
    status: "ready",
    sourceUrl: "https://docs.firecrawl.dev/features/scrape",
    normalizedSourceUrl: "https://docs.firecrawl.dev/features/scrape",
    tags: ["firecrawl", "markdown", "rag"],
    supermemoryId: "sm_doc_31f9a4",
    namespace: "default",
    createdAt: BASE_TIME,
  },
];

export const SEED_LINKS: RelatedLinkRecord[] = [
  {
    id: "link-1",
    fromNoteId: "note-agent-memory",
    toNoteId: "note-cited-rag",
    score: 0.91,
    reason: "Semantic similarity: grounded agent retrieval & memory",
    origin: "supermemory",
  },
  {
    id: "link-2",
    fromNoteId: "note-agent-memory",
    toNoteId: "note-firecrawl-pipeline",
    score: 0.72,
    reason: "Shared tags: #rag",
    origin: "tag_overlap",
  },
  {
    id: "link-3",
    fromNoteId: "note-convex-search",
    toNoteId: "note-cited-rag",
    score: 0.84,
    reason: "Semantic similarity: fallback retrieval pipeline",
    origin: "supermemory",
  },
  {
    id: "link-4",
    fromNoteId: "note-cited-rag",
    toNoteId: "note-firecrawl-pipeline",
    score: 0.68,
    reason: "Shared tags: #rag",
    origin: "tag_overlap",
  },
  {
    id: "link-5",
    fromNoteId: "note-convex-search",
    toNoteId: "note-firecrawl-pipeline",
    score: 0.79,
    reason: "Curated architecture link: scheduled URL ingestion",
    origin: "manual",
  },
];

export const SEED_CHAT_MESSAGES: ChatMessageRecord[] = [];
