import { v } from "convex/values";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  buildExtractiveRagAnswer,
  buildSummarySnippet,
  computeTagOverlap,
  deriveTitleFromText,
  deriveTitleFromUrl,
  extractAutoTags,
  extractRelevantSnippet,
  formatTagLabel,
  normalizeTags,
  normalizeUrlForMatch,
  parseSingleUrl,
  scoreNoteForQuery,
} from "./lib/text";

const DEFAULT_NAMESPACE = "default";

async function syncTagCounts(
  ctx: { db: any },
  addedSlugs: string[],
  removedSlugs: string[]
) {
  for (const slug of addedSlugs) {
    const existing = await ctx.db
      .query("tags")
      .withIndex("by_slug", (q: any) => q.eq("slug", slug))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { noteCount: existing.noteCount + 1 });
    } else {
      await ctx.db.insert("tags", {
        slug,
        label: formatTagLabel(slug),
        noteCount: 1,
      });
    }
  }

  for (const slug of removedSlugs) {
    const existing = await ctx.db
      .query("tags")
      .withIndex("by_slug", (q: any) => q.eq("slug", slug))
      .unique();
    if (!existing) continue;
    const nextCount = existing.noteCount - 1;
    if (nextCount <= 0) {
      await ctx.db.delete(existing._id);
    } else {
      await ctx.db.patch(existing._id, { noteCount: nextCount });
    }
  }
}

async function upsertTagOverlapLinks(
  ctx: { db: any },
  noteId: Id<"notes">,
  tags: string[],
  namespace: string
) {
  if (tags.length === 0) return;

  const existingNotes = await ctx.db
    .query("notes")
    .withIndex("by_namespace_createdAt", (q: any) => q.eq("namespace", namespace))
    .collect();

  for (const other of existingNotes) {
    if (other._id === noteId) continue;
    const overlap = computeTagOverlap(
      String(noteId),
      tags,
      String(other._id),
      other.tags
    );
    if (!overlap) continue;

    const existingForward = await ctx.db
      .query("relatedLinks")
      .withIndex("by_pair", (q: any) =>
        q.eq("fromNoteId", noteId).eq("toNoteId", other._id)
      )
      .unique();

    if (!existingForward) {
      await ctx.db.insert("relatedLinks", {
        fromNoteId: noteId,
        toNoteId: other._id,
        score: overlap.score,
        reason: overlap.reason,
        origin: "tag_overlap",
      });
    } else if (existingForward.origin === "tag_overlap") {
      await ctx.db.patch(existingForward._id, {
        score: overlap.score,
        reason: overlap.reason,
      });
    }
  }
}

