import { cn } from '@/lib/utils';

export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#059669" />
        <path
          d="M9 21.5C11.2 14.5 13 10.5 15.2 10.5C17.4 10.5 15.8 21.5 18.6 21.5C20.4 21.5 21.8 18 23 13.5"
          stroke="#ffffff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="23" cy="10" r="1.8" fill="#d1fae5" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight text-white">
        Humanize<span className="font-normal text-emerald-300">Workspace</span>
      </span>
    </span>
  );
}
