import type {
  HttpClient,
  HttpMiddleware,
  HttpResponse,
  StreamingHttpResponse,
} from "./types.js";

export enum RetriedMethod {
  Get = "GET",
  Post = "POST",
}

export interface RetryPolicy {

  readonly attempts: number;

  readonly delayBeforeAttemptMs: (attempt: number) => number;

  readonly isRetryable: (err: unknown) => boolean;

  readonly isUndelivered: (err: unknown) => boolean;

  readonly sendsAgainOn: (url: string, status: number) => boolean;
  readonly sleep: (ms: number) => Promise<void>;

  readonly onRetry: (
    method: RetriedMethod,
    url: string,
    failedAttempt: number,
    attempts: number,
    err: unknown,
  ) => void;
}

export const GATEWAY_FAILURE_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);

export function realSleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createRetryMiddleware(policy: RetryPolicy): HttpMiddleware {
  if (!Number.isInteger(policy.attempts) || policy.attempts < 2) {
    throw new Error(
      `HTTP_RETRY_POLICY_INVALID: attempts must be an integer of at least 2, got ${String(policy.attempts)}`,
    );
  }
  async function attempt<T>(
    method: RetriedMethod,
    url: string,
    retryable: (err: unknown) => boolean,
    sentAgainOn: (answer: T) => number | null,
    send: () => Promise<T>,
  ): Promise<T> {
    for (let made = 1; ; made += 1) {
      let failure: unknown;
      try {
        const answer = await send();
        const status = sentAgainOn(answer);
        if (status === null || made >= policy.attempts) return answer;
        failure = new Error(`answered HTTP ${String(status)}`);
      } catch (err: unknown) {
        if (made >= policy.attempts || !retryable(err)) throw err;
        failure = err;
      }
      policy.onRetry(method, url, made, policy.attempts, failure);
      await policy.sleep(policy.delayBeforeAttemptMs(made + 1));
    }
  }
  const asReceived = (): null => null;
  return (next: HttpClient): HttpClient => ({
    async get(url, options): Promise<HttpResponse> {
      const retriedStatus = (response: HttpResponse): number | null =>
        policy.sendsAgainOn(url, response.status) ? response.status : null;
      return attempt(RetriedMethod.Get, url, policy.isRetryable, retriedStatus, () => next.get(url, options));
    },
    async post(url, options): Promise<HttpResponse> {
      return attempt(RetriedMethod.Post, url, policy.isUndelivered, asReceived, () => next.post(url, options));
    },
    async stream(url, options): Promise<StreamingHttpResponse> {
      return attempt(RetriedMethod.Get, url, policy.isUndelivered, asReceived, () => next.stream(url, options));
    },
  });
}
