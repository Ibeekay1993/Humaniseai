import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, History, Repeat2, Settings, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/input';
import { useAuth } from '@/features/authentication/AuthContext';
import { fetchUsageSummary, fetchUsageTransactions, fetchWritingHistory } from '@/lib/api/client';
import { supabaseConfigMessage } from '@/lib/supabase/client';
import { formatDateTime, formatNumber } from '@/lib/utils';

export function DashboardPage() {
  const { user, isConfigured } = useAuth();

  const { data: usage } = useQuery({
    queryKey: ['usage', user?.id],
    queryFn: fetchUsageSummary,
    enabled: Boolean(isConfigured && user),
  });

  const { data: history } = useQuery({
    queryKey: ['history', user?.id],
    queryFn: fetchWritingHistory,
    enabled: Boolean(isConfigured && user),
  });

  const { data: transactions } = useQuery({
    queryKey: ['usage-tx', user?.id],
    queryFn: fetchUsageTransactions,
    enabled: Boolean(isConfigured && user),
  });

  if (!isConfigured || !user) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <Card className="p-8 text-center">
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            {!isConfigured
              ? supabaseConfigMessage
              : 'Sign in to view your monthly word allowance, recent drafts, and usage ledger.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {isConfigured && (
              <Link to="/login"><Button variant="brand">Log in</Button></Link>
            )}
            <Link to="/humanizer"><Button variant="outline">Open Humanizer</Button></Link>
            <Link to="/paraphraser"><Button variant="outline">Open Paraphraser</Button></Link>
          </div>
        </Card>
      </section>
    );
  }

  const allowance = usage?.monthlyAllowance ?? 10000;
  const used = usage?.usedWords ?? 0;
  const remaining = usage?.remainingWords ?? allowance;
  const percentUsed = Math.min(100, Math.round((used / Math.max(allowance, 1)) * 100));

  return (
    <section className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Dashboard</h1>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </div>
        <div className="flex gap-2">
          <Link to="/humanizer"><Button variant="brand" size="sm"><SlidersHorizontal className="h-3.5 w-3.5" /> Humanizer</Button></Link>
          <Link to="/paraphraser"><Button variant="outline" size="sm"><Repeat2 className="h-3.5 w-3.5" /> Paraphraser</Button></Link>
          <Link to="/settings"><Button variant="ghost" size="sm"><Settings className="h-3.5 w-3.5" /></Button></Link>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5 md:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-muted-foreground">Monthly Word Allowance</h2>
            <Badge variant={usage?.aiConfigured === false ? 'warning' : 'success'}>
              {usage?.aiConfigured === false ? 'AI key missing on server' : 'Active'}
            </Badge>
          </div>
          <p className="mt-2 text-3xl font-semibold tabular-nums">
            {formatNumber(remaining)}{' '}
            <span className="text-base font-normal text-muted-foreground">words remaining</span>
          </p>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-brand-500 transition-[width] duration-200" style={{ width: `${percentUsed}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {formatNumber(used)} used of {formatNumber(allowance)} monthly words ({percentUsed}%)
          </p>
        </Card>

        <Card className="flex flex-col justify-between p-5">
          <div>
            <h2 className="text-sm font-semibold text-muted-foreground">Saved Drafts</h2>
            <p className="mt-2 text-3xl font-semibold tabular-nums">{history?.length ?? 0}</p>
          </div>
          <Link to="/history" className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
            <History className="h-3.5 w-3.5" /> View writing history <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold">Recent Saved Projects</h2>
          {!history?.length ? (
            <p className="text-sm text-muted-foreground">No saved projects yet. Click Save after running the Humanizer or Paraphraser.</p>
          ) : (
            <ul className="divide-y">
              {history.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.tool} · {item.mode} · {formatDateTime(item.created_at)}
                    </p>
                  </div>
                  <Link
                    to={item.tool === 'paraphraser' ? '/paraphraser' : '/humanizer'}
                    state={{ project: item }}
                    className="shrink-0 text-xs font-semibold text-primary hover:underline"
                  >
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold">Usage Ledger</h2>
          {!transactions?.length ? (
            <p className="text-sm text-muted-foreground">No usage transactions recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {transactions.slice(0, 6).map((tx) => (
                <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold capitalize">{tx.tx_type}</span>
                    {tx.tool && <span className="text-muted-foreground"> · {tx.tool} ({tx.mode})</span>}
                    <p className="text-[11px] text-muted-foreground">{formatDateTime(tx.created_at)}</p>
                  </div>
                  <span className={tx.words_delta < 0 ? 'font-mono font-medium text-foreground' : 'font-mono font-medium text-emerald-600 dark:text-emerald-400'}>
                    {tx.words_delta > 0 ? `+${tx.words_delta}` : tx.words_delta}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </section>
  );
}
