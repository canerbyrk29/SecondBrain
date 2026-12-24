import test from "node:test";
import assert from "node:assert/strict";
import {
  buildExtractiveRagAnswer,
  computeTagOverlap,
  extractAutoTags,
  formatTagLabel,
  isSafeExternalUrl,
  localeSafeLower,
  normalizeTagSlug,
  parseSingleUrl,
} from "../../convex/lib/text";
import {
  applyIndexingComplete,
  applyScrapeTransition,
  captureNoteInput,
  computeTagCounts,
  createInitialWorkspaceState,
  deleteNoteById,
  filterNotes,
  getRelatedNotesFor,
  retrieveNotesForQuestion,
  simulateUrlScrapePayload,
} from "./secondBrainEngine";

test("locale-safe lowercasing and tag slugification never turn AI into aı", () => {
  assert.equal(localeSafeLower("AI"), "ai");
  assert.equal(normalizeTagSlug("AI"), "ai");
  assert.equal(normalizeTagSlug("API Integration"), "api-integration");
  assert.equal(normalizeTagSlug("İlişkili Notlar"), "iliskili-notlar");
  assert.equal(normalizeTagSlug("RAG / LLM"), "rag-llm");
  assert.equal(formatTagLabel("ai"), "AI");
  assert.equal(formatTagLabel("rag"), "RAG");
});

test("parseSingleUrl strictly matches single http/https URLs only", () => {
  assert.equal(
    parseSingleUrl("https://docs.convex.dev/search/text-search"),
    "https://docs.convex.dev/search/text-search"
  );
  assert.equal(
    parseSingleUrl("  https://firecrawl.dev/docs  "),
    "https://firecrawl.dev/docs"
  );
  assert.equal(
    parseSingleUrl("Check out https://docs.convex.dev for details"),
    null
  );
  assert.equal(parseSingleUrl("javascript:alert(1)"), null);
  assert.equal(parseSingleUrl("data:text/html,<h1>x</h1>"), null);
  assert.equal(isSafeExternalUrl("https://example.com"), true);
  assert.equal(isSafeExternalUrl("javascript:void(0)"), false);
});

test("extractAutoTags returns at most 3 normalized tags", () => {
  const tags = extractAutoTags(
    "Building AI Agents with Convex full-text search, Firecrawl markdown, and RAG citations"
  );
  assert.ok(tags.length >= 1 && tags.length <= 3);
  for (const t of tags) {
    assert.match(t, /^[a-z0-9-]+$/);
    assert.ok(!t.includes("ı"));
  }
});

test("captureNoteInput returns existing note on duplicate URL and never duplicates", () => {
  const initial = createInitialWorkspaceState();
  const initialCount = initial.notes.length;

  const dup = captureNoteInput(
    initial,
    "https://docs.convex.dev/search/text-search/"
  );
  assert.equal(dup.duplicate, true);
  assert.equal(dup.kind, "url");
  assert.equal(dup.noteId, "note-convex-search");
  assert.equal(dup.state.notes.length, initialCount);
});

test("URL capture transitions scraping -> indexing -> ready and never self-links", () => {
  const initial = createInitialWorkspaceState();
  const captured = captureNoteInput(
    initial,
    "https://supermemory.ai/docs/memory-architecture",
    Date.now(),
    "u1"
  );
  assert.equal(captured.duplicate, false);
  assert.equal(captured.kind, "url");

  const scrapingNote = captured.state.notes.find((n) => n.id === captured.noteId);
  assert.equal(scrapingNote?.status, "scraping");

  const payload = simulateUrlScrapePayload(
    "https://supermemory.ai/docs/memory-architecture"
  );
  const afterScrape = applyScrapeTransition(
    captured.state,
    captured.noteId,
    payload
  );
  const indexingNote = afterScrape.notes.find((n) => n.id === captured.noteId);
  assert.equal(indexingNote?.status, "indexing");
  assert.ok((indexingNote?.tags.length ?? 0) <= 3);

  const afterIndex = applyIndexingComplete(afterScrape, captured.noteId);
  const readyNote = afterIndex.notes.find((n) => n.id === captured.noteId);
  assert.equal(readyNote?.status, "ready");

  const related = getRelatedNotesFor(
    captured.noteId,
    afterIndex.notes,
    afterIndex.links
  );
  assert.ok(related.length >= 1, "expected links to older notes");
  assert.ok(
    related.every((r) => r.targetNoteId !== captured.noteId),
    "note must never link to itself"
  );
  assert.equal(computeTagOverlap("same", ["rag"], "same", ["rag"]), null);
});

test("capturing a text note auto-tags, updates counts, creates bidirectional links, and deletes cleanly", () => {
  const initial = createInitialWorkspaceState();
  const res = captureNoteInput(
    initial,
    "RAG evaluation checklist: measure retrieval precision and citation coverage across AI agents.",
    Date.now(),
    "t1"
  );

  assert.equal(res.duplicate, false);
  assert.equal(res.kind, "note");
  const added = res.state.notes.find((n) => n.id === res.noteId);
  assert.ok(added);
  assert.equal(added.status, "ready");
  assert.ok(added.tags.length >= 1 && added.tags.length <= 3);

  const relatedFromNew = getRelatedNotesFor(
    res.noteId,
    res.state.notes,
    res.state.links
  );
  assert.ok(relatedFromNew.length >= 1);

  // Bidirectional check: linked older note also points back to new note
  const peerId = relatedFromNew[0].targetNoteId;
  const relatedFromPeer = getRelatedNotesFor(
    peerId,
    res.state.notes,
    res.state.links
  );
  assert.ok(relatedFromPeer.some((r) => r.targetNoteId === res.noteId));

  // Delete note and verify orphan links and tag counts clean up
  const afterDelete = deleteNoteById(res.state, res.noteId);
  assert.equal(afterDelete.notes.length, initial.notes.length);
  assert.ok(
    afterDelete.links.every(
      (l) => l.fromNoteId !== res.noteId && l.toNoteId !== res.noteId
    )
  );
  const tagCounts = computeTagCounts(afterDelete.notes);
  assert.ok(tagCounts.every((t) => t.noteCount > 0));
});

test("filterNotes and RAG retrieval return accurate matches and empty state on unrelated queries", () => {
  const initial = createInitialWorkspaceState();

  const urlOnly = filterNotes(initial.notes, { search: "", kind: "url", tag: null });
  assert.equal(urlOnly.length, 2);
  assert.ok(urlOnly.every((n) => n.kind === "url"));

  const firecrawlMatch = filterNotes(initial.notes, {
    search: "firecrawl",
    kind: "all",
    tag: null,
  });
  assert.equal(firecrawlMatch.length, 1);

  const ragHits = retrieveNotesForQuestion(
    initial.notes,
    "How does Supermemory avoid self-links?"
  );
  assert.ok(ragHits.matchedNotes.length >= 1);
  const extractive = buildExtractiveRagAnswer(
    "How does Supermemory avoid self-links?",
    ragHits.matchedNotes
  );
  assert.equal(extractive.answerMode, "extractive");
  assert.ok(extractive.citations.length >= 1);

  const noHits = retrieveNotesForQuestion(
    initial.notes,
    "What is the best sourdough focaccia hydration ratio?"
  );
  assert.equal(noHits.matchedNotes.length, 0);
  const emptyAns = buildExtractiveRagAnswer(
    "What is the best sourdough focaccia hydration ratio?",
    noHits.matchedNotes
  );
  assert.equal(emptyAns.answerMode, "empty");
  assert.equal(emptyAns.citations.length, 0);
});
