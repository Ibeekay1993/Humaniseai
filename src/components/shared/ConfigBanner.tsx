import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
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
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>Rewriting unavailable. <Link to="/detector" className="font-semibold underline">Check AI</Link> is ready.</span>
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
            Local API server is offline. Run <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px] dark:bg-amber-900/60">npm run server</code> (port 8787) to enable Groq, Modal, PDF/DOCX extraction, and AI Detection.
          </p>
        </div>
        <Link to="/settings" className="shrink-0 font-semibold underline">Settings</Link>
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
              <span className="text-amber-700 dark:text-amber-300">Server AI_API_KEY not configured yet.</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>AI processing ready</span>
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
