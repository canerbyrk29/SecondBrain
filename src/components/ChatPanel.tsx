import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  BookOpen,
  ExternalLink,
  Loader2,
  RotateCcw,
  Send,
} from "lucide-react";
import { isSafeExternalUrl } from "../../convex/lib/text";
import type { ChatMessageRecord } from "../lib/seedData";
import type { UIStrings } from "../lib/i18n";

interface ChatPanelProps {
  messages: ChatMessageRecord[];
  isAsking: boolean;
  onAsk: (question: string) => void;
  onClearChat: () => void;
  onJumpToNote: (noteId: string) => void;
  copy: UIStrings;
}

export function ChatPanel({
  messages,
  isAsking,
  onAsk,
  onClearChat,
  onJumpToNote,
  copy,
}: ChatPanelProps) {
  const [question, setQuestion] = useState("");
  const transcriptRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (messages.length === 0 && !isAsking) return;
    const container = transcriptRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [messages.length, isAsking]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isAsking) return;
    onAsk(trimmed);
    setQuestion("");
  };

  return (
    <aside
      aria-label={copy.chatHeading}
      className="flex h-full min-h-0 flex-col rounded-xl border border-slate-800/90 bg-[#111723] overflow-hidden"
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-3.5 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-100 truncate">
            {copy.chatHeading}
          </h2>
          <p className="text-xs text-slate-400 truncate">{copy.chatSubtitle}</p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:bg-slate-800/70 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.chatClear}</span>
          </button>
        )}
      </div>

      {/* Scrollable Transcript */}
      <div
        ref={transcriptRef}
        data-testid="chat-transcript"
        className="workspace-scroll flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center py-6">
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-100">
                {copy.chatEmptyHeading}
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                {copy.chatEmptyBody}
              </p>
            </div>

            <div className="mt-5 space-y-2">
              {copy.starterQuestions.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onAsk(prompt)}
                  disabled={isAsking}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-[#0B0F17]/70 px-3.5 py-2.5 text-left text-xs text-slate-300 transition-colors hover:border-indigo-500/50 hover:text-indigo-200 disabled:opacity-50 cursor-pointer"
                >
                  <span>{prompt}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === "user") {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[88%] rounded-xl bg-indigo-500/15 border border-indigo-500/25 px-3.5 py-2.5 text-sm leading-relaxed text-slate-100">
                    {msg.content}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                data-testid="assistant-message"
                data-answer-mode={msg.answerMode ?? "extractive"}
                data-retrieval={msg.retrieval ?? "convex_fallback"}
                className="space-y-3"
              >
                {/* Provenance line (clean unboxed monospace metadata) */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-400">
                  <span className="text-indigo-300">
                    answerMode: {msg.answerMode ?? "extractive"}
                  </span>
                  <span className="text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    retrieval: {msg.retrieval ?? "convex_fallback"}
                  </span>
                </div>

                {/* Assistant Answer Prose */}
                <div className="text-sm leading-relaxed text-slate-200 whitespace-pre-line">
                  {msg.content}
                </div>

                {/* Clickable Source Cards */}
                {msg.citations.length > 0 && (
                  <div className="border-t border-slate-800/80 pt-2.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <BookOpen className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span>{copy.chatSourcesHeading}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        ({msg.citations.length})
                      </span>
                    </div>

                    <div className="divide-y divide-slate-800/70 rounded-lg border border-slate-800/80 bg-[#0B0F17]/75">
                      {msg.citations.map((citation, idx) => {
                        const safeSourceUrl = isSafeExternalUrl(citation.sourceUrl)
                          ? citation.sourceUrl
                          : null;

                        return (
                          <div
                            key={`${msg.id}-${citation.noteId}-${idx}`}
                            className="p-3 space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onJumpToNote(citation.noteId)}
                                className="text-left text-xs font-semibold text-indigo-300 hover:text-indigo-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 cursor-pointer"
                              >
                                [{idx + 1}] {citation.title}
                              </button>
                            </div>

                            <p className="text-xs leading-relaxed text-slate-400 line-clamp-2">
                              {citation.snippet}
                            </p>

                            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] font-medium">
                              <button
                                type="button"
                                onClick={() => onJumpToNote(citation.noteId)}
                                className="inline-flex items-center gap-1 text-slate-300 hover:text-indigo-300 transition-colors cursor-pointer"
                              >
                                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                                <span>{copy.jumpToNote}</span>
                              </button>

                              {safeSourceUrl && (
                                <a
                                  href={safeSourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 transition-colors"
                                >
                                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  <span>{copy.openSource}</span>
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {isAsking && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" aria-hidden="true" />
            <span>{copy.thinkingLabel}</span>
          </div>
        )}
      </div>

      {/* Chat Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-800/80 bg-[#0E1420] p-3.5 shrink-0"
      >
        <div className="flex items-center gap-2">
          <label htmlFor="rag-chat-input" className="sr-only">
            {copy.chatPlaceholder}
          </label>
          <input
            id="rag-chat-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={copy.chatPlaceholder}
            disabled={isAsking}
            className="flex-1 rounded-lg border border-slate-800 bg-[#0B0F17] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500/70 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 transition-colors"
          />
          <button
            type="submit"
            disabled={!question.trim() || isAsking}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.chatSend}</span>
          </button>
        </div>
      </form>
    </aside>
  );
}
