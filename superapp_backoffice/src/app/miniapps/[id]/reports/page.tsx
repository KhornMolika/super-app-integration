'use client';

import { useEffect, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

function RedirectToSecurityContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const id = params?.id as string;
    if (id) {
      const ver = searchParams?.get('version');
      const target = ver ? `/miniapps/${id}/security?version=${encodeURIComponent(ver)}` : `/miniapps/${id}/security`;
      router.replace(target);
    }
  }, [params, searchParams, router]);

  return <LoadingScreen title="Redirecting..." subtitle="Opening security & validation report" />;
}

export default function RedirectToSecurityPage() {
  return (
    <Suspense
      fallback={<LoadingScreen title="Redirecting..." subtitle="Opening security & validation report" />}
    >
      <RedirectToSecurityContent />
    </Suspense>
  );
}
