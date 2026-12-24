import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  CornerDownRight,
  ExternalLink,
  Loader2,
  Trash2,
} from "lucide-react";
import { isSafeExternalUrl, type NoteStatus } from "../../convex/lib/text";
import type { NoteRecord, RelatedLinkRecord } from "../lib/seedData";
import { getRelatedNotesFor } from "../lib/secondBrainEngine";
import type { UIStrings } from "../lib/i18n";

interface NoteFeedProps {
  notes: NoteRecord[];
  allNotes: NoteRecord[];
  links: RelatedLinkRecord[];
  highlightedNoteId: string | null;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  onDeleteNote: (noteId: string) => void;
  onSelectTag: (slug: string) => void;
  onJumpToNote: (noteId: string) => void;
  registerNoteEl: (noteId: string, el: HTMLElement | null) => void;
  copy: UIStrings;
}

function formatShortTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

function StatusLabel({ status, copy }: { status: NoteStatus; copy: UIStrings }) {
  if (status === "ready") {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{copy.statusReady}</span>
      </span>
    );
  }
  if (status === "scraping") {
    return (
      <span className="inline-flex items-center gap-1 text-amber-400">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>{copy.statusScraping}</span>
      </span>
    );
  }
  if (status === "indexing") {
    return (
      <span className="inline-flex items-center gap-1 text-indigo-400">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>{copy.statusIndexing}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-rose-400">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{copy.statusError}</span>
    </span>
  );
}

export function NoteFeed({
  notes,
  allNotes,
  links,
  highlightedNoteId,
  hasActiveFilters,
  onClearFilters,
  onDeleteNote,
  onSelectTag,
  onJumpToNote,
  registerNoteEl,
  copy,
}: NoteFeedProps) {
  if (notes.length === 0) {
    return (
      <div
        data-testid="note-feed-empty"
        className="rounded-xl border border-slate-800/80 bg-[#111723] px-6 py-12 text-center"
      >
        <h3 className="text-base font-semibold text-slate-200">
          {hasActiveFilters ? copy.emptyFeedTitle : copy.noNotesTitle}
        </h3>
        <p className="mt-1.5 text-sm text-slate-400 max-w-md mx-auto">
          {hasActiveFilters ? copy.emptyFeedSubtitle : copy.noNotesSubtitle}
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-4 rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {copy.clearFilters}
          </button>
        )}
      </div>
    );
  }

  return (
    <div data-testid="note-feed" className="space-y-4">
      {notes.map((note) => {
        const isHighlighted = highlightedNoteId === note.id;
        const relatedNotes = getRelatedNotesFor(note.id, allNotes, links);
        const safeUrl = isSafeExternalUrl(note.sourceUrl) ? note.sourceUrl : null;

        return (
          <article
            key={note.id}
            id={`note-${note.id}`}
            data-testid={`note-card-${note.id}`}
            data-highlighted={isHighlighted ? "true" : "false"}
            data-status={note.status}
            ref={(el) => registerNoteEl(note.id, el)}
            className={`rounded-xl border bg-[#111723] p-5 transition-colors ${
              isHighlighted
                ? "border-indigo-400/80 note-highlight-pulse"
                : "border-slate-800/80 hover:border-slate-700/90"
            }`}
          >
            {/* Card Title + Delete Action */}
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[16px] font-semibold leading-snug text-slate-100">
                {note.title}
              </h2>
              <button
                type="button"
                onClick={() => onDeleteNote(note.id)}
                aria-label={copy.deleteNoteLabel(note.title)}
                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60 shrink-0 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Clean unboxed metadata row with typographic separators */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
              <span className="font-mono text-slate-300">
                {note.kind === "url" ? copy.kindUrl : copy.kindNote}
              </span>
              <span className="text-slate-700" aria-hidden="true">
                ·
              </span>
              <StatusLabel status={note.status} copy={copy} />
              <span className="text-slate-700" aria-hidden="true">
                ·
              </span>
              <time
                dateTime={new Date(note.createdAt).toISOString()}
                className="font-mono tabular-nums text-slate-500"
              >
                {formatShortTime(note.createdAt)}
              </time>

              {note.tags.length > 0 && (
                <>
                  <span className="text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {note.tags.slice(0, 3).map((slug) => (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => onSelectTag(slug)}
                        className="font-mono text-xs text-indigo-300/90 hover:text-indigo-200 hover:underline transition-colors cursor-pointer"
                      >
                        #{slug}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Summary / Content */}
            <p className="mt-3 text-[14.5px] leading-relaxed text-slate-300">
              {note.summary}
            </p>
            {note.kind === "note" &&
              note.content.trim() !== note.summary.trim() &&
              note.content.length > note.summary.length && (
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  {note.content}
                </p>
              )}

            {/* Source URL link for url notes */}
            {safeUrl && (
              <div className="mt-3">
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${copy.openSourceLabel}: ${safeUrl}`}
                  className="inline-flex max-w-full items-center gap-1.5 font-mono text-xs text-indigo-400 hover:text-indigo-300 hover:underline transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{safeUrl}</span>
                </a>
              </div>
            )}

            {/* Bidirectional Related Notes ("İlişkili Notlar") */}
            <div className="mt-4 border-t border-slate-800/80 pt-3">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span className="font-medium text-slate-300">
                  {copy.relatedNotesHeading}
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {relatedNotes.length}
                </span>
              </div>

              {relatedNotes.length === 0 ? (
                <p className="text-xs text-slate-500">{copy.noRelatedYet}</p>
              ) : (
                <ul className="space-y-1.5">
                  {relatedNotes.map((rel) => (
                    <li key={rel.targetNoteId}>
                      <button
                        type="button"
                        onClick={() => onJumpToNote(rel.targetNoteId)}
                        className="group flex w-full flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 sm:gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 cursor-pointer"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <CornerDownRight
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-indigo-400 transition-colors"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <span className="block truncate text-xs font-medium text-slate-200 group-hover:text-indigo-200 transition-colors">
                              {rel.targetTitle}
                            </span>
                            <span className="block truncate text-[11px] text-slate-500">
                              {rel.reason}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pl-5.5 sm:pl-0 font-mono text-[11px] tabular-nums text-slate-400 shrink-0 sm:pt-0.5">
                          <span>{rel.origin}</span>
                          <span className="text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-indigo-300">
                            {rel.score.toFixed(2)}
                          </span>
                          <ArrowUpRight
                            className="h-3 w-3 text-slate-500 group-hover:text-indigo-300 transition-colors"
                            aria-hidden="true"
                          />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
