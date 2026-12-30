import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, Input } from '@/components/ui/input';
import { useAuth } from '@/features/authentication/AuthContext';
import { deleteWritingProject, fetchWritingHistory } from '@/lib/api/client';
import { formatDateTime } from '@/lib/utils';

export function HistoryPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterTool, setFilterTool] = useState<'all' | 'humanizer' | 'paraphraser'>('all');

  const { data: projects, isLoading } = useQuery({
    queryKey: ['history', user?.id ?? 'local'],
    queryFn: fetchWritingHistory,
  });

  const filtered = (projects ?? []).filter((p) => {
    if (filterTool !== 'all' && p.tool !== filterTool) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      p.source_text.toLowerCase().includes(q) ||
      p.output_text.toLowerCase().includes(q)
    );
  });

  const handleDelete = async (id: string) => {
    await deleteWritingProject(id);
    queryClient.invalidateQueries({ queryKey: ['history'] });
  };

  return (
    <section className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Writing History</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Saved privately in this browser (or in your account when cloud sync is enabled). Only drafts you click Save on appear here.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search saved drafts…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1 rounded-lg border bg-card p-1">
          {(['all', 'humanizer', 'paraphraser'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterTool(t)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                filterTool === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading history…</p>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No saved drafts match your filter.
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Card key={item.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-sm font-semibold">{item.title}</h2>
                    <Badge variant="soft" className="capitalize">{item.tool}</Badge>
                    <Badge variant="outline" className="capitalize">{item.mode}</Badge>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{item.output_text}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {item.source_word_count} → {item.output_word_count} words · {formatDateTime(item.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Link
                    to={item.tool === 'paraphraser' ? '/paraphraser' : '/humanizer'}
                    state={{ project: item }}
                  >
                    <Button variant="outline" size="sm">
                      <ExternalLink className="h-3.5 w-3.5" /> Reopen
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete project"
                    onClick={() => handleDelete(item.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
