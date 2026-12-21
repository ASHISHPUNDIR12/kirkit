export type CrashContext = Record<string, string | number | boolean | undefined>;

export interface CrashReporter {
  captureException(error: unknown, context?: CrashContext): void;
}

let reporter: CrashReporter | null = null;

/**
 * Register a production crash reporter (for example Sentry) during app startup:
 *   setCrashReporter({ captureException: (err, ctx) => Sentry.captureException(err, { extra: ctx }) });
 */
export function setCrashReporter(next: CrashReporter | null) {
  reporter = next;
}

export function reportError(error: unknown, context?: CrashContext) {
  if (__DEV__) {
    console.warn('[crash-reporter]', error instanceof Error ? error.message : 'Unknown error', context);
  }
  try {
    reporter?.captureException(error, context);
  } catch {
    // Reporting failures must never disrupt scorebook recovery.
  }
}
