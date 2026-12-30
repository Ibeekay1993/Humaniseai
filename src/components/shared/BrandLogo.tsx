import { cn } from '@/lib/utils';

export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="24" height="24" rx="7" className="fill-emerald-500/20 stroke-emerald-400" strokeWidth="1.5" />
        <path
          d="M8.5 18.5C10.5 13 12 9.5 14 9.5C16 9.5 14.5 18.5 17 18.5C18.5 18.5 19.5 15.5 20.5 12"
          stroke="#34d399"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="20.5" cy="9.5" r="1.4" fill="#a7f3d0" />
      </svg>
      <span className="text-[15px] font-bold tracking-tight text-white">
        Humanize<span className="font-medium text-emerald-300">Workspace</span>
      </span>
    </span>
  );
}
