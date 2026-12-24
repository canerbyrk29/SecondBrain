import {
  buildSummarySnippet,
  computeTagOverlap,
  deriveTitleFromText,
  deriveTitleFromUrl,
  extractAutoTags,
  formatTagLabel,
  localeSafeLower,
  normalizeTags,
  normalizeUrlForMatch,
  parseSingleUrl,
  scoreNoteForQuery,
  tokenizeText,
  type LinkOrigin,
  type NoteKind,
  type RetrievalMethod,
} from "../../convex/lib/text";
import {
  SEED_CHAT_MESSAGES,
  SEED_LINKS,
  SEED_NOTES,
  type ChatMessageRecord,
  type NoteRecord,
  type RelatedLinkRecord,
  type TagRecord,
} from "./seedData";

export interface WorkspaceState {
  notes: NoteRecord[];
  links: RelatedLinkRecord[];
  chatMessages: ChatMessageRecord[];
}

export interface RelatedNoteView {
  targetNoteId: string;
  targetTitle: string;
  targetKind: NoteKind;
  score: number;
  reason: string;
  origin: LinkOrigin;
}

export interface FilterOptions {
  search: string;
  kind: "all" | NoteKind;
  tag: string | null;
}

export function createInitialWorkspaceState(): WorkspaceState {
  return {
    notes: SEED_NOTES.map((n) => ({ ...n, tags: [...n.tags] })),
    links: SEED_LINKS.map((l) => ({ ...l })),
    chatMessages: SEED_CHAT_MESSAGES.map((m) => ({ ...m, citations: [...m.citations] })),
  };
}

/**
 * Computes sorted normalized tags with live note counts from current notes.
 */
