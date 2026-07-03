export class CancelledGenerationError extends Error {
  readonly cancelled = true;

  constructor(cause?: unknown) {
    super('Generation cancelled');
    this.name = 'CancelledGenerationError';
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (isRecord(err) && typeof err.message === 'string') return err.message;
  return String(err);
}

export function getErrorStatus(err: unknown): number | undefined {
  if (!isRecord(err)) return undefined;
  if (typeof err.status === 'number') return err.status;
  if (isRecord(err.response) && typeof err.response.status === 'number') {
    return err.response.status;
  }
  return undefined;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

export function isCancelledError(err: unknown): boolean {
  return (
    err instanceof CancelledGenerationError ||
    (isRecord(err) && err.cancelled === true)
  );
}