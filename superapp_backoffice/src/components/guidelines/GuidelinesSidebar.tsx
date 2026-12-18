"use client";

import { useRef, useEffect } from "react";
import { Search } from "lucide-react";
import { Section } from "@/types";

interface GuidelinesSidebarProps {
  sections: Section[];
  activeSection: string;
  setActiveSection: (id: string) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  activeMethodTab: "webview" | "flutter" | "native" | "deeplink";
  setActiveMethodTab: (tab: "webview" | "flutter" | "native" | "deeplink") => void;
}

const SIDEBAR_GROUPS = [
  { label: "1. Start Here", range: "01-02", ids: ["overview", "general-requirements"] },
  { label: "2. Stack & SDK Setup", range: "03-04", ids: ["methods", "sdk-contract"] },
  { label: "3. Build & Integrate", range: "05-06", ids: ["capabilities", "ux-ui-guidelines"] },
  { label: "4. Launch & Support", range: "07-09", ids: ["security-checkpoints", "validation-lifecycle", "troubleshooting"] },
];

export function GuidelinesSidebar({
  sections,
  activeSection,
  setActiveSection,
  searchQuery,
  setSearchQuery,
  activeMethodTab,
}: GuidelinesSidebarProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const sectionById = new Map(sections.map((s) => [s.id, s]));

  return (
    <aside className="hidden xl:flex flex-col w-76 2xl:w-80 shrink-0 sticky top-24 self-start max-h-[calc(100vh-7.5rem)] overflow-y-auto no-scrollbar [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] rounded-2xl border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_14px_-3px_rgba(15,23,42,0.11),0_2px_4px_-1px_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.03] dark:ring-white/[0.04] bg-white dark:bg-slate-900/95 p-4 select-none">
      {/* Search Bar */}
      <div className="relative mb-5">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search guidelines..."
          className="w-full h-9 pl-9 pr-9 text-xs rounded-xl border border-slate-300/85 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
        />
        {searchQuery ? (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Clear search"
          >
            ✕
          </button>
        ) : (
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 rounded px-1.5 leading-tight">
            /
          </span>
        )}
      </div>

      {/* Structured Navigation Tree (sourced from sections) */}
      <div className="space-y-6">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider px-3 mb-2 flex items-center justify-between">
              <span>{group.label}</span>
              <span className="text-xs font-mono text-slate-400/70">{group.range}</span>
            </div>
            <nav className="space-y-1">
              {group.ids.map((id) => {
                const sec = sectionById.get(id);
                if (!sec) return null;
                const isActive = activeSection === sec.id;
                const label = sec.shortTitle || sec.title;

                return (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    onClick={() => setActiveSection(sec.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm border-l-[3px] transition-all ${
                      isActive
                        ? "border-brand-600 dark:border-brand-400 bg-brand-500/15 dark:bg-brand-500/20 text-brand-700 dark:text-brand-200 font-semibold shadow-2xs"
                        : "border-transparent text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono text-xs shrink-0 ${
                          isActive ? "text-brand-500 dark:text-brand-400 font-bold" : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {sec.number}
                      </span>
                      <span className="truncate">{label}</span>
                    </div>
                    {sec.id === "methods" && (
                      <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 uppercase shrink-0">
                        {activeMethodTab === "webview"
                          ? "Web"
                          : activeMethodTab === "flutter"
                            ? "Flutter"
                            : activeMethodTab === "native"
                              ? "Native"
                              : "Deep Link"}
                      </span>
                    )}
                  </a>
                );
              })}
            </nav>
          </div>
        ))}
      </div>
    </aside>
  );
}
