import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  FileSearch,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Repeat2,
  Settings,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/authentication/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';

const PRIMARY_MODES = [
  { to: '/humanizer', label: 'Humanize', icon: SlidersHorizontal },
  { to: '/detector', label: 'Check AI', icon: FileSearch },
];

const DRAWER_LINKS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/humanizer', label: 'Humanize', icon: SlidersHorizontal },
  { to: '/detector', label: 'Check AI', icon: FileSearch },
  { to: '/paraphraser', label: 'Paraphraser', icon: Repeat2 },
  { to: '/history', label: 'History', icon: History },
  { to: '/guide', label: 'How to use', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const DESKTOP_SECONDARY = [
  { to: '/', label: 'Home', end: true },
  { to: '/paraphraser', label: 'Paraphraser' },
  { to: '/history', label: 'History' },
  { to: '/guide', label: 'How to use' },
];

export function AppHeader() {
  const { user, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  // Close drawer with Escape key and lock background scroll while open
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  const handleSignOut = async () => {
    setAccountOpen(false);
    setDrawerOpen(false);
    await signOut();
    navigate('/');
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[var(--surface-header)] text-[var(--surface-header-fg)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <BrandLogo />
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-3 md:flex">
            {/* Two prominent primary menus: Humanize | Check AI */}
            <div className="inline-flex items-center rounded-xl border border-slate-700/80 bg-slate-900/70 p-1">
              {PRIMARY_MODES.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors',
                      isActive
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'text-slate-200 hover:bg-white/5 hover:text-white',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>

            <div className="flex items-center gap-0.5">
              {DESKTOP_SECONDARY.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'text-emerald-300'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((o) => !o)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:text-white"
                >
                  <span className="max-w-[140px] truncate">{user.email}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>
                {accountOpen && (
                  <div
                    className="absolute right-0 mt-2 w-48 rounded-xl border bg-card p-1.5 text-card-foreground shadow-lg"
                    onMouseLeave={() => setAccountOpen(false)}
                  >
                    <Link to="/dashboard" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium hover:bg-muted">
                      <LayoutDashboard className="h-3.5 w-3.5" /> Dashboard
                    </Link>
                    <Link to="/history" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium hover:bg-muted">
                      <History className="h-3.5 w-3.5" /> History
                    </Link>
                    <Link to="/settings" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium hover:bg-muted">
                      <Settings className="h-3.5 w-3.5" /> Settings
                    </Link>
                    <div className="my-1 border-t" />
                    <button type="button" onClick={handleSignOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-destructive hover:bg-muted">
                      <LogOut className="h-3.5 w-3.5" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Button variant="outlineDark" size="sm" className="h-9 px-4" onClick={() => navigate('/login')}>
                  Log in
                </Button>
                <Button variant="brand" size="sm" className="h-9 px-4" onClick={() => navigate('/signup')}>
                  Sign up
                </Button>
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-slate-300 transition-colors hover:border-slate-700 hover:bg-white/5 hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 md:hidden">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/5 hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-in Side Drawer (pops cleanly from the side with backdrop!) */}
      <div
        className={cn(
          'fixed inset-0 z-50 transition-opacity duration-200 md:hidden',
          drawerOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
        aria-hidden={!drawerOpen}
      >
        <div
          className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
          onClick={() => setDrawerOpen(false)}
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className={cn(
            'absolute inset-y-0 right-0 flex w-72 max-w-[82vw] flex-col border-l border-slate-800 bg-[var(--surface-header)] text-[var(--surface-header-fg)] shadow-2xl transition-transform duration-200 ease-out',
            drawerOpen ? 'translate-x-0' : 'translate-x-full',
          )}
        >
          <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
            <BrandLogo />
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
            {DRAWER_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                        : 'text-slate-200 hover:bg-white/5 hover:text-white',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="border-t border-slate-800 p-4">
            {user ? (
              <Button variant="outlineDark" className="w-full" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button
                  variant="outlineDark"
                  className="flex-1"
                  onClick={() => {
                    setDrawerOpen(false);
                    navigate('/login');
                  }}
                >
                  Log in
                </Button>
                <Button
                  variant="brand"
                  className="flex-1"
                  onClick={() => {
                    setDrawerOpen(false);
                    navigate('/signup');
                  }}
                >
                  Sign up
                </Button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
