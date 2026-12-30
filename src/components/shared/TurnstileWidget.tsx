import { useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck, X } from 'lucide-react';
import { WorkspaceApiError } from '@/lib/api/client';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme?: 'light' | 'dark' | 'auto';
      size?: 'normal' | 'compact' | 'flexible';
      appearance?: 'always' | 'execute' | 'interaction-only';
      callback?: (token: string) => void;
      'before-interactive-callback'?: () => void;
      'after-interactive-callback'?: () => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const PASS_HINT_KEY = 'hw_vpass_until';
// Slightly shorter than the server's 20-min HttpOnly cookie so we usually stay aligned.
// The server always enforces the real signed cookie — this hint only avoids unnecessary script loads.
const PASS_HINT_TTL_MS = 19 * 60 * 1000;
const SILENT_TIMEOUT_MS = 10_000;

export const TURNSTILE_SITE_KEY = (
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? ''
).trim();

let memoryPassUntil = 0;
let scriptPromise: Promise<void> | null = null;

export function hasVerificationPassHint(): boolean {
  const now = Date.now();
  if (memoryPassUntil > now) return true;
  try {
    const raw = sessionStorage.getItem(PASS_HINT_KEY);
    const ts = raw ? Number(raw) : 0;
    if (Number.isFinite(ts) && ts > now) {
      memoryPassUntil = ts;
      return true;
    }
  } catch {
    // ignore storage restrictions
  }
  return false;
}

export function markVerificationPassHint(): void {
  const until = Date.now() + PASS_HINT_TTL_MS;
  memoryPassUntil = until;
  try {
    sessionStorage.setItem(PASS_HINT_KEY, String(until));
  } catch {
    // ignore storage restrictions
  }
}

export function clearVerificationPassHint(): void {
  memoryPassUntil = 0;
  try {
    sessionStorage.removeItem(PASS_HINT_KEY);
  } catch {
    // ignore storage restrictions
  }
}

export function isVerificationRequiredError(err: unknown): boolean {
  return (
    err instanceof WorkspaceApiError &&
    err.status === 403 &&
    (err.code === 'VERIFICATION_REQUIRED' || err.code === 'VERIFICATION_FAILED')
  );
}

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => {
        scriptPromise = null;
        reject(new Error('Failed to load Turnstile'));
      }, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Failed to load Turnstile'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Silent-first Cloudflare Turnstile gate:
 * - Renders off-screen with `appearance: 'interaction-only'` so normal browsers pass invisibly
 *   with zero modal flash.
 * - Reveals the centered dialog ONLY if Cloudflare invokes `before-interactive-callback`
 *   (or if verification errors/times out so the user can retry or cancel).
 * - Uses keyed elements so the active Turnstile iframe is never remounted when revealed.
 */
export function TurnstileModal({
  open,
  action,
  onVerified,
  onClose,
}: {
  open: boolean;
  action: 'humanize' | 'paraphrase' | 'detect';
  onVerified: (token: string) => void;
  onClose: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  const [interactive, setInteractive] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const showModal = open && (interactive || failed);

  useEffect(() => {
    if (!open) {
      setInteractive(false);
      setFailed(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !TURNSTILE_SITE_KEY || !containerRef.current) return;
    let cancelled = false;
    let settled = false;
    setFailed(false);

    const timer = window.setTimeout(() => {
      if (!cancelled && !settled) {
        setInteractive(true);
      }
    }, SILENT_TIMEOUT_MS);

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore
          }
          widgetIdRef.current = null;
        }
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme: 'light',
          size: 'normal',
          appearance: 'interaction-only',
          callback: (token) => {
            settled = true;
            window.clearTimeout(timer);
            if (!cancelled) {
              markVerificationPassHint();
              onVerifiedRef.current(token);
            }
          },
          'before-interactive-callback': () => {
            if (!cancelled) setInteractive(true);
          },
          'after-interactive-callback': () => {
            if (!cancelled) setInteractive(false);
          },
          'expired-callback': () => {
            if (widgetIdRef.current && window.turnstile) {
              try {
                window.turnstile.reset(widgetIdRef.current);
              } catch {
                // ignore
              }
            }
          },
          'error-callback': () => {
            settled = true;
            window.clearTimeout(timer);
            if (!cancelled) setFailed(true);
          },
        });
      })
      .catch(() => {
        settled = true;
        window.clearTimeout(timer);
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [open, action, attempt]);

  if (!open || !TURNSTILE_SITE_KEY) return null;

  return (
    <div
      role={showModal ? 'dialog' : undefined}
      aria-modal={showModal ? true : undefined}
      aria-labelledby={showModal ? 'turnstile-modal-title' : undefined}
      aria-hidden={!showModal}
      className={
        showModal
          ? 'fixed inset-0 z-50 flex items-center justify-center p-4'
          : 'pointer-events-none fixed left-[-9999px] top-0 opacity-0'
      }
    >
      <div
        key="ts-card"
        className={
          showModal
            ? 'relative z-10 w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl'
            : ''
        }
      >
        {showModal && (
          <div key="ts-header">
            <button
              type="button"
              aria-label="Cancel verification"
              onClick={onClose}
              className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-4 flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <h2 id="turnstile-modal-title" className="text-sm font-semibold text-foreground">
                  Quick security check
                </h2>
                <p className="text-xs text-muted-foreground">
                  One-time check — stays out of your way for 20 min
                </p>
              </div>
            </div>
          </div>
        )}

        <div
          key="ts-widget-wrap"
          className={showModal ? 'flex min-h-[70px] items-center justify-center' : ''}
        >
          <div ref={containerRef} />
        </div>

        {showModal && failed && (
          <div key="ts-error" className="mt-3 flex flex-col items-center gap-2 text-center">
            <p className="text-xs text-destructive">
              Could not complete verification. Check your network or ad blocker and try again.
            </p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setInteractive(false);
                setAttempt((a) => a + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}
      </div>

      {showModal && (
        <div
          key="ts-backdrop"
          className="fixed inset-0 z-0 bg-black/45 backdrop-blur-[2px]"
          onClick={onClose}
        />
      )}
    </div>
  );
}
