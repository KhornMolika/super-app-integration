"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Section, IntegrationMethodTab } from "@/types";
import { GuidelinesSidebar } from "@/components/guidelines/GuidelinesSidebar";
import {
  Section01Overview,
  Section02GeneralRequirements,
  Section03Methods,
  Section04SdkContract,
  Section05Capabilities,
  Section06UxUiGuidelines,
  Section07SecurityCheckpoints,
  Section08ValidationLifecycle,
  Section09Troubleshooting,
} from "@/components/guidelines/sections";
import { ArrowRight, ArrowUp } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';

const CATEGORY_FRIENDLY_NAMES: Record<string, string> = {
  GENERAL: "Fundamentals",
  METHODS: "Integration Methods",
  CONTRACT: "SDK & Bridge Setup",
  CAPABILITIES: "Capabilities & APIs",
  DESIGN: "UI/UX & Safe Areas",
  SECURITY: "Security & Compliance",
  LIFECYCLE: "App & Version Lifecycle",
  SUPPORT: "Troubleshooting",
};

export default function GuidelinesPage() {
  const [activeSection, setActiveSection] = useState<string>("overview");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeMethodTab, setActiveMethodTab] = useState<IntegrationMethodTab>("webview");
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const mainEl = document.querySelector("main");
    const onScroll = () => {
      const y = mainEl ? mainEl.scrollTop : window.scrollY;
      setShowBackToTop(y > 320);
    };
    onScroll();
    mainEl?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      mainEl?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Hash & Query Parameter Deep Linking
  useEffect(() => {
    const handleDeepLink = () => {
      if (typeof window === "undefined") return;

      const params = new URLSearchParams(window.location.search);
      const methodParam = params.get("method");
      if (
        methodParam &&
        ["webview", "artifact", "source", "flutter", "native", "deeplink"].includes(methodParam)
      ) {
        const mapped = methodParam === "artifact" || methodParam === "source" ? "flutter" : methodParam;
        setActiveMethodTab(mapped as IntegrationMethodTab);
        setActiveSection("methods");
      }

      const hash = window.location.hash.replace("#", "");
      if (hash === "domain-verification") {
        setActiveMethodTab("webview");
        setActiveSection("methods");
        setTimeout(() => {
          const el = document.getElementById("domain-verification");
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 150);
      } else if (hash) {
        setTimeout(() => {
          const el = document.getElementById(hash);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 150);
      }
    };

    handleDeepLink();
    window.addEventListener("hashchange", handleDeepLink);
    return () => window.removeEventListener("hashchange", handleDeepLink);
  }, []);

  // ScrollSpy for Active Section (deterministic for both short and tall sections)
  useEffect(() => {
    const mainEl = document.querySelector("main");
    let rafId = 0;

    const updateActiveFromScroll = () => {
      rafId = 0;
      const sectionElements = Array.from(
        document.querySelectorAll<HTMLElement>("section[data-guideline-section]")
      );
      if (sectionElements.length === 0) return;

      const atBottom = mainEl
        ? mainEl.scrollTop + mainEl.clientHeight >= mainEl.scrollHeight - 24
        : window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24;

      if (atBottom) {
        setActiveSection(sectionElements[sectionElements.length - 1].id);
        return;
      }

      // Trigger line right below the sticky header/tech-stack bar
      const triggerY = 210;
      let currentId = sectionElements[0].id;
      for (const el of sectionElements) {
        if (el.getBoundingClientRect().top <= triggerY) {
          currentId = el.id;
        } else {
          break;
        }
      }
      setActiveSection(currentId);
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateActiveFromScroll);
    };

    updateActiveFromScroll();
    mainEl?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      mainEl?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, [searchQuery]);

  const sections: Section[] = useMemo(
    () => [
      {
        id: "overview",
        number: "01",
        title: "Overview & Ecosystem Roles",
        shortTitle: "Overview & Roles",
        category: "GENERAL",
        summary:
          "Runtime mental model, 3-step integration roadmap, and architectural boundaries.",
        badge: "Core Governance",
        content: <Section01Overview activeMethodTab={activeMethodTab} />,
      },
      {
        id: "general-requirements",
        number: "02",
        title: "General Integration Requirements",
        shortTitle: "General Requirements",
        category: "GENERAL",
        summary:
          "Global conventions, naming syntax, SemVer rules, and environment segregation.",
        content: <Section02GeneralRequirements activeMethodTab={activeMethodTab} />,
      },
      {
        id: "methods",
        number: "03",
        title: "Supported Integration Methods",
        shortTitle: "Integration Methods",
        category: "METHODS",
        summary:
          "Pick your framework: step-by-step guides for WebView, Flutter Package, Native SDK, and Deep Link.",
        badge: "4 Methods",
        content: (
          <Section03Methods
            activeMethodTab={activeMethodTab}
            setActiveMethodTab={setActiveMethodTab}
          />
        ),
      },
      {
        id: "sdk-contract",
        number: "04",
        title: "SDK & Bridge Setup",
        shortTitle: "SDK & Bridge Setup",
        category: "CONTRACT",
        summary:
          "Scoped registry setup, bridge API interfaces, authentication & authorization, and strict runtime prohibitions.",
        content: (
          <Section04SdkContract
            activeMethodTab={activeMethodTab}
            setActiveMethodTab={setActiveMethodTab}
          />
        ),
      },
      {
        id: "capabilities",
        number: "05",
        title: "Platform Capabilities Catalog",
        shortTitle: "Capabilities & APIs",
        category: "CAPABILITIES",
        summary:
          "Standardized SuperApp host capabilities, catalog resolution, bridge governance, and approval rules.",
        badge: "API Catalog",
        content: (
          <Section05Capabilities
            activeMethodTab={activeMethodTab}
            setActiveMethodTab={setActiveMethodTab}
          />
        ),
      },
      {
        id: "ux-ui-guidelines",
        number: "06",
        title: "MiniApp UX/UI & Screen Design System",
        shortTitle: "UI/UX & Safe Areas",
        category: "DESIGN",
        summary:
          "Viewport anatomy, capsule reserved zones, safe insets, touch targets, and visual DOs/DON'Ts.",
        badge: "Design Standards",
        content: <Section06UxUiGuidelines />,
      },
      {
        id: "security-checkpoints",
        number: "07",
        title: "Security Checkpoints & Automated Scanners",
        shortTitle: "Security & Compliance",
        category: "SECURITY",
        summary:
          "Gitleaks secrets detection, Semgrep SAST rules, Trivy SCA, OWASP ZAP DAST, and ClamAV quarantine.",
        badge: "Zero Trust Gate",
        content: <Section07SecurityCheckpoints activeMethodTab={activeMethodTab} />,
      },
      {
        id: "validation-lifecycle",
        number: "08",
        title: "App Status & Version Lifecycle",
        shortTitle: "App & Version Lifecycle",
        category: "LIFECYCLE",
        summary:
          "App Status (Draft, Live, Suspended, Archived) and simplified Version Status flow from DRAFT through PENDING_REVIEW, TESTING, READY_TO_PUBLISH, and ACTIVE.",
        content: <Section08ValidationLifecycle />,
      },
      {
        id: "troubleshooting",
        number: "09",
        title: "Troubleshooting & Common Failure Remedies",
        shortTitle: "Troubleshooting",
        category: "SUPPORT",
        summary:
          "Actionable solutions for frequent validation errors, dependency conflicts, and bridge misconfigurations.",
        content: <Section09Troubleshooting activeMethodTab={activeMethodTab} />,
      },
    ],
    [activeMethodTab]
  );

  const filteredSections = useMemo(() => {
    if (!searchQuery) return sections;
    const q = searchQuery.toLowerCase();
    return sections.filter(
      (sec) => sec.title.toLowerCase().includes(q) || sec.summary.toLowerCase().includes(q)
    );
  }, [sections, searchQuery]);

  const scrollToTop = () => {
    const mainEl = document.querySelector("main");
    if (mainEl && mainEl.scrollTop > 0) {
      mainEl.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto min-w-0 pb-16">
      {/* Main Content + Right Guideline Sidebar (Left Nav Menu stays visible from Backoffice shell) */}
      <div className="flex items-start gap-6 xl:gap-8">
        {/* Center Content Area */}
        <div className="flex-1 min-w-0">
          <div className="w-full min-w-0">
            {/* Clean Page Header */}
            <div className="mb-8">
              <PageHeader
                title="FSA SuperApp Developer Guidelines"
                description="Build, test in sandbox, and integrate your MiniApp. Choose your tech stack below for installation commands, live code contracts, and UX/UI rules."
                actions={
                  <Link
                    href="/miniapps/register"
                    className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm shadow-sm transition inline-flex items-center gap-2 shrink-0"
                  >
                    <span>Register MiniApp</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                }
              />
            </div>

            {/* Sticky Global Tech Stack Focus Bar */}
            <div className="sticky top-24 z-[5] mb-10 px-4 py-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-300/85 dark:border-slate-700/80 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.1),0_1px_3px_0_rgba(15,23,42,0.05)] dark:shadow-lg dark:shadow-black/25 ring-1 ring-slate-900/[0.04] dark:ring-white/[0.04] flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Active Tech Stack:
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {activeMethodTab === "webview" && "WebView MiniApp (React / Vue / HTML5)"}
                  {activeMethodTab === "flutter" && "Flutter Modular Package (Dart)"}
                  {activeMethodTab === "native" && "Native Mobile SDK (Kotlin / Swift)"}
                  {activeMethodTab === "deeplink" && "Deep Link Protocol (External App)"}
                </span>
              </div>

              <div className="inline-flex items-center rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex-wrap">
                {[
                  { id: "webview", label: "WebView" },
                  { id: "flutter", label: "Flutter" },
                  { id: "native", label: "Native" },
                  { id: "deeplink", label: "Deep Link" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setActiveMethodTab(m.id as any);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activeMethodTab === m.id
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sections Content */}
            {filteredSections.length === 0 ? (
              <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/95 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  No guidelines matched &ldquo;{searchQuery}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
                >
                  Clear search filter
                </button>
              </div>
            ) : (
              filteredSections.map((sec, index) => (
                <section key={sec.id} id={sec.id} data-guideline-section={sec.id} className="scroll-mt-40 mb-20">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm font-mono font-bold text-brand-600 dark:text-brand-400">
                      Section {sec.number}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <span className="text-sm font-medium text-slate-500 uppercase tracking-wider">
                      {CATEGORY_FRIENDLY_NAMES[sec.category] || sec.category}
                    </span>
                    {sec.badge && (
                      <span className="ml-auto text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                        {sec.badge}
                      </span>
                    )}
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-3">
                    {sec.title}
                  </h2>
                  <p className="text-base text-slate-500 dark:text-slate-400 mb-8 leading-relaxed">
                    {sec.summary}
                  </p>

                  {/* Section Content */}
                  <div className="pt-2">{sec.content}</div>

                  {/* Subtle Divider */}
                  {index !== filteredSections.length - 1 && (
                    <div className="mt-20 h-px bg-slate-200/80 dark:bg-slate-800 w-full" />
                  )}
                </section>
              ))
            )}
          </div>
        </div>

        {/* Right Sticky Guideline Navigation Bar */}
        <GuidelinesSidebar
          sections={sections}
          activeSection={activeSection}
          setActiveSection={setActiveSection}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          activeMethodTab={activeMethodTab}
          setActiveMethodTab={setActiveMethodTab}
        />
      </div>

      {/* Floating Back-to-Top Button */}
      {showBackToTop && (
        <button
          type="button"
          onClick={scrollToTop}
          aria-label="Back to top"
          title="Back to top"
          className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shadow-lg shadow-brand-600/25 transition-all cursor-pointer animate-in fade-in zoom-in-95 duration-150"
        >
          <ArrowUp className="w-4 h-4" />
          <span>Top</span>
        </button>
      )}
    </div>
  );
}
