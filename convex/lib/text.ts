export type NoteKind = "note" | "url";
export type NoteStatus = "ready" | "scraping" | "indexing" | "error";
export type LinkOrigin = "supermemory" | "tag_overlap" | "manual";
export type AnswerMode = "llm" | "extractive" | "empty";
export type RetrievalMethod = "supermemory" | "convex_fallback";

const STOP_WORDS = new Set([
  // English stopwords
  "the", "and", "for", "with", "that", "this", "from", "into", "over", "under",
  "about", "have", "has", "had", "were", "been", "being", "will", "would",
  "should", "could", "their", "there", "where", "when", "what", "which", "while",
  "your", "more", "most", "some", "such", "only", "also", "than", "then", "them",
  "they", "just", "like", "make", "made", "using", "used", "uses", "does", "done",
  "how", "why", "who", "are", "was", "not", "but", "can", "all", "any", "our",
  "out", "you", "its", "via", "per", "new", "one", "two", "very", "each", "keep",
  "http", "https", "www", "com", "org", "net", "dev", "html", "index", "docs",
  // Turkish stopwords
  "bir", "veya", "icin", "ile", "olan", "olarak", "daha", "gibi", "kadar",
  "sonra", "once", "ancak", "fakat", "ama", "hem", "ise", "icin", "nasil",
  "neden", "nedir", "hangi", "bunu", "bunun", "sadece", "uzerinde", "notlar",
]);

const KNOWN_ACRONYMS = new Map<string, string>([
  ["ai", "AI"],
  ["rag", "RAG"],
  ["llm", "LLM"],
  ["api", "API"],
  ["mcp", "MCP"],
  ["sdk", "SDK"],
  ["url", "URL"],
  ["sql", "SQL"],
  ["ui", "UI"],
  ["ux", "UX"],
  ["ts", "TS"],
  ["db", "DB"],
]);

/**
 * Locale-safe English lowercasing so uppercase "I" in tags like "AI" or "API"
 * never turns into Turkish dotless "ı".
 */
export function localeSafeLower(input: string): string {
  return input
    .replace(/İ/g, "I")
    .replace(/I/g, "i")
    .toLocaleLowerCase("en-US");
}

/**
 * Normalizes a tag label into a clean ASCII/Unicode-safe kebab-case slug.
 * Always maps "AI" -> "ai", "API Integration" -> "api-integration", "İlişki" -> "iliski".
 */
export function normalizeTagSlug(raw: string): string {
  const folded = localeSafeLower(raw.trim())
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");

  return folded
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

/**
 * Formats a normalized tag slug into a crisp human display label.
 */
export function formatTagLabel(slug: string): string {
  const normalized = normalizeTagSlug(slug);
  if (!normalized) return "";
  return normalized
    .split("-")
    .map((part) => {
      const acronym = KNOWN_ACRONYMS.get(part);
      if (acronym) return acronym;
      return part.charAt(0).toLocaleUpperCase("en-US") + part.slice(1);
    })
    .join(" ");
}

/**
 * Deduplicates and normalizes a tag array, capped at maxTags (default 3).
 */
export function normalizeTags(tags: string[], maxTags = 3): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const slug = normalizeTagSlug(tag);
    if (!slug || slug.length < 2 || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= maxTags) break;
  }
  return out;
}

/**
 * Returns a validated http/https URL if and only if the trimmed input is strictly
 * a single URL with no surrounding prose or whitespace.
 */
export function parseSingleUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates any URL for safe rendering in href attributes (http/https only).
 */
export function isSafeExternalUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Normalizes a URL for duplicate comparison (ignores trailing slash & hash).
 */
export function normalizeUrlForMatch(url: string): string {
  try {
    const parsed = new URL(url.trim());
    const host = localeSafeLower(parsed.host);
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    const search = parsed.search;
    return `${parsed.protocol}//${host}${pathname}${search}`;
  } catch {
    return localeSafeLower(url.trim()).replace(/\/+$/, "");
  }
}

/**
 * Tokenizes text into locale-safe searchable keywords.
 */
export function tokenizeText(text: string): string[] {
  const folded = localeSafeLower(text)
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");

  return folded
    .split(/[^a-z0-9]+/)
    .filter((token) => {
      if (token.length < 2) return false;
      if (token.length === 2 && !KNOWN_ACRONYMS.has(token)) return false;
      if (/^\d+$/.test(token)) return false;
      return !STOP_WORDS.has(token);
    });
}

