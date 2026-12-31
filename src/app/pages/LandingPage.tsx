import { Link } from 'react-router-dom';
import {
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
    desc: 'Natural rewrites',
    icon: SlidersHorizontal,
    featured: true,
  },
  {
    to: '/detector',
    title: 'Check AI',
    desc: 'Highlight & review',
    icon: FileSearch,
    featured: true,
  },
  {
    to: '/paraphraser',
    title: 'Paraphraser',
    desc: '7 rewrite modes',
    icon: Repeat2,
    featured: false,
  },
  {
    to: '/history',
    title: 'History',
    desc: 'Saved drafts',
    icon: History,
    featured: false,
  },
];

export function LandingPage() {
  return (
    <section className="dot-grid-bg flex min-h-[calc(100vh-8rem)] flex-col items-center justify-center px-4 py-10 sm:px-6 sm:py-14">
      <div className="w-full max-w-3xl space-y-6 sm:space-y-8">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Humanize Workspace
          </h1>
          <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
            Choose a tool to begin
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.to}
                to={tool.to}
                className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card
                  className={`flex h-full flex-col items-center justify-center gap-2 p-3.5 text-center transition-[border-color,box-shadow] duration-150 hover:shadow-editor sm:p-5 ${
                    tool.featured
                      ? 'border-emerald-300/80 bg-card hover:border-emerald-500 dark:border-emerald-800/80 dark:hover:border-emerald-500'
                      : 'hover:border-emerald-400/60'
                  }`}
                >
                  <span
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${
                      tool.featured
                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                    }`}
                  >
                    <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">{tool.title}</h2>
                    <p className="mt-0.5 hidden text-[11px] text-muted-foreground sm:block">
                      {tool.desc}
                    </p>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>

        <div className="text-center">
          <Link
            to="/guide"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-emerald-400/60 hover:text-primary"
          >
            <BookOpen className="h-3.5 w-3.5" />
            How to use
          </Link>
        </div>
      </div>
    </section>
  );
}
