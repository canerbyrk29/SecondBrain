import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUpRight, Globe, FileText, Plus } from "lucide-react";
import { parseSingleUrl } from "../../convex/lib/text";
import type { UIStrings } from "../lib/i18n";

interface CaptureFormProps {
  onCapture: (rawInput: string) => void;
  duplicateNotice: string | null;
  copy: UIStrings;
}

export function CaptureForm({
  onCapture,
  duplicateNotice,
  copy,
}: CaptureFormProps) {
  const [value, setValue] = useState("");
  const detectedUrl = parseSingleUrl(value);
  const canSubmit = value.trim().length > 0;

  const submitCapture = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    onCapture(trimmed);
    setValue("");
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitCapture();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey || (!e.shiftKey && detectedUrl))) {
      e.preventDefault();
      submitCapture();
    }
  };

  return (
    <section
      aria-label="Smart Capture"
      className="rounded-xl border border-slate-800/90 bg-[#111723] p-4"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <label htmlFor="smart-capture-input" className="sr-only">
          {copy.capturePlaceholder}
        </label>
        <textarea
          id="smart-capture-input"
          rows={2}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={copy.capturePlaceholder}
          className="w-full resize-none rounded-lg border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5 text-[15px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-indigo-500/70 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-colors"
        />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
            {detectedUrl ? (
              <>
                <Globe className="h-3.5 w-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
                <span className="truncate text-indigo-300">{copy.captureUrlHint}</span>
              </>
            ) : (
              <>
                <FileText className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                <span className="truncate">{copy.captureNoteHint}</span>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {detectedUrl ? (
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copy.captureAction}</span>
          </button>
        </div>

        {duplicateNotice && (
          <p
            role="status"
            className="text-xs text-amber-300 border-t border-slate-800/80 pt-2.5"
          >
            {duplicateNotice}
          </p>
        )}
      </form>
    </section>
  );
}
