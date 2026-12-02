/** Shared API surface types (normalized Laravel envelopes). */

export interface PaginatedMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface Paginated<T> {
  data: T[];
  meta?: PaginatedMeta;
  links?: {
    first: string | null;
    last: string | null;
    prev: string | null;
    next: string | null;
  };
}

/** Errors raised by the API (validation, business rules, authorization). */
export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;

  constructor(message: string, status: number, errors?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

/** Extract a normalized ApiError from any thrown value. */
export async function normalizeError(err: unknown): Promise<ApiError> {
  if (err instanceof ApiError) return err;
  if (err && typeof err === 'object' && 'response' in err) {
    const { response } = err as { response?: { status: number; data?: { message?: string; errors?: Record<string, string[]> } } };
    if (response) {
      const status = response.status ?? 500;
      if (response.data && typeof response.data === 'object') {
        return new ApiError(
          response.data.message ?? defaultFor(status),
          status,
          response.data.errors,
        );
      }
      return new ApiError(defaultFor(status), status);
    }
  }
  if (err instanceof Error) return new ApiError(err.message, 0);
  return new ApiError('Unexpected error', 0);
}

function defaultFor(status: number): string {
  switch (status) {
    case 401: return 'Session expired. Please sign in again.';
    case 403: return 'You do not have permission to perform this action.';
    case 404: return 'The requested resource was not found.';
    case 422: return 'The submitted data is invalid.';
    case 429: return 'Too many requests. Please slow down.';
    case 500: return 'Server error. Please try again shortly.';
    default: return 'Request failed.';
  }
}
