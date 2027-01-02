"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import {
  BookOpen,
  FileText,
  Search,
  X,
  Sparkles,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { ParsedDocument, SourceBlock } from "@/lib/schemas/ingestion";
import type { ClutchNote, PublishedHandout } from "@/lib/schemas/notes";
import { NoteRenderer } from "@/components/notes/note-renderer";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n/context";

export function DocumentViewer({
  document,
  note,
  noteSources,
  onNoteUpdated,
  onResetNote,
  canExportPdf,
  onUpgradeClick,
  highlightedSourceId,
  highlightedExcerpt,
  onSelectSource,
  onAskCoachAboutSource,
  onOpenUpload,
  onRescanPage,
  onRescanRemaining,
  rescanningPages,
}: {
  document: ParsedDocument | null;
  note?: ClutchNote | PublishedHandout | null;
  noteSources?: SourceBlock[];
  onNoteUpdated?: (updatedNote: ClutchNote | PublishedHandout) => void;
  onResetNote?: () => void;
  canExportPdf?: boolean;
  onUpgradeClick?: () => void;
  highlightedSourceId?: string | null;
  highlightedExcerpt?: string | null;
  onSelectSource?: (sourceId: string) => void;
  onAskCoachAboutSource?: (source: SourceBlock) => void;
  onOpenUpload?: () => void;
  onRescanPage?: (pageNumber: number) => void | Promise<void>;
  onRescanRemaining?: (pageNumbers: number[]) => void | Promise<void>;
  rescanningPages?: number[];
}) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<"note" | "sources">("note");
  const prevNoteRef = useRef<ClutchNote | PublishedHandout | null | undefined>(note);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const sourceRefs = useRef<Map<string, HTMLElement>>(new Map());

  useEffect(() => {
    const hadNote = Boolean(prevNoteRef.current);
    const hasNote = Boolean(note);
    prevNoteRef.current = note;
    if (!hadNote && hasNote) {
      setActiveTab("note");
    }
  }, [note]);

  // Auto-switch to source slides and scroll active source block into view when cited
  useEffect(() => {
    if (!highlightedSourceId) return;
    setActiveTab("sources");
    const element = sourceRefs.current.get(highlightedSourceId);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightedSourceId]);

  const filteredSources = useMemo(() => {
    if (!document) return [];
    if (!search.trim()) return document.sources;
    const query = search.toLowerCase();
    return document.sources.filter(
      (s) =>
        s.label.toLowerCase().includes(query) ||
        s.text.toLowerCase().includes(query),
    );
  }, [document, search]);

  const copyText = (source: SourceBlock) => {
    void navigator.clipboard?.writeText(source.text);
    setCopiedId(source.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const tabBar = (
    <div
      className="flex items-center gap-1 p-1 border-b border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/80 shrink-0"
      role="tablist"
      aria-label={t.docViewer.viewerAria}
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === "note"}
        onClick={() => setActiveTab("note")}
        className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
          activeTab === "note"
            ? "bg-white dark:bg-stone-800 text-[#1c211a] dark:text-stone-100 shadow-xs border border-stone-200/80 dark:border-stone-700"
            : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
        }`}
      >
        <Sparkles size={13} aria-hidden="true" />
        <span>{t.docViewer.noteTab}</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === "sources"}
        onClick={() => setActiveTab("sources")}
        className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
          activeTab === "sources"
            ? "bg-white dark:bg-stone-800 text-[#1c211a] dark:text-stone-100 shadow-xs border border-stone-200/80 dark:border-stone-700"
            : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
        }`}
      >
        <FileText size={13} aria-hidden="true" />
        <span>{t.docViewer.sourcesTab}</span>
      </button>
    </div>
  );

  if (activeTab === "note") {
    return (
      <aside className="doc-viewer flex flex-col" aria-label={t.docViewer.viewerAria}>
        {tabBar}
        {note ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-3">
            <NoteRenderer
              note={note}
              sources={noteSources && noteSources.length > 0 ? noteSources : document?.sources ?? []}
              onNoteUpdated={onNoteUpdated}
              onReset={onResetNote ?? (() => {})}
              canExportPdf={canExportPdf}
              onUpgradeClick={onUpgradeClick}
            />
          </div>
        ) : (
          <div className="doc-empty-state flex-1">
            <div className="doc-empty-icon">
              <Sparkles size={32} />
            </div>
            <h3>{t.docViewer.noNoteTitle}</h3>
            <p>{t.docViewer.noNoteDesc}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {onOpenUpload && (
                <Button onClick={onOpenUpload} size="sm" className="cursor-pointer">
                  <Sparkles size={14} />
                  {t.docViewer.generateNoteBtn}
                </Button>
              )}
              {document && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab("sources")}
                  className="cursor-pointer"
                >
                  <FileText size={14} />
                  {t.docViewer.viewSourcesBtn}
                </Button>
              )}
            </div>
          </div>
        )}
      </aside>
    );
  }

  if (!document) {
    return (
      <aside className="doc-viewer doc-viewer-empty flex flex-col" aria-label={t.docViewer.viewerAria}>
        {tabBar}
        <div className="doc-empty-state flex-1">
          <div className="doc-empty-icon">
            <FileText size={36} />
          </div>
          <h3>{t.docViewer.emptyTitle}</h3>
          <p>{t.docViewer.emptyDesc}</p>
          {onOpenUpload && (
            <Button onClick={onOpenUpload} size="sm">
              <Sparkles size={14} />
              {t.docViewer.uploadDocBtn}
            </Button>
          )}
        </div>
      </aside>
    );
  }

  return (
    <aside className="doc-viewer flex flex-col" aria-label={`${t.docViewer.viewerAria}: ${document.fileName}`}>
      {tabBar}
      <header className="doc-header">
        <div className="doc-title-row">
          <div className="doc-badge-group">
            <span className="doc-format-badge">{document.format.toUpperCase()}</span>
            <span className="doc-sources-count">
              {document.sources.length} {document.pageCount ? t.docViewer.pagesWord : t.docViewer.sectionsWord}
            </span>
          </div>
          <h2 className="doc-filename" title={document.fileName}>
            {document.fileName}
          </h2>
        </div>

        <div className="doc-search-bar">
          <Search size={14} className="doc-search-icon" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.docViewer.searchPlaceholder}
            aria-label={t.docViewer.searchAria}
            className="doc-search-input"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="doc-search-clear"
              aria-label={t.docViewer.clearSearchAria}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </header>

      {document.visionBanner && (
        <div
          className="doc-vision-banner px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between gap-3"
          role="status"
        >
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-amber-600 font-semibold" aria-hidden="true">
              ⚠️
            </span>
            <span className="font-medium">{document.visionBanner}</span>
          </div>
          {onRescanRemaining && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs px-2.5 bg-white dark:bg-amber-900 border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-800 shrink-0 cursor-pointer"
              onClick={() => {
                const remaining = document.pageVisionStatus
                  ? Object.values(document.pageVisionStatus)
                      .filter((p) => p.flagged && !p.processed)
                      .map((p) => p.page)
                  : [];
                void onRescanRemaining(remaining);
              }}
              disabled={Boolean(rescanningPages && rescanningPages.length > 0)}
            >
              Re-scan Remaining
            </Button>
          )}
        </div>
      )}

      <div className="doc-blocks-container" role="feed" aria-label={t.docViewer.sourceBlocksAria}>
        {filteredSources.length === 0 ? (
          <div className="doc-no-matches">
            <p>{t.docViewer.noMatchesPrefix} &ldquo;{search}&rdquo;</p>
            <Button variant="ghost" size="sm" onClick={() => setSearch("")}>
              {t.docViewer.clearFilter}
            </Button>
          </div>
        ) : (
          filteredSources.map((source) => {
            const isHighlighted = highlightedSourceId === source.id;
            const isExpanded = !!expandedIds[source.id];
            const isLong = source.text.length > 500;
            const displayText =
              isLong && !isExpanded ? source.text.slice(0, 480) + "…" : source.text;

            return (
              <article
                key={source.id}
                ref={(el) => {
                  if (el) sourceRefs.current.set(source.id, el);
                  else sourceRefs.current.delete(source.id);
                }}
                id={`source-${source.id}`}
                className={`doc-block ${isHighlighted ? "doc-block-active" : ""}`}
                onClick={() => onSelectSource?.(source.id)}
              >
                <div className="doc-block-header">
                  <span className="doc-block-label">
                    <BookOpen size={13} />
                    {source.label}
                  </span>
                  <div className="doc-block-actions" onClick={(e) => e.stopPropagation()}>
                    {document.format === "pdf" && onRescanPage && (() => {
                      const match = source.id.match(/^page-(\d+)$/i);
                      const pageNum = match ? parseInt(match[1], 10) : null;
                      if (pageNum === null) return null;
                      const isRescanning = Boolean(rescanningPages?.includes(pageNum));
                      return (
                        <button
                          type="button"
                          className="doc-block-btn"
                          title="Re-scan with Vision"
                          aria-label={`Re-scan page ${pageNum} with Vision`}
                          disabled={isRescanning}
                          onClick={() => void onRescanPage(pageNum)}
                        >
                          {isRescanning ? (
                            <span className="spinner h-3 w-3 inline-block animate-spin" />
                          ) : (
                            <Sparkles size={12} />
                          )}
                          <span>Re-scan with Vision</span>
                        </button>
                      );
                    })()}
                    {onAskCoachAboutSource && (
                      <button
                        className="doc-block-btn"
                        title={t.docViewer.askCoachTooltip}
                        aria-label={`${t.docViewer.askCoachBtn}: ${source.label}`}
                        onClick={() => onAskCoachAboutSource(source)}
                      >
                        <Sparkles size={12} />
                        <span>{t.docViewer.askCoachBtn}</span>
                      </button>
                    )}
                    <button
                      className="doc-block-btn"
                      title={t.docViewer.copyTextTooltip}
                      aria-label={t.docViewer.copyTextTooltip}
                      onClick={() => copyText(source)}
                    >
                      {copiedId === source.id ? (
                        <Check size={12} className="text-green-600" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  </div>
                </div>

                <div className="doc-block-content">
                  {highlightedExcerpt && isHighlighted ? (
                    <RenderHighlightedText
                      fullText={displayText}
                      excerpt={highlightedExcerpt}
                    />
                  ) : (
                    <p>{displayText}</p>
                  )}
                </div>

                {isLong && (
                  <button
                    className="doc-block-expand-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpand(source.id);
                    }}
                  >
                    {isExpanded ? (
                      <>
                        <ChevronUp size={12} /> {t.docViewer.showLess}
                      </>
                    ) : (
                      <>
                        <ChevronDown size={12} /> {t.docViewer.readMore}
                      </>
                    )}
                  </button>
                )}
              </article>
            );
          })
        )}
      </div>
    </aside>
  );
}

function RenderHighlightedText({
  fullText,
  excerpt,
}: {
  fullText: string;
  excerpt: string;
}) {
  const normFull = fullText.toLowerCase();
  const normEx = excerpt.trim().toLowerCase();
  const matchIndex = normFull.indexOf(normEx);

  if (matchIndex === -1) {
    return <p>{fullText}</p>;
  }

  const before = fullText.slice(0, matchIndex);
  const match = fullText.slice(matchIndex, matchIndex + excerpt.length);
  const after = fullText.slice(matchIndex + excerpt.length);

  return (
    <p>
      {before}
      <mark className="doc-excerpt-mark">{match}</mark>
      {after}
    </p>
  );
}
