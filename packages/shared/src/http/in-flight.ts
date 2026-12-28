import type {
  HttpClient,
  HttpGetOptions,
  HttpMiddleware,
  HttpPostOptions,
  HttpResponse,
  StreamingHttpResponse,
} from "./types.js";

export interface InFlightLimiter {
  readonly middleware: HttpMiddleware;

  readonly limit: number;

  readonly inFlight: () => number;

  readonly waiting: () => number;
}

export function createInFlightLimiter(limit: number): InFlightLimiter {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(
      `HTTP_IN_FLIGHT_LIMIT_INVALID: limit must be a positive integer, got ${String(limit)}`,
    );
  }
  let inFlight = 0;
  const queue: Array<() => void> = [];

  const acquire = (): Promise<void> => {
    if (inFlight < limit) {
      inFlight += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      queue.push(() => {
        inFlight += 1;
        resolve();
      });
    });
  };

  const release = (): void => {
    inFlight -= 1;
    const next = queue.shift();
    if (next !== undefined) {
      next();
    }
  };

  const hold = async <T>(request: () => Promise<T>): Promise<T> => {
    await acquire();
    return request().then(
      (value: T): T => {
        release();
        return value;
      },
      (err: unknown): never => {
        release();
        throw err;
      },
    );
  };

  const middleware: HttpMiddleware = (next: HttpClient): HttpClient => ({
    get(url: string, options?: HttpGetOptions): Promise<HttpResponse> {
      return hold(() => next.get(url, options));
    },
    post(url: string, options: HttpPostOptions): Promise<HttpResponse> {
      return hold(() => next.post(url, options));
    },
    stream(url: string, options?: HttpGetOptions): Promise<StreamingHttpResponse> {
      return hold(() => next.stream(url, options));
    },
  });

  return Object.freeze({
    middleware,
    limit,
    inFlight: (): number => inFlight,
    waiting: (): number => queue.length,
  });
}
