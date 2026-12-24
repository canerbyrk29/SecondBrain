import { FlaskConical, Radio } from "lucide-react";
import type { UILang, UIStrings } from "../lib/i18n";

interface TopBarProps {
  mode: "live" | "demo";
  noteCount: number;
  tagCount: number;
  linkCount: number;
  lang: UILang;
  onLangChange: (lang: UILang) => void;
  copy: UIStrings;
}

export function TopBar({
  mode,
  noteCount,
  tagCount,
  linkCount,
  lang,
  onLangChange,
  copy,
}: TopBarProps) {
  const isLive = mode === "live";

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-slate-800/80 bg-[#0B0F17]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Zone 1: Brand + Connection Mode */}
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="text-[17px] font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            {copy.appName}
          </h1>
          <span className="hidden sm:inline text-slate-700" aria-hidden="true">
            /
          </span>
          <span
            data-testid="connection-status"
            className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              isLive ? "text-emerald-400" : "text-amber-400"
            }`}
          >
            {isLive ? (
              <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{isLive ? copy.liveMode : copy.demoMode}</span>
          </span>
        </div>

        {/* Zone 2: Quick Stats (unboxed tabular numerals) */}
        <div
          data-testid="workspace-stats"
          className="hidden md:flex items-center gap-3 text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0"
        >
          <span>
            <strong className="font-medium text-slate-200">{noteCount}</strong>{" "}
            {copy.notesStat}
          </span>
          <span className="text-slate-700" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="font-medium text-slate-200">{tagCount}</strong>{" "}
            {copy.tagsStat}
          </span>
          <span className="text-slate-700" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="font-medium text-slate-200">{linkCount}</strong>{" "}
            {copy.linksStat}
          </span>
        </div>

        {/* Zone 3: Language Switch */}
        <div
          className="inline-flex items-center rounded-lg border border-slate-800 bg-[#111723] p-0.5 shrink-0"
          role="group"
          aria-label="Interface language"
        >
          <button
            type="button"
            onClick={() => onLangChange("en")}
            aria-pressed={lang === "en"}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lang === "en"
                ? "bg-indigo-500/20 text-indigo-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => onLangChange("tr")}
            aria-pressed={lang === "tr"}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lang === "tr"
                ? "bg-indigo-500/20 text-indigo-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            TR
          </button>
        </div>
      </div>
    </header>
  );
}
