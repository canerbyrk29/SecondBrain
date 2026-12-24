import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  notes: defineTable({
    title: v.string(),
    content: v.string(),
    summary: v.string(),
    kind: v.union(v.literal("note"), v.literal("url")),
    status: v.union(
      v.literal("ready"),
      v.literal("scraping"),
      v.literal("indexing"),
      v.literal("error")
    ),
    sourceUrl: v.optional(v.string()),
    normalizedSourceUrl: v.optional(v.string()),
    tags: v.array(v.string()),
    supermemoryId: v.optional(v.string()),
    namespace: v.string(),
    createdAt: v.number(),
  })
    .index("by_namespace_createdAt", ["namespace", "createdAt"])
    .index("by_normalizedSourceUrl", ["namespace", "normalizedSourceUrl"])
    .searchIndex("search_notes", {
      searchField: "content",
      filterFields: ["namespace", "kind"],
    })
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["namespace", "kind"],
    }),

  tags: defineTable({
    slug: v.string(),
    label: v.string(),
    noteCount: v.number(),
  }).index("by_slug", ["slug"]),

  relatedLinks: defineTable({
    fromNoteId: v.id("notes"),
    toNoteId: v.id("notes"),
    score: v.number(),
    reason: v.string(),
    origin: v.union(
      v.literal("supermemory"),
      v.literal("tag_overlap"),
      v.literal("manual")
    ),
  })
    .index("by_from", ["fromNoteId"])
    .index("by_to", ["toNoteId"])
    .index("by_pair", ["fromNoteId", "toNoteId"]),

  chatMessages: defineTable({
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    citations: v.array(
      v.object({
        noteId: v.id("notes"),
        title: v.string(),
        snippet: v.string(),
        sourceUrl: v.optional(v.string()),
      })
    ),
    answerMode: v.optional(
      v.union(v.literal("llm"), v.literal("extractive"), v.literal("empty"))
    ),
    retrieval: v.optional(
      v.union(v.literal("supermemory"), v.literal("convex_fallback"))
    ),
    namespace: v.string(),
    createdAt: v.number(),
  }).index("by_namespace_createdAt", ["namespace", "createdAt"]),
});
