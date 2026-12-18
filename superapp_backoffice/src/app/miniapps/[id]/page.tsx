import React, { Suspense } from 'react';
import MiniAppDetailPage from '@/components/miniapp-detail/MiniAppDetailPage';

export default function ManageMiniAppPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-brand-600" />
        </div>
      }
    >
      <MiniAppDetailPage />
    </Suspense>
  );
}
