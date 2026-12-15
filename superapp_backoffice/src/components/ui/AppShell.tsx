"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppSidebar } from "@/components/ui/AppSidebar";
import { HeaderProfile } from "@/components/ui/HeaderProfile";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { SidebarProvider, useSidebar } from "@/components/ui/SidebarContext";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import SandboxBuildStatusIndicator from "@/components/ui/SandboxBuildStatusIndicator";
import { SystemHealthIndicator } from "@/components/ui/SystemHealthIndicator";
import { DownloadApkButton } from "@/components/ui/DownloadApkButton";

// Routes that must be displayed standalone outside the authenticated dashboard shell
const STANDALONE_ROUTES = [
  "/login",
  "/signup",
  "/verify-otp",
  "/forgot-password",
  "/legal",
  "/change-password",
];

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  const isStandalone = STANDALONE_ROUTES.some(
    (route) =>
      pathname === route ||
      pathname?.startsWith(`${route}/`) ||
      pathname?.startsWith(`${route}?`),
  );

  // Client-side route protection: redirect unauthenticated users to login
  useEffect(() => {
    if (!isStandalone && !isLoading && !isAuthenticated) {
      const redirectParam =
        pathname && pathname !== "/"
          ? `?redirect=${encodeURIComponent(pathname)}&expired=true`
          : "?expired=true";
      router.replace(`/login${redirectParam}`);
    }
  }, [isStandalone, isLoading, isAuthenticated, pathname, router]);

  // Track in-app navigation count to enable smart back button behavior
  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as any).__superapp_nav_count =
        ((window as any).__superapp_nav_count || 0) + 1;
    }
  }, [pathname]);

  // Unauthenticated / Auth / Standalone Pages (Login, Sign-Up, Guidelines, Legal)
  if (isStandalone) {
    return (
      <div className="h-screen w-full overflow-y-auto bg-slate-950 text-foreground">
        {children}
      </div>
    );
  }

  // Loading state while verifying session on protected routes
  if (isLoading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center animate-pulse">
            <span className="font-bold text-brand-400 text-lg">FSA</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
            <div className="w-2 h-2 rounded-full bg-brand-500 animate-ping" />
            <span>Verifying session authorization...</span>
          </div>
        </div>
      </div>
    );
  }

  // Guard against flash of protected dashboard content before redirect completes
  if (!isAuthenticated) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center animate-pulse">
            <span className="font-bold text-brand-400 text-sm">FSA</span>
          </div>
          <span className="text-xs text-slate-400 font-medium">Redirecting to sign in...</span>
        </div>
      </div>
    );
  }

  // Authenticated Dashboard Layout with Sidebar and Navigation Header
  return (
    <SidebarProvider>
      <div className="flex h-screen overflow-hidden text-foreground transition-colors duration-300">
        <AppSidebar />

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col h-full overflow-y-auto relative bg-slate-50 dark:bg-slate-900 transition-colors duration-300 min-w-0">
          <header className="sticky top-0 z-10 min-h-[4.5rem] py-3 flex items-center px-4 sm:px-6 lg:px-8 border-b border-slate-200/60 dark:border-slate-800/60 shadow-xs bg-white/70 dark:bg-slate-900/70 backdrop-blur-md">
            <div className="flex items-center gap-2.5 min-w-0 pr-4">
              <MobileMenuButton />
              <h2 className="text-sm sm:text-base font-semibold text-slate-800 dark:text-slate-100 tracking-tight whitespace-nowrap truncate">
                <span className="hidden xl:inline">
                  FinTech Center of General Secretariat of FSA
                </span>
                <span className="xl:hidden">FinTech Center FSA</span>
              </h2>
            </div>
            <div className="ml-auto flex items-center space-x-2 sm:space-x-3 shrink-0">
              <DownloadApkButton />
              <SystemHealthIndicator />
              <SandboxBuildStatusIndicator />
              <NotificationBell />
              <ThemeToggle />
              <div className="h-6 w-px bg-slate-200 dark:bg-slate-700/80 mx-1" />
              <HeaderProfile />
            </div>
          </header>
          <div className="p-4 sm:p-6 lg:p-8 w-full min-w-0">
            {children}
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
}

function MobileMenuButton() {
  const { isMobileOpen, toggleMobileSidebar } = useSidebar();
  return (
    <button
      type="button"
      onClick={toggleMobileSidebar}
      aria-label={isMobileOpen ? "Close navigation menu" : "Open navigation menu"}
      aria-expanded={isMobileOpen}
      className="md:hidden p-2 -ml-1 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
    >
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        {isMobileOpen ? (
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        ) : (
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        )}
      </svg>
    </button>
  );
}
