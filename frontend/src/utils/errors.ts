import axios from 'axios';

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ParsedApiError {
  status?: number;
  code?: string;
  message: string;
  details: ApiErrorDetail[];
}

/** Convert any thrown value into a user-facing message without leaking internals. */
export function parseApiError(error: unknown): ParsedApiError {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const payload = error.response?.data as
      | { error?: { code?: string; message?: string; details?: ApiErrorDetail[] } }
      | undefined;
    if (payload?.error?.message) {
      return {
        status,
        code: payload.error.code,
        message: payload.error.message,
        details: payload.error.details ?? [],
      };
    }
    if (error.code === 'ECONNABORTED') {
      return { status, message: 'The request timed out. Please check your connection and try again.', details: [] };
    }
    if (!error.response) {
      return { message: 'Unable to reach the Medora server. Check your network connection and try again.', details: [] };
    }
    return { status, message: 'Something went wrong while processing your request. Please try again.', details: [] };
  }
  if (error instanceof Error) return { message: error.message, details: [] };
  return { message: 'An unexpected error occurred.', details: [] };
}

export function getErrorMessage(error: unknown): string {
  return parseApiError(error).message;
}