export const listNotes = query({
  args: {
    namespace: v.optional(v.string()),
    kind: v.optional(v.union(v.literal("all"), v.literal("note"), v.literal("url"))),
    tag: v.optional(v.string()),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const namespace = args.namespace ?? DEFAULT_NAMESPACE;
    let notes = await ctx.db
      .query("notes")
      .withIndex("by_namespace_createdAt", (q) => q.eq("namespace", namespace))
      .order("desc")
      .collect();

    if (args.search && args.search.trim().length > 0) {
      const term = args.search.trim();
      const [contentHits, titleHits] = await Promise.all([
        ctx.db
          .query("notes")
          .withSearchIndex("search_notes", (q) =>
            q.search("content", term).eq("namespace", namespace)
          )
          .take(40),
        ctx.db
          .query("notes")
          .withSearchIndex("search_title", (q) =>
            q.search("title", term).eq("namespace", namespace)
          )
          .take(40),
      ]);
      const seen = new Set<string>();
      notes = [...titleHits, ...contentHits].filter((n) => {
        const key = String(n._id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    if (args.kind && args.kind !== "all") {
      notes = notes.filter((n) => n.kind === args.kind);
    }

    if (args.tag && args.tag.trim().length > 0) {
      notes = notes.filter((n) => n.tags.includes(args.tag!));
    }

    const allLinks = await ctx.db.query("relatedLinks").collect();
    const noteMap = new Map(notes.map((n) => [String(n._id), n]));
    const allNamespaceNotes = await ctx.db
      .query("notes")
      .withIndex("by_namespace_createdAt", (q) => q.eq("namespace", namespace))
      .collect();
    for (const n of allNamespaceNotes) {
      noteMap.set(String(n._id), n);
    }

    return notes.map((note) => {
      const relatedMap = new Map<
        string,
        {
          targetNoteId: Id<"notes">;
          targetTitle: string;
          targetKind: "note" | "url";
          score: number;
          reason: string;
          origin: "supermemory" | "tag_overlap" | "manual";
        }
      >();

      for (const link of allLinks) {
        let targetId: Id<"notes"> | null = null;
        if (link.fromNoteId === note._id) {
          targetId = link.toNoteId;
        } else if (link.toNoteId === note._id) {
          targetId = link.fromNoteId;
        }
        if (!targetId || targetId === note._id) continue;

        const targetNote = noteMap.get(String(targetId));
        if (!targetNote) continue;

        const key = String(targetId);
        const prev = relatedMap.get(key);
        if (!prev || link.score > prev.score) {
          relatedMap.set(key, {
            targetNoteId: targetId,
            targetTitle: targetNote.title,
            targetKind: targetNote.kind,
            score: link.score,
            reason: link.reason,
            origin: link.origin,
          });
        }
      }

      const relatedNotes = Array.from(relatedMap.values()).sort(
        (a, b) => b.score - a.score
      );

      return { ...note, relatedNotes };
    });
  },
});

export const listTags = query({
  args: {},
  handler: async (ctx) => {
    const tags = await ctx.db.query("tags").collect();
    return tags
      .filter((t) => t.noteCount > 0)
      .sort((a, b) => b.noteCount - a.noteCount || a.slug.localeCompare(b.slug));
  },
});

export const listChatMessages = query({
  args: { namespace: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const namespace = args.namespace ?? DEFAULT_NAMESPACE;
    return await ctx.db
      .query("chatMessages")
      .withIndex("by_namespace_createdAt", (q) => q.eq("namespace", namespace))
      .order("asc")
      .collect();
  },
});

export const searchNotes = query({
  args: {
    term: v.string(),
    namespace: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const namespace = args.namespace ?? DEFAULT_NAMESPACE;
    const term = args.term.trim();
    if (!term) return [];

    const [titleHits, contentHits] = await Promise.all([
      ctx.db
        .query("notes")
        .withSearchIndex("search_title", (q) =>
          q.search("title", term).eq("namespace", namespace)
        )
        .take(10),
      ctx.db
        .query("notes")
        .withSearchIndex("search_notes", (q) =>
          q.search("content", term).eq("namespace", namespace)
        )
        .take(10),
    ]);

    const seen = new Set<string>();
    return [...titleHits, ...contentHits].filter((n) => {
      const id = String(n._id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  },
});

export const captureNote = mutation({
  args: {
    input: v.string(),
    namespace: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const raw = args.input.trim();
    if (!raw) {
      throw new Error("Input cannot be empty.");
    }
    const namespace = args.namespace ?? DEFAULT_NAMESPACE;
    const parsedUrl = parseSingleUrl(raw);

    if (parsedUrl) {
      const normalizedUrl = normalizeUrlForMatch(parsedUrl);
      const duplicate = await ctx.db
        .query("notes")
        .withIndex("by_normalizedSourceUrl", (q) =>
          q.eq("namespace", namespace).eq("normalizedSourceUrl", normalizedUrl)
        )
        .first();

      if (duplicate) {
        return { noteId: duplicate._id, duplicate: true, kind: "url" as const };
      }

      const initialTitle = deriveTitleFromUrl(parsedUrl);
      const initialTags = extractAutoTags(`${initialTitle} ${parsedUrl}`, 3);
      const noteId = await ctx.db.insert("notes", {
        title: initialTitle,
        content: parsedUrl,
        summary: "Queued for Firecrawl markdown extraction and summary generation…",
        kind: "url",
        status: "scraping",
        sourceUrl: parsedUrl,
        normalizedSourceUrl: normalizedUrl,
        tags: initialTags,
        namespace,
        createdAt: Date.now(),
      });

      await syncTagCounts(ctx, initialTags, []);
      await upsertTagOverlapLinks(ctx, noteId, initialTags, namespace);
      await ctx.scheduler.runAfter(0, internal.firecrawl.scrapeUrlNote, {
        noteId,
        url: parsedUrl,
        namespace,
      });

      return { noteId, duplicate: false, kind: "url" as const };
    }

    const title = deriveTitleFromText(raw);
    const tags = extractAutoTags(raw, 3);
    const summary = buildSummarySnippet(raw, 220);

    const noteId = await ctx.db.insert("notes", {
      title,
      content: raw,
      summary,
      kind: "note",
      status: "indexing",
      tags,
      namespace,
      createdAt: Date.now(),
    });

    await syncTagCounts(ctx, tags, []);
    await upsertTagOverlapLinks(ctx, noteId, tags, namespace);
    await ctx.scheduler.runAfter(0, internal.supermemory.indexNote, {
      noteId,
      namespace,
    });

    return { noteId, duplicate: false, kind: "note" as const };
  },
});

export const deleteNote = mutation({
  args: { noteId: v.id("notes") },
  handler: async (ctx, args) => {
    const note = await ctx.db.get(args.noteId);
    if (!note) return { deleted: false };

    const [fromLinks, toLinks] = await Promise.all([
      ctx.db
        .query("relatedLinks")
        .withIndex("by_from", (q) => q.eq("fromNoteId", args.noteId))
        .collect(),
      ctx.db
        .query("relatedLinks")
        .withIndex("by_to", (q) => q.eq("toNoteId", args.noteId))
        .collect(),
    ]);

    const seen = new Set<string>();
    for (const link of [...fromLinks, ...toLinks]) {
      const idStr = String(link._id);
      if (seen.has(idStr)) continue;
      seen.add(idStr);
      await ctx.db.delete(link._id);
    }

    await syncTagCounts(ctx, [], note.tags);
    await ctx.db.delete(args.noteId);
    return { deleted: true };
  },
});

export const getNoteById = internalQuery({
  args: { noteId: v.id("notes") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.noteId);
  },
});

export const getNotesForNamespace = internalQuery({
  args: { namespace: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("notes")
      .withIndex("by_namespace_createdAt", (q) =>
        q.eq("namespace", args.namespace)
      )
      .order("desc")
      .collect();
  },
});

export const updateScrapedNote = internalMutation({
  args: {
    noteId: v.id("notes"),
    title: v.string(),
    content: v.string(),
    summary: v.string(),
    tags: v.array(v.string()),
    status: v.union(v.literal("indexing"), v.literal("ready"), v.literal("error")),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.noteId);
    if (!existing) return;

    const normalized = normalizeTags(args.tags, 3);
    const removed = existing.tags.filter((t) => !normalized.includes(t));
    const added = normalized.filter((t) => !existing.tags.includes(t));

    await ctx.db.patch(args.noteId, {
      title: args.title,
      content: args.content,
      summary: args.summary,
      tags: normalized,
      status: args.status,
    });

    await syncTagCounts(ctx, added, removed);
    await upsertTagOverlapLinks(ctx, args.noteId, normalized, existing.namespace);
  },
});

export const markNoteError = internalMutation({
  args: { noteId: v.id("notes"), summary: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.noteId, {
      status: "error",
      summary: args.summary,
    });
  },
});

export const saveSupermemoryResult = internalMutation({
  args: {
    noteId: v.id("notes"),
    supermemoryId: v.optional(v.string()),
    relatedHits: v.array(
      v.object({
        targetNoteId: v.id("notes"),
        score: v.number(),
        reason: v.string(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const note = await ctx.db.get(args.noteId);
    if (!note) return;

    await ctx.db.patch(args.noteId, {
      supermemoryId: args.supermemoryId ?? note.supermemoryId,
      status: "ready",
    });

    for (const hit of args.relatedHits) {
      if (hit.targetNoteId === args.noteId) continue;
      const targetExists = await ctx.db.get(hit.targetNoteId);
      if (!targetExists) continue;

      const existing = await ctx.db
        .query("relatedLinks")
        .withIndex("by_pair", (q) =>
          q.eq("fromNoteId", args.noteId).eq("toNoteId", hit.targetNoteId)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          score: hit.score,
          reason: hit.reason,
          origin: "supermemory",
        });
      } else {
        await ctx.db.insert("relatedLinks", {
          fromNoteId: args.noteId,
          toNoteId: hit.targetNoteId,
          score: hit.score,
          reason: hit.reason,
          origin: "supermemory",
        });
      }
    }
  },
});

export const saveChatTurn = internalMutation({
  args: {
    namespace: v.string(),
    question: v.string(),
    answer: v.string(),
    citations: v.array(
      v.object({
        noteId: v.id("notes"),
        title: v.string(),
        snippet: v.string(),
        sourceUrl: v.optional(v.string()),
      })
    ),
    answerMode: v.union(v.literal("llm"), v.literal("extractive"), v.literal("empty")),
    retrieval: v.union(v.literal("supermemory"), v.literal("convex_fallback")),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    await ctx.db.insert("chatMessages", {
      role: "user",
      content: args.question,
      citations: [],
      namespace: args.namespace,
      createdAt: now,
    });
    await ctx.db.insert("chatMessages", {
      role: "assistant",
      content: args.answer,
      citations: args.citations,
      answerMode: args.answerMode,
      retrieval: args.retrieval,
      namespace: args.namespace,
      createdAt: now + 1,
    });
  },
});

export const askSecondBrain = action({
  args: {
    question: v.string(),
    namespace: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const namespace = args.namespace ?? DEFAULT_NAMESPACE;
    const question = args.question.trim();
    if (!question) {
      throw new Error("Question cannot be empty.");
    }

    const allNotes: Array<{
      _id: Id<"notes">;
      title: string;
      content: string;
      summary: string;
      tags: string[];
      sourceUrl?: string;
    }> = await ctx.runQuery(internal.notes.getNotesForNamespace, { namespace });

    let retrieval: "supermemory" | "convex_fallback" = "convex_fallback";
    let matchedNotes: typeof allNotes = [];

    // 1. Try Supermemory retrieval first if configured
    const smHits: Array<{ noteId: string; score: number }> = await ctx.runAction(
      internal.supermemory.searchMemories,
      { query: question, namespace, limit: 4 }
    );

    if (smHits.length > 0) {
      retrieval = "supermemory";
      const byId = new Map(allNotes.map((n) => [String(n._id), n]));
      matchedNotes = smHits
        .map((hit) => byId.get(hit.noteId))
        .filter((n): n is (typeof allNotes)[number] => Boolean(n));
    }

    // 2. Fallback to Convex full-text / keyword scoring
    if (matchedNotes.length === 0) {
      retrieval = "convex_fallback";
      matchedNotes = allNotes
        .map((n) => ({
          note: n,
          score: scoreNoteForQuery(
            {
              id: String(n._id),
              title: n.title,
              content: n.content,
              summary: n.summary,
              tags: n.tags,
              sourceUrl: n.sourceUrl,
            },
            question
          ),
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((item) => item.note);
    }

    if (matchedNotes.length === 0) {
      const emptyAnswer =
        "No relevant notes were found in your Second Brain for this question.";
      await ctx.runMutation(internal.notes.saveChatTurn, {
        namespace,
        question,
        answer: emptyAnswer,
        citations: [],
        answerMode: "empty",
        retrieval,
      });
      return { answer: emptyAnswer, answerMode: "empty", retrieval, citations: [] };
    }

    const citations = matchedNotes.map((note) => ({
      noteId: note._id,
      title: note.title,
      snippet: extractRelevantSnippet(
        {
          id: String(note._id),
          title: note.title,
          content: note.content,
          summary: note.summary,
          tags: note.tags,
          sourceUrl: note.sourceUrl,
        },
        question
      ),
      sourceUrl: note.sourceUrl,
    }));

    // 3. Optional Gemini synthesis via Interactions API, graceful extractive fallback otherwise
    const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
    let answer = "";
    let answerMode: "llm" | "extractive" = "extractive";

    if (geminiApiKey && geminiApiKey !== "MY_GEMINI_API_KEY") {
      try {
        const contextBlock = matchedNotes
          .map(
            (n, i) =>
              `[${i + 1}] Title: ${n.title}\nTags: ${n.tags.join(", ")}\nSummary: ${n.summary}\nContent: ${n.content.slice(0, 1200)}`
          )
          .join("\n\n---\n\n");

        const { GoogleGenAI } = await import("@google/genai");
        const ai = new GoogleGenAI({
          apiKey: geminiApiKey,
          httpOptions: { headers: { "User-Agent": "aistudio-build" } },
        });
        const interaction = await ai.interactions.create({
          model: "gemini-helium",
          system_instruction:
            "Answer strictly using only the provided Second Brain notes. Cite note numbers like [1], [2]. Do not invent facts outside the retrieved notes. Keep the answer concise and clear.",
          input: `Question: ${question}\n\nRetrieved Notes:\n${contextBlock}`,
          store: false,
        });
        const generated = interaction.output_text?.trim();
        if (generated) {
          answer = generated;
          answerMode = "llm";
        }
      } catch {
        // Fall through cleanly to extractive passages
      }
    }

    if (!answer) {
      const extractive = buildExtractiveRagAnswer(
        question,
        matchedNotes.map((n) => ({
          id: String(n._id),
          title: n.title,
          content: n.content,
          summary: n.summary,
          tags: n.tags,
          sourceUrl: n.sourceUrl,
        }))
      );
      answer = extractive.content;
      answerMode = "extractive";
    }

    await ctx.runMutation(internal.notes.saveChatTurn, {
      namespace,
      question,
      answer,
      citations,
      answerMode,
      retrieval,
    });

    return { answer, answerMode, retrieval, citations };
  },
});
