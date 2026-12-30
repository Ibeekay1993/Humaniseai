import { useLocation } from 'react-router-dom';
import { ParaphraserWorkspace } from '@/features/paraphraser/ParaphraserWorkspace';
import type { WritingProject } from '@/types';

export function ParaphraserPage() {
  const location = useLocation();
  const state = location.state as { project?: WritingProject } | null;

  return (
    <section className="dot-grid-bg min-h-[calc(100vh-4rem)] px-4 pb-14 pt-8 sm:px-6 sm:pt-10">
      <div className="mx-auto mb-6 max-w-2xl text-center">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Paraphraser</h1>
      </div>
      <ParaphraserWorkspace initialProject={state?.project ?? null} />
    </section>
  );
}
