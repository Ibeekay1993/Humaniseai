import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  FileSearch,
  History,
  Repeat2,
  SlidersHorizontal,
} from 'lucide-react';
import { Card } from '@/components/ui/input';

const TOOLS = [
  {
    to: '/humanizer',
    title: 'Humanize',
    desc: 'Rewrite naturally while keeping citations',
    icon: SlidersHorizontal,
    featured: true,
  },
  {
    to: '/detector',
    title: 'Check AI',
    desc: 'Dual-stage scan and passage highlights',
    icon: FileSearch,
    featured: true,
  },
  {
    to: '/paraphraser',
    title: 'Paraphraser',
    desc: 'Seven focused rewriting modes',
    icon: Repeat2,
    featured: false,
  },
  {
    to: '/history',
    title: 'History',
    desc: 'Open your saved drafts',
    icon: History,
    featured: false,
  },
];

export function LandingPage() {
  return (
    <section className="dot-grid-bg flex min-h-[calc(100vh-8rem)] flex-col items-center justify-center px-4 py-14 sm:px-6">
      <div className="w-full max-w-4xl space-y-10">
        <div className="text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Humanize Workspace
          </h1>
          <p className="mt-3 text-sm text-muted-foreground sm:text-base">
            Choose a tool to begin
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.to}
                to={tool.to}
                className="group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card
                  className={`flex h-full items-center justify-between gap-4 p-6 transition-[border-color,box-shadow] duration-150 hover:shadow-editor ${
                    tool.featured
                      ? 'border-emerald-300/80 bg-card hover:border-emerald-500 dark:border-emerald-800/80 dark:hover:border-emerald-500'
                      : 'hover:border-emerald-400/60'
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <span
                      className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                        tool.featured
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight">{tool.title}</h2>
                      <p className="text-xs text-muted-foreground">{tool.desc}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
                </Card>
              </Link>
            );
          })}
        </div>

        <div className="text-center">
          <Link
            to="/guide"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary"
          >
            <BookOpen className="h-3.5 w-3.5" />
            How to use Humanize Workspace
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </section>
  );
}