const DOMAIN_KEYPHRASES: Array<{ pattern: RegExp; slug: string }> = [
  { pattern: /\bai agents?\b/i, slug: "ai-agents" },
  { pattern: /\bsecond brain\b/i, slug: "second-brain" },
  { pattern: /\bfull[- ]?text search\b/i, slug: "full-text-search" },
  { pattern: /\bvector search\b/i, slug: "vector-search" },
  { pattern: /\bknowledge graph\b/i, slug: "knowledge-graph" },
  { pattern: /\bsupermemory\b/i, slug: "supermemory" },
  { pattern: /\bfirecrawl\b/i, slug: "firecrawl" },
  { pattern: /\bconvex\b/i, slug: "convex" },
  { pattern: /\brag\b/i, slug: "rag" },
  { pattern: /\bllm\b/i, slug: "llm" },
  { pattern: /\bembeddings?\b/i, slug: "embeddings" },
  { pattern: /\bmarkdown\b/i, slug: "markdown" },
  { pattern: /\bscraping\b/i, slug: "scraping" },
  { pattern: /\bretrieval\b/i, slug: "retrieval" },
  { pattern: /\bmemory\b/i, slug: "memory" },
  { pattern: /\bcitations?\b/i, slug: "citations" },
  { pattern: /\barchitecture\b/i, slug: "architecture" },
  { pattern: /\btypescript\b/i, slug: "typescript" },
  { pattern: /\bnextjs|next\.js\b/i, slug: "nextjs" },
  { pattern: /\bai\b/i, slug: "ai" },
];

/**
 * Extracts up to 3 normalized keyword tags from freeform text or URL content.
 */
