import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { fetchLocalHealth } from '@/lib/api/client';
import { formatNumber } from '@/lib/utils';
import type { UsageSummary } from '@/types';

export function ConfigBanner({
  isSupabaseConfigured,
  isAuthenticated,
  usage,
}: {
  isSupabaseConfigured: boolean;
  isAuthenticated: boolean;
  usage?: UsageSummary | null;
}) {
  const { data: localHealth } = useQuery({
    queryKey: ['local-health'],
    queryFn: fetchLocalHealth,
    staleTime: 15_000,
    retry: false,
  });

  if (localHealth?.ok && !isAuthenticated) {
    if (localHealth.aiConfigured) return null;
    return (
      <div
        role="status"
        className="mx-auto mb-4 flex max-w-5xl items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100"
      >
        <span className="inline-flex items-center gap-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Rewriting is temporarily unavailable. <Link to="/detector" className="font-semibold underline">Check AI</Link> is ready</span>
        </span>
      </div>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <div
        role="status"
        className="mx-auto mb-5 flex max-w-5xl items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
      >
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="leading-relaxed">
            Backend service is offline. Rewriting and document scanning will resume once the service reconnects.
          </p>
        </div>
      </div>
    );
  }

  if (isAuthenticated && usage) {
    const low = usage.remainingWords < 500;
    return (
      <div className="mx-auto mb-5 flex max-w-5xl flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/90 px-4 py-2 text-xs shadow-sm">
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          {usage.aiConfigured === false ? (
            <>
              <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
              <span className="text-amber-700 dark:text-amber-300">Rewriting service is not configured yet</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>Rewriting ready</span>
            </>
          )}
        </span>
        <span className={low ? 'font-semibold text-amber-600 dark:text-amber-400' : 'font-medium text-foreground'}>
          {formatNumber(usage.remainingWords)}{' '}
          <span className="font-normal text-muted-foreground">
            / {formatNumber(usage.monthlyAllowance)} words remaining this month
          </span>
        </span>
      </div>
    );
  }

  return null;
}
