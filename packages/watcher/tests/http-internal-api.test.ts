import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { createInFlightLimiter } from "@councilalerts/shared";
import { createInternalApiHttpClient } from "../src/http.js";

let server: Server;
let origin = "";
let open = 0;
let mostOpen = 0;
const held: ServerResponse[] = [];

beforeEach(async () => {
  open = 0;
  mostOpen = 0;
  held.length = 0;
  server = createServer((req: IncomingMessage, res: ServerResponse): void => {
    open += 1;
    mostOpen = Math.max(mostOpen, open);
    if (req.method === "POST") {
      req.resume();
    }
    held.push(res);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("holding server did not bind a TCP port");
  }
  origin = `http://127.0.0.1:${String(address.port)}`;
});

afterEach(async () => {
  for (const res of held) {
    res.end();
  }
  await new Promise<void>((resolve, reject) => {
    server.close((err) => {
      if (err === undefined) {
        resolve();
      } else {
        reject(err);
      }
    });
  });
});

function answerOldest(status: number): void {
  const res = held.shift();
  if (res === undefined) {
    throw new Error("no request is held");
  }
  open -= 1;
  res.writeHead(status, { "content-type": "text/plain" });
  res.end("answered");
}

async function serverHolds(count: number): Promise<void> {
  while (held.length < count) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 5);
    });
  }
}

describe("createInternalApiHttpClient", () => {
  it("opens at most the bound against the far side while the rest wait, GET and POST alike", async () => {
    const limiter = createInFlightLimiter(2);
    const client = createInternalApiHttpClient(limiter);
    const answers = [
      client.get(`${origin}/jobs/1`),
      client.post(`${origin}/jobs`, { body: "{}" }),
      client.get(`${origin}/jobs/2`),
      client.get(`${origin}/jobs/3`),
      client.post(`${origin}/jobs`, { body: "{}" }),
    ];
    await serverHolds(2);
    expect([open, limiter.inFlight(), limiter.waiting()]).toEqual([2, 2, 3]);

    answerOldest(200);
    await serverHolds(2);
    expect([open, limiter.inFlight(), limiter.waiting()]).toEqual([2, 2, 2]);

    const statuses = [503, 200, 200, 200];
    for (const [answered, status] of statuses.entries()) {
      await serverHolds(Math.min(2, statuses.length - answered));
      answerOldest(status);
    }
    const responses = await Promise.all(answers);

    expect([...responses.map((r) => r.status)].sort((a, b) => a - b)).toEqual([200, 200, 200, 200, 503]);
    expect(responses.every((r) => r.body === "answered")).toBe(true);
    expect(mostOpen).toBe(2);
    expect([limiter.inFlight(), limiter.waiting()]).toEqual([0, 0]);
  });
});
