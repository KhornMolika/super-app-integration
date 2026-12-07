"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Lock, Save } from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { usePrototype } from "@/components/PrototypeProvider";

export default function EditMiniAppInfoPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { miniApps, updateMiniApp, notify } = usePrototype();

  const app = useMemo(
    () => miniApps.find((m) => m.id === id) ?? miniApps[0],
    [miniApps, id]
  );

  const [name, setName] = useState(app.name);
  const [tagline, setTagline] = useState(app.tagline);
  const [description, setDescription] = useState(app.description);
  const [supportEmail, setSupportEmail] = useState(app.supportEmail);
  const [telegramId, setTelegramId] = useState(app.teamTelegramChatId);
  const [termsUrl, setTermsUrl] = useState(app.termsUrl);
  const [privacyUrl, setPrivacyUrl] = useState(app.privacyPolicyUrl);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateMiniApp(app.id, (prev) => ({
      ...prev,
      name,
      tagline,
      description,
      supportEmail,
      teamTelegramChatId: telegramId,
      termsUrl,
      privacyPolicyUrl: privacyUrl,
      updatedAt: "Just now",
      activity: [
        {
          id: `edit-${Date.now()}`,
          actor: prev.ownerName,
          action: "Updated Store Metadata",
          detail: "Listing & legal info updated (no re-scan required)",
          time: "Just now",
        },
        ...prev.activity,
      ],
    }));
    notify("Store metadata saved · Active release untouched");
    router.push(`/miniapps/${app.id}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFAF5] dark:bg-[#131B0A]">
      <TopNav />

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="pb-6 hairline-b">
          <Link
            href={`/miniapps/${app.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white mb-3"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to {app.name}
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Edit Information
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Update store listing, support contacts, and legal links. Does not
            reset approvals or trigger a security scan.
          </p>
        </div>

        <form
          onSubmit={handleSave}
          className="divide-y divide-slate-200/80 dark:divide-slate-800"
        >
          {/* App Listing */}
          <div className="py-6 space-y-4">
            <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">
              1. App Listing
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Display Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Tagline
              </label>
              <input
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Support & Team */}
          <div className="py-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <h2 className="sm:col-span-2 text-xs font-mono uppercase tracking-wider text-slate-400">
              2. Support & Team
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Support Email
              </label>
              <input
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Team Telegram Chat ID
              </label>
              <input
                value={telegramId}
                onChange={(e) => setTelegramId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-mono focus:border-brand-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Legal */}
          <div className="py-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <h2 className="sm:col-span-2 text-xs font-mono uppercase tracking-wider text-slate-400">
              3. Legal & Compliance
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Terms of Service URL
              </label>
              <input
                value={termsUrl}
                onChange={(e) => setTermsUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mono focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Privacy Policy URL
              </label>
              <input
                value={privacyUrl}
                onChange={(e) => setPrivacyUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-mono focus:border-brand-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Locked Identity */}
          <div className="py-6">
            <h2 className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-slate-400 mb-3">
              <Lock className="w-3.5 h-3.5" />
              4. Identity (Read-Only)
            </h2>
            <div className="grid grid-cols-3 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">App ID</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {app.appId}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Organization</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {app.organization}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Integration Method</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {app.method}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-6 flex items-center justify-end gap-2.5">
            <Link
              href={`/miniapps/${app.id}`}
              className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </Link>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
            >
              <Save className="w-3.5 h-3.5" />
              Save Changes
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
