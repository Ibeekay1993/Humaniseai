declare module '*/netlify/functions/api.mjs' {
  export function parseCookieHeader(header: string): Record<string, string>;

  export function createSessionPassValue(input: {
    secret: string;
    clientIp: string;
    nowSec?: number;
  }): string;

  export function verifySessionPassValue(input: {
    value: string | undefined;
    secret: string;
    clientIp: string;
    nowSec?: number;
  }): boolean;
}

declare module '*/server/shared-prompts.mjs' {
  import type { IntegrityCheckResult } from '../src/types';

  export function verifyRewriteIntegrity(
    sourceText: string,
    rewrittenText: string,
  ): IntegrityCheckResult;
}
