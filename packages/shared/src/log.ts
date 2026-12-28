import * as fs from "fs";
import { peekRequestId } from "./request-context.js";

export interface LogFn {
  (...args: readonly string[]): void;
}

export interface LogIOHooks {
  readonly writeStderr: (line: string) => void;
  readonly appendFile: (filePath: string, data: string) => void;
}

const BOUND_PROCESS_STDERR_WRITE: (line: string) => void =
  process.stderr.write.bind(process.stderr);

export function createDefaultLogIOHooks(): LogIOHooks {
  return {
    writeStderr: BOUND_PROCESS_STDERR_WRITE,
    appendFile: fs.appendFileSync,
  };
}

let logIOHooks: LogIOHooks = createDefaultLogIOHooks();

export function setLogIOHooks(h: LogIOHooks): void {
  logIOHooks = h;
}

export function createLogger(logPath: string): LogFn {
  return (...args: readonly string[]): void => {
    const line = `[${new Date().toISOString()}] ${args.join(" ")}\n`;
    logIOHooks.appendFile(logPath, line);
    logIOHooks.writeStderr(line);
  };
}

export interface StructuredLogEntry {
  readonly ts: string;
  readonly svc: string;
  readonly rid: string;
  readonly msg: string;
}

export function encodeLogEntry(entry: StructuredLogEntry): string {
  return JSON.stringify(entry) + "\n";
}

export function createStructuredLogger(serviceName: string): LogFn {
  return (...args: readonly string[]): void => {
    const entry: StructuredLogEntry = {
      ts: new Date().toISOString(),
      svc: serviceName,
      rid: peekRequestId() ?? "-",
      msg: args.join(" "),
    };
    logIOHooks.writeStderr(encodeLogEntry(entry));
  };
}
