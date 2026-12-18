import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/inputs';
import { Sparkles, X } from 'lucide-react';
import { permissionsApi, KeySuggestion } from '@/api/permissions.api';
import { toast } from '@/components/ui/Toast';
import { deriveCapabilityKey, inferCapabilityCategory } from '@/lib/capability-form.util';
import {
  CapabilityRequestForm,
  CapabilityRequestValue,
  deriveDisplayName,
} from './CapabilityRequestForm';

interface CreateProposalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  initialCapabilityKey?: string;
  initialCapabilityName?: string;
  initialDescription?: string;
}

function buildInitialValue(
  key = '',
  name = '',
  description = '',
): CapabilityRequestValue {
  const resolvedName = name || deriveDisplayName(key);
  return {
    key: deriveCapabilityKey(resolvedName || key),
    name: resolvedName,
    description,
    category: inferCapabilityCategory(key, resolvedName, description),
  };
}

export function CreateProposalModal({
  isOpen,
  onClose,
  onCreated,
  initialCapabilityKey = '',
  initialCapabilityName = '',
  initialDescription = '',
}: CreateProposalModalProps) {
  const [requestValue, setRequestValue] = useState<CapabilityRequestValue>(() =>
    buildInitialValue(initialCapabilityKey, initialCapabilityName, initialDescription),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [existingMatch, setExistingMatch] = useState<KeySuggestion | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setRequestValue(
      buildInitialValue(initialCapabilityKey, initialCapabilityName, initialDescription),
    );
    setExistingMatch(null);
    setIsSubmitting(false);
  }, [isOpen, initialCapabilityKey, initialCapabilityName, initialDescription]);

  if (!isOpen || !mounted) return null;

  const finalName = requestValue.name.trim();
  const derivedKey = deriveCapabilityKey(finalName);
  const descriptionOk = requestValue.description.trim().length >= 10;
  const category =
    requestValue.category ||
    inferCapabilityCategory(derivedKey, finalName, requestValue.description);
  const canSubmit =
    !isSubmitting && Boolean(finalName) && descriptionOk && !existingMatch;

  const resetAndClose = () => {
    setRequestValue(buildInitialValue());
    setExistingMatch(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalName) {
      toast.error('Capability name is required');
      return;
    }
    if (existingMatch) {
      toast.error(`${existingMatch.name} already exists in the Super App.`);
      return;
    }
    if (!descriptionOk) {
      toast.error('Explain why the capability is needed (at least 10 characters).');
      return;
    }

    const key = derivedKey;
    try {
      setIsSubmitting(true);
      const created = await permissionsApi.createProposal({
        permissionKey: key,
        permissionName: finalName,
        description: requestValue.description.trim() || `Capability proposal for ${finalName}`,
        metadata: {
          category,
          requestedSource: 'DIRECT_PROPOSAL',
        },
      });

      if (created?.duplicate) {
        toast.info(
          created.message ||
            'Someone already asked for this capability. Your account was added to that request.',
          'Already requested',
          6000,
        );
      } else {
        toast.success(`Capability proposal for '${finalName}' created successfully!`);
      }
      resetAndClose();
      onCreated();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create capability proposal');
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-md animate-in fade-in duration-200 sm:p-6">
      <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-in zoom-in-95 duration-150">
        {/* Sticky header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-500/20 bg-brand-500/10 text-brand-600 dark:text-brand-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Propose Host Capability
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Describe the host feature your MiniApp needs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close proposal form"
            className="shrink-0 rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <CapabilityRequestForm
              value={requestValue}
              onChange={setRequestValue}
              idPrefix="propose-capability"
              disabled={isSubmitting}
              descriptionMinLength={10}
              onExistingChange={setExistingMatch}
              compact
            />
          </div>

          {/* Sticky footer */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isSubmitting ? 'Submitting...' : 'Submit Proposal'}</span>
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export default CreateProposalModal;
