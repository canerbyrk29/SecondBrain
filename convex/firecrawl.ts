import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  buildSummarySnippet,
  deriveTitleFromUrl,
  extractAutoTags,
  normalizeTags,
} from "./lib/text";

interface FirecrawlResponse {
  success?: boolean;
  data?: {
    markdown?: string;
    metadata?: {
      title?: string;
      description?: string;
    };
    json?: {
      title?: string;
      summary?: string;
      tags?: string[];
    };
  };
}

/**
 * Scrapes a captured URL note with Firecrawl.
 * - First requests markdown + structured JSON extraction (title, summary, up to 3 tags).
 * - Falls back to a markdown-only retry if JSON extraction fails.
 * - Degrades gracefully when FIRECRAWL_API_KEY is unset (keeps URL without crashing).
 */
export const scrapeUrlNote = internalAction({
  args: {
    noteId: v.id("notes"),
    url: v.string(),
    namespace: v.string(),
  },
  handler: async (ctx, args) => {
    const apiKey = process.env.FIRECRAWL_API_KEY?.trim();

    if (!apiKey) {
      const fallbackTitle = deriveTitleFromUrl(args.url);
      const fallbackTags = extractAutoTags(`${fallbackTitle} ${args.url}`, 3);
      await ctx.runMutation(internal.notes.updateScrapedNote, {
        noteId: args.noteId,
        title: fallbackTitle,
        content: args.url,
        summary:
          "Saved link without live scraping (FIRECRAWL_API_KEY not configured).",
        tags: fallbackTags,
        status: "indexing",
      });
      await ctx.scheduler.runAfter(0, internal.supermemory.indexNote, {
        noteId: args.noteId,
        namespace: args.namespace,
      });
      return { degraded: true };
    }

    const endpoint = "https://api.firecrawl.dev/v1/scrape";
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };

    let payload: FirecrawlResponse | null = null;

    // Attempt 1: Markdown + JSON extraction (summary + 3 tags)
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          url: args.url,
          formats: ["markdown", "json"],
          onlyMainContent: true,
          jsonOptions: {
            prompt:
              "Extract a concise page title, a 2-sentence technical summary, and up to 3 short lowercase English topic tags.",
            schema: {
              type: "object",
              properties: {
                title: { type: "string" },
                summary: { type: "string" },
                tags: {
                  type: "array",
                  items: { type: "string" },
                },
              },
              required: ["title", "summary", "tags"],
            },
          },
        }),
      });
      if (res.ok) {
        payload = (await res.json()) as FirecrawlResponse;
      }
    } catch {
      payload = null;
    }

    // Attempt 2: Markdown-only retry fallback if JSON extraction failed
    if (!payload?.success || !payload.data?.markdown) {
      try {
        const retryRes = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            url: args.url,
            formats: ["markdown"],
            onlyMainContent: true,
          }),
        });
        if (retryRes.ok) {
          payload = (await retryRes.json()) as FirecrawlResponse;
        }
      } catch {
        payload = null;
      }
    }

    if (!payload?.success || !payload.data) {
      await ctx.runMutation(internal.notes.markNoteError, {
        noteId: args.noteId,
        summary: "Could not scrape page content via Firecrawl. URL preserved.",
      });
      return { degraded: false, error: true };
    }

    const markdown = (payload.data.markdown ?? args.url).slice(0, 12000);
    const extracted = payload.data.json;
    const title =
      extracted?.title?.trim() ||
      payload.data.metadata?.title?.trim() ||
      deriveTitleFromUrl(args.url);
    const summary =
      extracted?.summary?.trim() ||
      payload.data.metadata?.description?.trim() ||
      buildSummarySnippet(markdown, 240);
    const tags =
      extracted?.tags && extracted.tags.length > 0
        ? normalizeTags(extracted.tags, 3)
        : extractAutoTags(`${title} ${summary} ${markdown.slice(0, 1000)}`, 3);

    await ctx.runMutation(internal.notes.updateScrapedNote, {
      noteId: args.noteId,
      title,
      content: markdown,
      summary,
      tags,
      status: "indexing",
    });

    await ctx.scheduler.runAfter(0, internal.supermemory.indexNote, {
      noteId: args.noteId,
      namespace: args.namespace,
    });

    return { degraded: false, error: false };
  },
});
