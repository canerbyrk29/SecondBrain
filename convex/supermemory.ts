import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

interface SupermemorySearchResult {
  results?: Array<{
    documentId?: string;
    score?: number;
    metadata?: {
      noteId?: string;
      title?: string;
    };
  }>;
}

interface SupermemoryAddResult {
  id?: string;
}

/**
 * Indexes a note into Supermemory.
 * CRITICAL ORDER: Searches for related older notes BEFORE adding the new note
 * so a newly captured note can never match or link to itself.
 * Degrades gracefully when SUPERMEMORY_API_KEY is unset.
 */
export const indexNote = internalAction({
  args: {
    noteId: v.id("notes"),
    namespace: v.string(),
  },
  handler: async (ctx, args) => {
    const note = await ctx.runQuery(internal.notes.getNoteById, {
      noteId: args.noteId,
    });
    if (!note) return { skipped: true };

    const apiKey = process.env.SUPERMEMORY_API_KEY?.trim();
    if (!apiKey) {
      await ctx.runMutation(internal.notes.saveSupermemoryResult, {
        noteId: args.noteId,
        relatedHits: [],
      });
      return { degraded: true };
    }

    const headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };

    const relatedHits: Array<{
      targetNoteId: Id<"notes">;
      score: number;
      reason: string;
    }> = [];

    // Step 1: Search for related older notes BEFORE adding the new note
    try {
      const searchRes = await fetch("https://api.supermemory.ai/v3/search", {
        method: "POST",
        headers,
        body: JSON.stringify({
          q: `${note.title}\n${note.summary}`.slice(0, 600),
          containerTags: [args.namespace],
          limit: 4,
        }),
      });

      if (searchRes.ok) {
        const data = (await searchRes.json()) as SupermemorySearchResult;
        for (const hit of data.results ?? []) {
          const candidateId = hit.metadata?.noteId;
          if (!candidateId || candidateId === String(args.noteId)) continue;
          const score = Number(Math.min(0.99, Math.max(0.5, hit.score ?? 0.72)).toFixed(2));
          relatedHits.push({
            targetNoteId: candidateId as Id<"notes">,
            score,
            reason: "Semantic similarity via Supermemory",
          });
        }
      }
    } catch {
      // Non-fatal: continue to index and keep tag_overlap links
    }

    // Step 2: Add the new note to Supermemory AFTER searching older notes
    let supermemoryId: string | undefined;
    try {
      const addRes = await fetch("https://api.supermemory.ai/v3/documents", {
        method: "POST",
        headers,
        body: JSON.stringify({
          content: `${note.title}\n\n${note.summary}\n\n${note.content}`.slice(0, 12000),
          containerTags: [args.namespace],
          metadata: {
            noteId: String(args.noteId),
            title: note.title,
            kind: note.kind,
            sourceUrl: note.sourceUrl ?? "",
          },
        }),
      });
      if (addRes.ok) {
        const added = (await addRes.json()) as SupermemoryAddResult;
        supermemoryId = added.id;
      }
    } catch {
      supermemoryId = undefined;
    }

    await ctx.runMutation(internal.notes.saveSupermemoryResult, {
      noteId: args.noteId,
      supermemoryId,
      relatedHits: relatedHits.slice(0, 3),
    });

    return { degraded: false, supermemoryId, linkCount: relatedHits.length };
  },
});

export const searchMemories = internalAction({
  args: {
    query: v.string(),
    namespace: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (_ctx, args) => {
    const apiKey = process.env.SUPERMEMORY_API_KEY?.trim();
    if (!apiKey) return [];

    try {
      const res = await fetch("https://api.supermemory.ai/v3/search", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          q: args.query,
          containerTags: [args.namespace],
          limit: args.limit ?? 4,
        }),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as SupermemorySearchResult;
      return (data.results ?? [])
        .map((hit) => ({
          noteId: hit.metadata?.noteId ?? "",
          score: Number((hit.score ?? 0.7).toFixed(2)),
        }))
        .filter((h) => h.noteId.length > 0);
    } catch {
      return [];
    }
  },
});
