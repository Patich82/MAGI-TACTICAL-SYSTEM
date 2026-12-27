import { GoogleGenAI } from '@google/genai';
import type { AllowedModel } from '../src/types/magi.ts';

const ALLOWED_MODELS: ReadonlySet<AllowedModel> = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export function resolveAllowedModel(requested?: unknown): AllowedModel {
  if (typeof requested === 'string' && ALLOWED_MODELS.has(requested as AllowedModel)) {
    return requested as AllowedModel;
  }
  return 'gemini-3.1-flash-lite';
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  retries = 2,
  baseDelayMs = 600
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await operation();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('fetch failed');
      if (!isRetryable || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

export function safeParseJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  if (name === 'AbortError' || /\btimeout\b|\btimed out\b/i.test(raw)) {
    return {
      status: 504,
      message: 'Upstream AI provider timed out. Retry shortly or switch to gemini-3.1-flash-lite.',
    };
  }
  if (raw.includes('401') || /unauthenticated|unauthorized/i.test(raw)) {
    return {
      status: 401,
      message: 'AI provider rejected credentials (401 Unauthorized). Verify API keys in environment variables.',
    };
  }
  if (raw.includes('402') || /insufficient.*balance|payment required/i.test(raw)) {
    return {
      status: 402,
      message: 'AI provider account has insufficient balance (402). Top up credits or use Gemini fallback.',
    };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API authentication failed (403). Verify GEMINI_API_KEY in environment variables.',
    };
  }
  if (raw.includes('404') || /not_found|model.*not found/i.test(raw)) {
    return {
      status: 404,
      message: 'Requested AI model was not found (404). Verify model availability for your API key.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota reached (429). Retry shortly or switch to gemini-3.1-flash-lite.',
    };
  }
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 503, message: raw };
  }
  return {
    status: 500,
    message: raw.length > 300 ? `${raw.slice(0, 300)}...` : raw,
  };
}