export function computeTagCounts(notes: NoteRecord[]): TagRecord[] {
  const counts = new Map<string, number>();
  for (const note of notes) {
    const unique = new Set(normalizeTags(note.tags, 10));
    for (const slug of unique) {
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([slug, noteCount]) => ({
      slug,
      label: formatTagLabel(slug),
      noteCount,
    }))
    .sort((a, b) => b.noteCount - a.noteCount || a.slug.localeCompare(b.slug));
}

/**
 * Returns deduplicated bidirectional related notes for a given noteId.
 * Strictly guarantees a note never appears in its own related list.
 */
export function getRelatedNotesFor(
  noteId: string,
  notes: NoteRecord[],
  links: RelatedLinkRecord[]
): RelatedNoteView[] {
  const noteById = new Map(notes.map((n) => [n.id, n]));
  const bestByTarget = new Map<string, RelatedNoteView>();

  for (const link of links) {
    let targetId: string | null = null;
    if (link.fromNoteId === noteId) {
      targetId = link.toNoteId;
    } else if (link.toNoteId === noteId) {
      targetId = link.fromNoteId;
    }
    if (!targetId || targetId === noteId) continue;

    const target = noteById.get(targetId);
    if (!target) continue;

    const existing = bestByTarget.get(targetId);
    if (!existing || link.score > existing.score) {
      bestByTarget.set(targetId, {
        targetNoteId: targetId,
        targetTitle: target.title,
        targetKind: target.kind,
        score: link.score,
        reason: link.reason,
        origin: link.origin,
      });
    }
  }

  return Array.from(bestByTarget.values()).sort((a, b) => b.score - a.score);
}

/**
 * Filters notes by live search query (title, summary, content, sourceUrl, tags),
 * note kind, and selected tag slug.
 */
export function filterNotes(
  notes: NoteRecord[],
  options: FilterOptions
): NoteRecord[] {
  const searchNorm = localeSafeLower(options.search.trim());

  return notes.filter((note) => {
    if (options.kind !== "all" && note.kind !== options.kind) {
      return false;
    }
    if (options.tag && !note.tags.includes(options.tag)) {
      return false;
    }
    if (searchNorm) {
      const haystack = localeSafeLower(
        `${note.title} ${note.summary} ${note.content} ${note.sourceUrl ?? ""} ${note.tags.join(" ")}`
      );
      if (!haystack.includes(searchNorm)) {
        return false;
      }
    }
    return true;
  });
}

function buildTagOverlapEdges(
  sourceNote: NoteRecord,
  otherNotes: NoteRecord[],
  existingLinks: RelatedLinkRecord[]
): RelatedLinkRecord[] {
  const pairExists = new Set(
    existingLinks.map((l) => [l.fromNoteId, l.toNoteId].sort().join("::"))
  );
  const newEdges: RelatedLinkRecord[] = [];

  for (const other of otherNotes) {
    if (other.id === sourceNote.id) continue;
    const pairKey = [sourceNote.id, other.id].sort().join("::");
    if (pairExists.has(pairKey)) continue;

    const overlap = computeTagOverlap(
      sourceNote.id,
      sourceNote.tags,
      other.id,
      other.tags
    );
    if (!overlap) continue;

    pairExists.add(pairKey);
    newEdges.push({
      id: `link-tag-${sourceNote.id}-${other.id}`,
      fromNoteId: sourceNote.id,
      toNoteId: other.id,
      score: overlap.score,
      reason: overlap.reason,
      origin: "tag_overlap",
    });
  }

  return newEdges;
}

/**
 * Simulates Supermemory semantic search against strictly OLDER notes (never self-linking).
 */
export function findSemanticMatchesBeforeIndex(
  candidate: NoteRecord,
  olderNotes: NoteRecord[],
  maxMatches = 2
): Array<{ targetNoteId: string; score: number; reason: string }> {
  const candidateTokens = new Set(
    tokenizeText(`${candidate.title} ${candidate.summary} ${candidate.content}`)
  );
  if (candidateTokens.size === 0) return [];

  const scored: Array<{ targetNoteId: string; score: number; sharedTerms: string[] }> = [];

  for (const older of olderNotes) {
    if (older.id === candidate.id) continue;
    const olderTokens = new Set(
      tokenizeText(`${older.title} ${older.summary} ${older.content}`)
    );
    const shared: string[] = [];
    for (const token of candidateTokens) {
      if (olderTokens.has(token)) shared.push(token);
    }
    if (shared.length < 2) continue;

    const denom = Math.sqrt(candidateTokens.size * olderTokens.size) || 1;
    const cosineApprox = shared.length / denom;
    const score = Number(Math.min(0.96, Math.max(0.58, 0.52 + cosineApprox * 0.65)).toFixed(2));
    scored.push({
      targetNoteId: older.id,
      score,
      sharedTerms: shared.slice(0, 3),
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxMatches)
    .map((hit) => ({
      targetNoteId: hit.targetNoteId,
      score: hit.score,
      reason: `Semantic match via Supermemory (${hit.sharedTerms.join(", ")})`,
    }));
}

export interface CaptureResult {
  state: WorkspaceState;
  noteId: string;
  duplicate: boolean;
  kind: NoteKind;
}

/**
 * Captures user input:
 * - Strictly single URL -> returns existing note on duplicate, otherwise creates `url` note in `scraping` status.
 * - Text note -> creates `note` with up to 3 normalized tags and immediate bidirectional links.
 */
export function captureNoteInput(
  state: WorkspaceState,
  rawInput: string,
  now = Date.now(),
  idSuffix?: string
): CaptureResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Capture input cannot be empty.");
  }

  const parsedUrl = parseSingleUrl(trimmed);
  const generatedId = `note-${now}-${idSuffix ?? Math.random().toString(36).slice(2, 7)}`;

  if (parsedUrl) {
    const normalizedUrl = normalizeUrlForMatch(parsedUrl);
    const existing = state.notes.find(
      (n) =>
        n.kind === "url" &&
        (n.normalizedSourceUrl === normalizedUrl ||
          (n.sourceUrl && normalizeUrlForMatch(n.sourceUrl) === normalizedUrl))
    );

    if (existing) {
      return {
        state,
        noteId: existing.id,
        duplicate: true,
        kind: "url",
      };
    }

    const initialTitle = deriveTitleFromUrl(parsedUrl);
    const initialTags = extractAutoTags(`${initialTitle} ${parsedUrl}`, 3);
    const newUrlNote: NoteRecord = {
      id: generatedId,
      title: initialTitle,
      content: parsedUrl,
      summary: "Extracting clean markdown, summary, and topic tags via Firecrawl…",
      kind: "url",
      status: "scraping",
      sourceUrl: parsedUrl,
      normalizedSourceUrl: normalizedUrl,
      tags: initialTags,
      namespace: "default",
      createdAt: now,
    };

    const tagEdges = buildTagOverlapEdges(newUrlNote, state.notes, state.links);
    return {
      state: {
        ...state,
        notes: [newUrlNote, ...state.notes],
        links: [...tagEdges, ...state.links],
      },
      noteId: newUrlNote.id,
      duplicate: false,
      kind: "url",
    };
  }

  const title = deriveTitleFromText(trimmed);
  const tags = extractAutoTags(trimmed, 3);
  const summary = buildSummarySnippet(trimmed, 220);

  const newNote: NoteRecord = {
    id: generatedId,
    title,
    content: trimmed,
    summary,
    kind: "note",
    status: "ready",
    tags,
    supermemoryId: `sm_${now.toString(36)}`,
    namespace: "default",
    createdAt: now,
  };

  // Search strictly older notes BEFORE adding the new note
  const olderNotes = state.notes;
  const semanticHits = findSemanticMatchesBeforeIndex(newNote, olderNotes, 2);
  const semanticEdges: RelatedLinkRecord[] = semanticHits.map((hit) => ({
    id: `link-sm-${newNote.id}-${hit.targetNoteId}`,
    fromNoteId: newNote.id,
    toNoteId: hit.targetNoteId,
    score: hit.score,
    reason: hit.reason,
    origin: "supermemory",
  }));

  const tagEdges = buildTagOverlapEdges(
    newNote,
    olderNotes,
    [...semanticEdges, ...state.links]
  );

  return {
    state: {
      ...state,
      notes: [newNote, ...state.notes],
      links: [...semanticEdges, ...tagEdges, ...state.links],
    },
    noteId: newNote.id,
    duplicate: false,
    kind: "note",
  };
}

/**
 * Generates a realistic simulated Firecrawl scrape payload for Demo Mode.
 */
export function simulateUrlScrapePayload(url: string): {
  title: string;
  summary: string;
  content: string;
  tags: string[];
} {
  const title = deriveTitleFromUrl(url);
  let host = "web";
  let pathHint = "";
  try {
    const parsed = new URL(url);
    host = parsed.hostname.replace(/^www\./, "");
    pathHint = parsed.pathname.replace(/[-_/]+/g, " ").trim();
  } catch {
    host = "web";
  }

  const lower = localeSafeLower(`${host} ${pathHint}`);

  if (lower.includes("convex")) {
    return {
      title: title.includes("(") ? title : `${title} — Convex Documentation`,
      summary:
        "Covers Convex reactive queries, transactional mutations, schema search indexes, and scheduled background actions for real-time AI knowledge workflows.",
      content: `Captured from ${url}. Convex synchronizes schema-typed tables, full-text search indexes, and background scheduler jobs automatically across connected clients without manual cache invalidation.`,
      tags: normalizeTags(["convex", "architecture", "full-text-search"], 3),
    };
  }

  if (lower.includes("firecrawl")) {
    return {
      title: title.includes("(") ? title : `${title} — Firecrawl Guide`,
      summary:
        "Details clean markdown scraping, structured JSON extraction schemas, and automatic markdown-only retry fallbacks for web-to-RAG ingestion.",
      content: `Captured from ${url}. Firecrawl extracts primary article markdown and structured summaries while ignoring boilerplate navigation, enabling clean downstream chunking and RAG citations.`,
      tags: normalizeTags(["firecrawl", "markdown", "scraping"], 3),
    };
  }

  if (lower.includes("supermemory")) {
    return {
      title: title.includes("(") ? title : `${title} — Supermemory Docs`,
      summary:
        "Explains semantic document indexing, namespace container tags, and search-before-index workflows for proactive AI agent memory.",
      content: `Captured from ${url}. Supermemory indexes notes and scraped web articles into semantic memory graphs so agents retrieve contextual older knowledge without self-referential hits.`,
      tags: normalizeTags(["supermemory", "ai-agents", "memory"], 3),
    };
  }

  const derivedTags = extractAutoTags(
    `${title} ${pathHint} ${host} rag memory architecture`,
    3
  );
  return {
    title,
    summary: `Extracted clean markdown overview from ${host}${pathHint ? ` covering ${pathHint}` : ""}. Indexed with normalized tags for instant search and RAG citations.`,
    content: `Captured from ${url}. Key takeaways from ${title}: structured markdown extracted cleanly for full-text search, automatic topic tagging, and bidirectional related-note discovery across your Second Brain.`,
    tags: derivedTags.length > 0 ? derivedTags : ["web-article", "research", "rag"],
  };
}

/**
 * Transitions a URL note from `scraping` -> `indexing` with extracted summary/tags.
 */
export function applyScrapeTransition(
  state: WorkspaceState,
  noteId: string,
  payload: { title: string; content: string; summary: string; tags: string[] }
): WorkspaceState {
  const normalized = normalizeTags(payload.tags, 3);
  let updatedNote: NoteRecord | null = null;

  const notes = state.notes.map((n) => {
    if (n.id !== noteId) return n;
    updatedNote = {
      ...n,
      title: payload.title,
      content: payload.content,
      summary: payload.summary,
      tags: normalized,
      status: "indexing",
    };
    return updatedNote;
  });

  if (!updatedNote) return state;

  const otherNotes = notes.filter((n) => n.id !== noteId);
  const nonTagLinks = state.links.filter(
    (l) => !(l.origin === "tag_overlap" && (l.fromNoteId === noteId || l.toNoteId === noteId))
  );
  const tagEdges = buildTagOverlapEdges(updatedNote, otherNotes, nonTagLinks);

  return {
    ...state,
    notes,
    links: [...tagEdges, ...nonTagLinks],
  };
}

/**
 * Transitions a note from `indexing` -> `ready` and links ONLY to older notes (never self-links).
 * Uses live Supermemory hits when provided, otherwise computes local semantic matches.
 */
export function applyIndexingComplete(
  state: WorkspaceState,
  noteId: string,
  liveResult?: {
    supermemoryId?: string;
    relatedHits?: Array<{ targetNoteId: string; score: number; reason: string }>;
  }
): WorkspaceState {
  const target = state.notes.find((n) => n.id === noteId);
  if (!target) return state;

  // Strictly older notes (exclude self and newer notes)
  const olderNotes = state.notes.filter(
    (n) => n.id !== noteId && n.createdAt <= target.createdAt
  );
  const olderIds = new Set(olderNotes.map((n) => n.id));

  const validLiveHits = (liveResult?.relatedHits ?? []).filter(
    (h) => h.targetNoteId !== noteId && olderIds.has(h.targetNoteId)
  );

  const semanticHits =
    validLiveHits.length > 0
      ? validLiveHits
      : findSemanticMatchesBeforeIndex(target, olderNotes, 2);

  const pairExists = new Set(
    state.links.map((l) => [l.fromNoteId, l.toNoteId].sort().join("::"))
  );
  const semanticEdges: RelatedLinkRecord[] = [];
  for (const hit of semanticHits) {
    if (hit.targetNoteId === noteId) continue;
    const key = [noteId, hit.targetNoteId].sort().join("::");
    if (pairExists.has(key)) continue;
    pairExists.add(key);
    semanticEdges.push({
      id: `link-sm-${noteId}-${hit.targetNoteId}`,
      fromNoteId: noteId,
      toNoteId: hit.targetNoteId,
      score: hit.score,
      reason: hit.reason,
      origin: "supermemory",
    });
  }

  const notes = state.notes.map((n) =>
    n.id === noteId
      ? {
          ...n,
          status: "ready" as const,
          supermemoryId:
            liveResult?.supermemoryId ?? n.supermemoryId ?? `sm_${Date.now().toString(36)}`,
        }
      : n
  );

  return {
    ...state,
    notes,
    links: [...semanticEdges, ...state.links],
  };
}

/**
 * Deletes a note and removes all associated bidirectional related links.
 */
export function deleteNoteById(
  state: WorkspaceState,
  noteId: string
): WorkspaceState {
  return {
    ...state,
    notes: state.notes.filter((n) => n.id !== noteId),
    links: state.links.filter(
      (l) => l.fromNoteId !== noteId && l.toNoteId !== noteId
    ),
  };
}

/**
 * Retrieves top matching notes for Cited RAG Chat.
 */
export function retrieveNotesForQuestion(
  notes: NoteRecord[],
  question: string,
  preferSupermemory = false,
  limit = 3
): { matchedNotes: NoteRecord[]; retrieval: RetrievalMethod } {
  const ranked = notes
    .map((note) => ({
      note,
      score: scoreNoteForQuery(note, question),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.note);

  const retrieval: RetrievalMethod =
    preferSupermemory && ranked.some((n) => Boolean(n.supermemoryId))
      ? "supermemory"
      : "convex_fallback";

  return { matchedNotes: ranked, retrieval };
}
