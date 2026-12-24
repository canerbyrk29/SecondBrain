import { Search, X } from "lucide-react";
import type { NoteKind } from "../../convex/lib/text";
import type { TagRecord } from "../lib/seedData";
import type { UIStrings } from "../lib/i18n";

interface FilterBarProps {
  search: string;
  onSearchChange: (val: string) => void;
  kind: "all" | NoteKind;
  onKindChange: (kind: "all" | NoteKind) => void;
  selectedTag: string | null;
  onSelectTag: (slug: string | null) => void;
  tags: TagRecord[];
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  copy: UIStrings;
}

export function FilterBar({
  search,
  onSearchChange,
  kind,
  onKindChange,
  selectedTag,
  onSelectTag,
  tags,
  hasActiveFilters,
  onClearFilters,
  copy,
}: FilterBarProps) {
  const kindOptions: Array<{ value: "all" | NoteKind; label: string }> = [
    { value: "all", label: copy.filterAll },
    { value: "note", label: copy.filterNotes },
    { value: "url", label: copy.filterLinks },
  ];

  return (
    <div className="space-y-3">
      {/* Row 1: Search input + Kind segmented control */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <label htmlFor="notes-search-input" className="sr-only">
            {copy.searchPlaceholder}
          </label>
          <input
            id="notes-search-input"
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="w-full rounded-lg border border-slate-800/90 bg-[#111723] py-2 pl-9 pr-8 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500/70 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className="grid grid-cols-3 sm:inline-flex items-center rounded-lg border border-slate-800/90 bg-[#111723] p-1 shrink-0"
          role="group"
          aria-label="Filter by note kind"
        >
          {kindOptions.map((opt) => {
            const active = kind === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onKindChange(opt.value)}
                aria-pressed={active}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 2: Interactive normalized tag filter controls with live noteCount */}
      {tags.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by tag"
        >
          <button
            type="button"
            onClick={() => onSelectTag(null)}
            aria-pressed={selectedTag === null}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedTag === null
                ? "bg-indigo-500/20 text-indigo-200"
                : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
            }`}
          >
            {copy.allTags}
          </button>

          {tags.map((tag) => {
            const active = selectedTag === tag.slug;
            return (
              <button
                key={tag.slug}
                type="button"
                onClick={() => onSelectTag(active ? null : tag.slug)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-indigo-500/25 text-indigo-200 font-medium"
                    : "bg-[#111723] text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
                }`}
              >
                <span>#{tag.slug}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-70">
                  {tag.noteCount}
                </span>
              </button>
            );
          })}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="ml-auto text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copy.clearFilters}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
