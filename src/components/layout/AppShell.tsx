import React from 'react';
import { Link } from 'react-router-dom';
import { AppHeader } from '@/components/layout/AppHeader';
import { BrandLogo } from '@/components/shared/BrandLogo';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <AppHeader />
      <main className="flex-1">{children}</main>
      <footer className="border-t bg-slate-950 text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-6">
          <BrandLogo />
          <div className="flex flex-wrap gap-5 font-medium text-slate-300">
            <Link to="/" className="hover:text-emerald-300 transition-colors">Home</Link>
            <Link to="/humanizer" className="hover:text-emerald-300 transition-colors">Humanize</Link>
            <Link to="/detector" className="hover:text-emerald-300 transition-colors">Check AI</Link>
            <Link to="/paraphraser" className="hover:text-emerald-300 transition-colors">Paraphraser</Link>
            <Link to="/guide" className="hover:text-emerald-300 transition-colors">How to use</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