export function extractAutoTags(text: string, maxTags = 3): string[] {
  const candidates: string[] = [];

  // 1. Honor explicit #hashtags first if the user typed them
  const hashtagMatches = text.match(/#([A-Za-z0-9_\-İıĞğÜüŞşÖöÇç]+)/g) ?? [];
  for (const raw of hashtagMatches) {
    const slug = normalizeTagSlug(raw.slice(1));
    if (slug && !candidates.includes(slug)) {
      candidates.push(slug);
    }
  }

  // 2. Check high-signal domain phrases
  for (const { pattern, slug } of DOMAIN_KEYPHRASES) {
    if (candidates.length >= maxTags) break;
    if (pattern.test(text) && !candidates.includes(slug)) {
      candidates.push(slug);
    }
  }

  // 3. Frequency-ranked keywords from remaining text
  if (candidates.length < maxTags) {
    const counts = new Map<string, number>();
    for (const token of tokenizeText(text)) {
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
      .map(([word]) => normalizeTagSlug(word));

    for (const slug of ranked) {
      if (candidates.length >= maxTags) break;
      if (slug && !candidates.includes(slug)) {
        candidates.push(slug);
      }
    }
  }

  if (candidates.length === 0) {
    return ["general"];
  }

  return normalizeTags(candidates, maxTags);
}

/**
 * Derives a concise note title from freeform text.
 */
export function deriveTitleFromText(content: string): string {
  const cleaned = content.trim();
  const firstLine = cleaned.split(/\r?\n/)[0]?.trim() ?? cleaned;
  const withoutHashes = firstLine.replace(/^#+\s*/, "").trim();
  if (withoutHashes.length <= 72) {
    return withoutHashes || "Untitled Note";
  }
  const sentenceMatch = withoutHashes.match(/^(.{18,72}?)[.!?](\s|$)/);
  if (sentenceMatch) {
    return sentenceMatch[1].trim();
  }
  return `${withoutHashes.slice(0, 69).trim()}…`;
}

/**
 * Derives a readable initial title from a URL before scraping completes.
 */
export function deriveTitleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const segments = parsed.pathname
      .split("/")
      .filter(Boolean)
      .slice(-2)
      .map((seg) =>
        decodeURIComponent(seg)
          .replace(/[-_]+/g, " ")
          .replace(/\.[a-z0-9]+$/i, "")
          .trim()
      )
      .filter(Boolean);

    if (segments.length > 0) {
      const label = segments
        .map((s) =>
          s
            .split(" ")
            .map((w) => {
              const lower = localeSafeLower(w);
              return KNOWN_ACRONYMS.get(lower) ??
                (lower.charAt(0).toLocaleUpperCase("en-US") + lower.slice(1));
            })
            .join(" ")
        )
        .join(" — ");
      return `${label} (${host})`;
    }
    return host;
  } catch {
    return url.slice(0, 64);
  }
}

/**
 * Builds a crisp summary snippet from note content.
 */
export function buildSummarySnippet(content: string, maxLength = 220): string {
  const collapsed = content.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed;
  return `${collapsed.slice(0, maxLength - 1).trim()}…`;
}

/**
 * Computes a tag-overlap link score & reason between two distinct notes.
 * Returns null if the IDs are equal (never self-link) or no tags overlap.
 */
export function computeTagOverlap(
  fromId: string,
  fromTags: string[],
  toId: string,
  toTags: string[]
): { score: number; sharedTags: string[]; reason: string } | null {
  if (fromId === toId) return null;
  const setA = new Set(normalizeTags(fromTags, 10));
  const setB = new Set(normalizeTags(toTags, 10));
  if (setA.size === 0 || setB.size === 0) return null;

  const shared: string[] = [];
  for (const slug of setA) {
    if (setB.has(slug)) shared.push(slug);
  }
  if (shared.length === 0) return null;

  const unionSize = new Set([...setA, ...setB]).size;
  const jaccard = shared.length / unionSize;
  const score = Math.min(0.95, Number((0.45 + jaccard * 0.45).toFixed(2)));
  const formatted = shared.map((s) => `#${s}`).join(", ");
  return {
    score,
    sharedTags: shared,
    reason: `Shared tags: ${formatted}`,
  };
}

export interface SearchableNote {
  id: string;
  title: string;
  content: string;
  summary: string;
  tags: string[];
  sourceUrl?: string;
}

/**
 * Scores a note against a user query for Convex fallback / local full-text RAG retrieval.
 */
export function scoreNoteForQuery(note: SearchableNote, query: string): number {
  const queryTokens = tokenizeText(query);
  if (queryTokens.length === 0) return 0;

  const titleLower = localeSafeLower(note.title);
  const summaryLower = localeSafeLower(note.summary);
  const contentLower = localeSafeLower(note.content);
  const tagSet = new Set(note.tags.map((t) => normalizeTagSlug(t)));

  let score = 0;
  let matchedCount = 0;

  for (const token of queryTokens) {
    let tokenMatched = false;
    if (tagSet.has(token) || note.tags.some((t) => t.includes(token))) {
      score += 3.2;
      tokenMatched = true;
    }
    if (titleLower.includes(token)) {
      score += 3.0;
      tokenMatched = true;
    }
    if (summaryLower.includes(token)) {
      score += 1.8;
      tokenMatched = true;
    }
    if (contentLower.includes(token)) {
      score += 1.2;
      tokenMatched = true;
    }
    if (tokenMatched) matchedCount += 1;
  }

  // Exact phrase bonus
  const normalizedQuery = localeSafeLower(query.trim());
  if (normalizedQuery.length >= 4) {
    if (titleLower.includes(normalizedQuery)) score += 4;
    else if (contentLower.includes(normalizedQuery)) score += 2.5;
  }

  // Require meaningful overlap so unrelated queries produce empty results
  if (matchedCount === 0) return 0;
  if (queryTokens.length >= 3 && matchedCount === 1 && score < 3.0) return 0;

  return Number(score.toFixed(2));
}

/**
 * Extracts the most relevant passage from a note for a given query.
 */
export function extractRelevantSnippet(note: SearchableNote, query: string): string {
  const queryTokens = tokenizeText(query);
  const sourceText = note.content || note.summary;
  const sentences = sourceText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  if (sentences.length === 0) {
    return buildSummarySnippet(note.summary || note.content, 180);
  }

  let bestSentence = sentences[0];
  let bestScore = -1;

  for (const sentence of sentences) {
    const lower = localeSafeLower(sentence);
    let hits = 0;
    for (const token of queryTokens) {
      if (lower.includes(token)) hits += 1;
    }
    if (hits > bestScore) {
      bestScore = hits;
      bestSentence = sentence;
    }
  }

  return buildSummarySnippet(bestSentence, 200);
}

/**
 * Builds an extractive grounded answer when Gemini LLM synthesis is unavailable.
 */
export function buildExtractiveRagAnswer(
  question: string,
  matchedNotes: SearchableNote[],
  lang: "en" | "tr" = "en"
): {
  content: string;
  answerMode: AnswerMode;
  citations: Array<{ noteId: string; title: string; snippet: string; sourceUrl?: string }>;
} {
  if (matchedNotes.length === 0) {
    return {
      content:
        lang === "tr"
          ? "Bu soruyla eşleşen ilgili bir not bulunamadı. Yeni bir not veya bağlantı ekleyip tekrar deneyebilirsin."
          : "No relevant notes were found in your Second Brain for this question. Capture a related note or URL and try asking again.",
      answerMode: "empty",
      citations: [],
    };
  }

  const citations = matchedNotes.slice(0, 3).map((note) => ({
    noteId: note.id,
    title: note.title,
    snippet: extractRelevantSnippet(note, question),
    sourceUrl: note.sourceUrl,
  }));

  const intro =
    lang === "tr"
      ? `Kayıtlı notlarından ${citations.length} ilgili kaynak bulundu:`
      : `Based on ${citations.length} matching ${citations.length === 1 ? "note" : "notes"} in your Second Brain:`;

  const passages = citations
    .map((c, idx) => `[${idx + 1}] ${c.title}: ${c.snippet}`)
    .join("\n\n");

  return {
    content: `${intro}\n\n${passages}`,
    answerMode: "extractive",
    citations,
  };
}
