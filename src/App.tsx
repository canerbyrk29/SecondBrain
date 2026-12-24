import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildExtractiveRagAnswer,
  extractRelevantSnippet,
  type NoteKind,
} from "../convex/lib/text";
import { COPY, type UILang } from "./lib/i18n";
import {
  applyIndexingComplete,
  applyScrapeTransition,
  captureNoteInput,
  computeTagCounts,
  createInitialWorkspaceState,
  deleteNoteById,
  filterNotes,
  retrieveNotesForQuestion,
  simulateUrlScrapePayload,
  type WorkspaceState,
} from "./lib/secondBrainEngine";
import type { ChatMessageRecord } from "./lib/seedData";
import { TopBar } from "./components/TopBar";
import { CaptureForm } from "./components/CaptureForm";
import { FilterBar } from "./components/FilterBar";
import { NoteFeed } from "./components/NoteFeed";
import { ChatPanel } from "./components/ChatPanel";

const STORAGE_KEY = "second-brain-workspace-v1";

function loadWorkspaceState(): WorkspaceState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialWorkspaceState();
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (
      Array.isArray(parsed.notes) &&
      Array.isArray(parsed.links) &&
      Array.isArray(parsed.chatMessages)
    ) {
      return {
        notes: parsed.notes,
        links: parsed.links,
        chatMessages: parsed.chatMessages,
      };
    }
  } catch {
    // Ignore storage read errors and fall back to seed data
  }
  return createInitialWorkspaceState();
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState>(loadWorkspaceState);
  const [connectionMode, setConnectionMode] = useState<"live" | "demo">("demo");
  const [liveConvexMode, setLiveConvexMode] = useState(false);
  const [hasSupermemory, setHasSupermemory] = useState(false);
  const [lang, setLang] = useState<UILang>("en");

  // Filter state
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | NoteKind>("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  // Mobile pane toggle
  const [mobilePane, setMobilePane] = useState<"feed" | "chat">("feed");

  // UI feedback states
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const [highlightedNoteId, setHighlightedNoteId] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);

  const noteElementsRef = useRef<Map<string, HTMLElement>>(new Map());
  const highlightTimerRef = useRef<number | null>(null);
  const duplicateTimerRef = useRef<number | null>(null);
  const copy = COPY[lang];

  const refreshLiveConvexWorkspace = useCallback(async () => {
    try {
      const res = await fetch("/api/workspace");
      if (!res.ok) return false;
      const data = await res.json();
      if (data.liveConvex && Array.isArray(data.notes)) {
        setLiveConvexMode(true);
        setWorkspace({
          notes: data.notes,
          links: Array.isArray(data.links) ? data.links : [],
          chatMessages: Array.isArray(data.chatMessages) ? data.chatMessages : [],
        });
        return true;
      }
    } catch {
      // Keep current mode
    }
    return false;
  }, []);

  // Persist workspace to localStorage when not driven by live Convex DB
  useEffect(() => {
    if (liveConvexMode) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      // Non-fatal in private browsing / quota exceeded
    }
  }, [workspace, liveConvexMode]);

  // Query server runtime integration status and live Convex workspace on mount
  useEffect(() => {
    let active = true;
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.mode === "live" || data.mode === "demo") {
          setConnectionMode(data.mode);
        }
        if (typeof data.integrations?.supermemory === "boolean") {
          setHasSupermemory(data.integrations.supermemory);
        }
        if (data.integrations?.convexFunctionsReady) {
          void refreshLiveConvexWorkspace();
        }
      })
      .catch(() => {
        // Stay gracefully in demo mode
      });
    return () => {
      active = false;
    };
  }, [refreshLiveConvexWorkspace]);

  // Poll live Convex workspace while any note is actively scraping or indexing
  const hasPendingNotes = useMemo(
    () =>
      liveConvexMode &&
      workspace.notes.some(
        (n) => n.status === "scraping" || n.status === "indexing"
      ),
    [liveConvexMode, workspace.notes]
  );

  useEffect(() => {
    if (!hasPendingNotes) return;
    const interval = window.setInterval(() => {
      void refreshLiveConvexWorkspace();
    }, 1400);
    return () => window.clearInterval(interval);
  }, [hasPendingNotes, refreshLiveConvexWorkspace]);

  // Cleanup active timers on unmount
  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      if (duplicateTimerRef.current) window.clearTimeout(duplicateTimerRef.current);
    };
  }, []);

  const tags = useMemo(
    () => computeTagCounts(workspace.notes),
    [workspace.notes]
  );

  const filteredNotes = useMemo(
    () =>
      filterNotes(workspace.notes, {
        search,
        kind: kindFilter,
        tag: selectedTag,
      }),
    [workspace.notes, search, kindFilter, selectedTag]
  );

  const hasActiveFilters =
    search.trim().length > 0 || kindFilter !== "all" || selectedTag !== null;

  const clearFilters = useCallback(() => {
    setSearch("");
    setKindFilter("all");
    setSelectedTag(null);
  }, []);

  const registerNoteEl = useCallback((noteId: string, el: HTMLElement | null) => {
    if (el) {
      noteElementsRef.current.set(noteId, el);
    } else {
      noteElementsRef.current.delete(noteId);
    }
  }, []);

  const jumpToNote = useCallback(
    (noteId: string) => {
      const targetExists = workspace.notes.some((n) => n.id === noteId);
      if (!targetExists) return;

      // Ensure note is visible on mobile and not hidden by current filters
      setMobilePane("feed");
      const currentlyVisible = filteredNotes.some((n) => n.id === noteId);
      if (!currentlyVisible) {
        setSearch("");
        setKindFilter("all");
        setSelectedTag(null);
      }

      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      setHighlightedNoteId(null);

      window.setTimeout(() => {
        setHighlightedNoteId(noteId);
        const el = noteElementsRef.current.get(noteId);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });

        highlightTimerRef.current = window.setTimeout(() => {
          setHighlightedNoteId((curr) => (curr === noteId ? null : curr));
        }, 2300);
      }, 60);
    },
    [workspace.notes, filteredNotes]
  );

  const triggerDuplicateNotice = useCallback(
    (existingNoteId: string) => {
      setDuplicateNotice(copy.duplicateUrlBanner);
      if (duplicateTimerRef.current) {
        window.clearTimeout(duplicateTimerRef.current);
      }
      duplicateTimerRef.current = window.setTimeout(() => {
        setDuplicateNotice(null);
      }, 4500);
      jumpToNote(existingNoteId);
    },
    [copy.duplicateUrlBanner, jumpToNote]
  );

  const runLiveSupermemoryIndex = useCallback(
    async (note: {
      id: string;
      title: string;
      summary: string;
      content: string;
      kind: NoteKind;
      sourceUrl?: string;
    }) => {
      if (!hasSupermemory) return null;
      try {
        const res = await fetch("/api/supermemory/index", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            noteId: note.id,
            title: note.title,
            summary: note.summary,
            content: note.content,
            kind: note.kind,
            sourceUrl: note.sourceUrl ?? "",
            namespace: "default",
          }),
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data.available) {
          return {
            supermemoryId:
              typeof data.supermemoryId === "string"
                ? data.supermemoryId
                : undefined,
            relatedHits: Array.isArray(data.relatedHits)
              ? data.relatedHits
              : [],
          };
        }
      } catch {
        // Degrade cleanly
      }
      return null;
    },
    [hasSupermemory]
  );

  const handleCapture = useCallback(
    (rawInput: string) => {
      setDuplicateNotice(null);

      // Path A: Full live Convex database backend
      if (liveConvexMode) {
        void (async () => {
          try {
            const res = await fetch("/api/workspace/capture", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ input: rawInput }),
            });
            if (res.ok) {
              const data = await res.json();
              if (data.liveConvex) {
                await refreshLiveConvexWorkspace();
                if (data.duplicate && data.noteId) {
                  triggerDuplicateNotice(data.noteId);
                } else if (hasActiveFilters) {
                  clearFilters();
                }
                return;
              }
            }
          } catch {
            // Fall through if transient error
          }
        })();
        return;
      }

      // Path B: Client store + Live Firecrawl / Live Supermemory / Live Gemini APIs
      let result: ReturnType<typeof captureNoteInput>;
      try {
        result = captureNoteInput(workspace, rawInput, Date.now());
      } catch {
        return;
      }

      if (result.duplicate) {
        triggerDuplicateNotice(result.noteId);
        return;
      }

      setWorkspace(result.state);

      if (hasActiveFilters) {
        clearFilters();
      }

      const capturedNote = result.state.notes.find((n) => n.id === result.noteId);
      if (!capturedNote) return;

      // For text notes, index into live Supermemory if configured
      if (result.kind === "note") {
        if (hasSupermemory) {
          void (async () => {
            const liveSm = await runLiveSupermemoryIndex(capturedNote);
            if (liveSm) {
              setWorkspace((prev) =>
                applyIndexingComplete(prev, result.noteId, liveSm)
              );
            }
          })();
        }
        return;
      }

      // For URL notes: Firecrawl scrape -> Supermemory search-before-index -> ready
      const targetUrl = capturedNote.sourceUrl;
      if (!targetUrl) return;

      void (async () => {
        let scrapedPayload: {
          title: string;
          content: string;
          summary: string;
          tags: string[];
        } | null = null;

        try {
          const res = await fetch("/api/scrape", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: targetUrl }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.available && data.title && data.summary) {
              scrapedPayload = {
                title: data.title,
                content: data.content ?? targetUrl,
                summary: data.summary,
                tags: Array.isArray(data.tags) ? data.tags : [],
              };
            }
          }
        } catch {
          // Gracefully degrade to simulated Firecrawl extraction
        }

        if (!scrapedPayload) {
          await new Promise((r) => window.setTimeout(r, 650));
          scrapedPayload = simulateUrlScrapePayload(targetUrl);
        }

        setWorkspace((prev) =>
          applyScrapeTransition(prev, result.noteId, scrapedPayload!)
        );

        const liveSm = await runLiveSupermemoryIndex({
          id: result.noteId,
          title: scrapedPayload.title,
          summary: scrapedPayload.summary,
          content: scrapedPayload.content,
          kind: "url",
          sourceUrl: targetUrl,
        });

        if (!liveSm) {
          await new Promise((r) => window.setTimeout(r, 550));
        }

        setWorkspace((prev) =>
          applyIndexingComplete(prev, result.noteId, liveSm ?? undefined)
        );
      })();
    },
    [
      liveConvexMode,
      workspace,
      hasActiveFilters,
      hasSupermemory,
      clearFilters,
      refreshLiveConvexWorkspace,
      triggerDuplicateNotice,
      runLiveSupermemoryIndex,
    ]
  );

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      if (liveConvexMode) {
        void (async () => {
          try {
            await fetch(`/api/workspace/notes/${encodeURIComponent(noteId)}`, {
              method: "DELETE",
            });
            await refreshLiveConvexWorkspace();
          } catch {
            // Non-fatal
          }
        })();
        return;
      }
      setWorkspace((prev) => deleteNoteById(prev, noteId));
      setHighlightedNoteId((curr) => (curr === noteId ? null : curr));
    },
    [liveConvexMode, refreshLiveConvexWorkspace]
  );

  const handleAsk = useCallback(
    async (questionText: string) => {
      const trimmed = questionText.trim();
      if (!trimmed || isAsking) return;

      if (liveConvexMode) {
        setIsAsking(true);
        try {
          await fetch("/api/workspace/ask", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: trimmed }),
          });
          await refreshLiveConvexWorkspace();
        } finally {
          setIsAsking(false);
        }
        return;
      }

      const userMsg: ChatMessageRecord = {
        id: `msg-u-${Date.now()}`,
        role: "user",
        content: trimmed,
        citations: [],
        namespace: "default",
        createdAt: Date.now(),
      };

      setWorkspace((prev) => ({
        ...prev,
        chatMessages: [...prev.chatMessages, userMsg],
      }));
      setIsAsking(true);

      try {
        let matchedNotes = [] as typeof workspace.notes;
        let retrieval: "supermemory" | "convex_fallback" = "convex_fallback";

        // 1. Try live Supermemory semantic search first when configured
        if (hasSupermemory) {
          try {
            const smRes = await fetch("/api/supermemory/search", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                query: trimmed,
                namespace: "default",
                limit: 3,
              }),
            });
            if (smRes.ok) {
              const smData = await smRes.json();
              if (smData.available && Array.isArray(smData.hits) && smData.hits.length > 0) {
                const byId = new Map(workspace.notes.map((n) => [n.id, n]));
                const resolved = smData.hits
                  .map((h: { noteId: string }) => byId.get(h.noteId))
                  .filter(Boolean);
                if (resolved.length > 0) {
                  matchedNotes = resolved;
                  retrieval = "supermemory";
                }
              }
            }
          } catch {
            // Fall through to local/Convex full-text fallback
          }
        }

        // 2. Fallback full-text retrieval if Supermemory returned no workspace note hits
        if (matchedNotes.length === 0) {
          const localRes = retrieveNotesForQuestion(
            workspace.notes,
            trimmed,
            false,
            3
          );
          matchedNotes = localRes.matchedNotes;
          retrieval = "convex_fallback";
        }

        if (matchedNotes.length === 0) {
          const emptyRes = buildExtractiveRagAnswer(trimmed, [], lang);
          const assistantMsg: ChatMessageRecord = {
            id: `msg-a-${Date.now() + 1}`,
            role: "assistant",
            content: emptyRes.content,
            citations: [],
            answerMode: "empty",
            retrieval,
            namespace: "default",
            createdAt: Date.now() + 1,
          };
          setWorkspace((prev) => ({
            ...prev,
            chatMessages: [...prev.chatMessages, assistantMsg],
          }));
          return;
        }

        const citations = matchedNotes.map((note) => ({
          noteId: note.id,
          title: note.title,
          snippet: extractRelevantSnippet(note, trimmed),
          sourceUrl: note.sourceUrl,
        }));

        let answer = "";
        let answerMode: "llm" | "extractive" = "extractive";

        try {
          const res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question: trimmed,
              lang,
              retrievedNotes: matchedNotes.map((n) => ({
                id: n.id,
                title: n.title,
                summary: n.summary,
                content: n.content,
                tags: n.tags,
                sourceUrl: n.sourceUrl,
              })),
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.available && typeof data.answer === "string" && data.answer.trim()) {
              answer = data.answer.trim();
              answerMode = "llm";
            }
          }
        } catch {
          // Gracefully degrade to extractive passages
        }

        if (!answer) {
          const fallback = buildExtractiveRagAnswer(trimmed, matchedNotes, lang);
          answer = fallback.content;
          answerMode = "extractive";
        }

        const assistantMsg: ChatMessageRecord = {
          id: `msg-a-${Date.now() + 1}`,
          role: "assistant",
          content: answer,
          citations,
          answerMode,
          retrieval,
          namespace: "default",
          createdAt: Date.now() + 1,
        };

        setWorkspace((prev) => ({
          ...prev,
          chatMessages: [...prev.chatMessages, assistantMsg],
        }));
      } finally {
        setIsAsking(false);
      }
    },
    [
      liveConvexMode,
      workspace.notes,
      hasSupermemory,
      isAsking,
      lang,
      refreshLiveConvexWorkspace,
    ]
  );

  const handleClearChat = useCallback(() => {
    setWorkspace((prev) => ({ ...prev, chatMessages: [] }));
  }, []);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#0B0F17] text-slate-100 flex flex-col">
      <TopBar
        mode={connectionMode}
        noteCount={workspace.notes.length}
        tagCount={tags.length}
        linkCount={workspace.links.length}
        lang={lang}
        onLangChange={setLang}
        copy={copy}
      />

      {/* Mobile pane selector (non-sticky so sticky height stays <= 15% on mobile) */}
      <div className="lg:hidden border-b border-slate-800/80 px-4 py-2.5 bg-[#0B0F17] shrink-0">
        <div
          className="grid grid-cols-2 rounded-lg border border-slate-800 bg-[#111723] p-1"
          role="tablist"
          aria-label="Workspace sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "feed"}
            onClick={() => setMobilePane("feed")}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mobilePane === "feed"
                ? "bg-indigo-500/20 text-indigo-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {copy.mobileTabFeed} ({workspace.notes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "chat"}
            onClick={() => setMobilePane("chat")}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mobilePane === "chat"
                ? "bg-indigo-500/20 text-indigo-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {copy.mobileTabChat}
          </button>
        </div>
      </div>

      {/* Single-Screen Two-Column Workspace */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 sm:px-6 py-4 lg:min-h-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:overflow-hidden">
        {/* Left/Center Column: Smart Capture, Filters & Live Note Feed */}
        <section
          aria-label="Smart Capture and Note Feed"
          className={`flex flex-col gap-3.5 lg:col-span-7 xl:col-span-8 lg:h-full lg:min-h-0 ${
            mobilePane === "feed" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="shrink-0 space-y-3.5">
            <CaptureForm
              onCapture={handleCapture}
              duplicateNotice={duplicateNotice}
              copy={copy}
            />

            <FilterBar
              search={search}
              onSearchChange={setSearch}
              kind={kindFilter}
              onKindChange={setKindFilter}
              selectedTag={selectedTag}
              onSelectTag={setSelectedTag}
              tags={tags}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              copy={copy}
            />
          </div>

          <div className="workspace-scroll lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1 pb-6 lg:pb-2">
            <NoteFeed
              notes={filteredNotes}
              allNotes={workspace.notes}
              links={workspace.links}
              highlightedNoteId={highlightedNoteId}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              onDeleteNote={handleDeleteNote}
              onSelectTag={(slug) =>
                setSelectedTag((curr) => (curr === slug ? null : slug))
              }
              onJumpToNote={jumpToNote}
              registerNoteEl={registerNoteEl}
              copy={copy}
            />
          </div>
        </section>

        {/* Right Column: Cited RAG Chat */}
        <section
          aria-label="Cited RAG Assistant"
          className={`lg:col-span-5 xl:col-span-4 lg:h-full lg:min-h-0 pb-6 lg:pb-0 ${
            mobilePane === "chat" ? "block h-[76vh]" : "hidden lg:block"
          }`}
        >
          <ChatPanel
            messages={workspace.chatMessages}
            isAsking={isAsking}
            onAsk={handleAsk}
            onClearChat={handleClearChat}
            onJumpToNote={jumpToNote}
            copy={copy}
          />
        </section>
      </main>
    </div>
  );
}
