export interface QueryResult {
  readonly rows: readonly Record<string, unknown>[];
  readonly rowCount: number | null;
}

export interface DbClient {
  query(text: string, values?: readonly unknown[]): Promise<QueryResult>;
  release(): void;
}

export interface DbPool {
  connect(): Promise<DbClient>;
  query(text: string, values?: readonly unknown[]): Promise<QueryResult>;
  end(): Promise<void>;
}

interface CreatePoolFn {
  (connectionString: string): DbPool;
}

export interface ReadFileFn {
  (filePath: string): Promise<string>;
}

export interface ReadDirFn {
  (dirPath: string): Promise<readonly string[]>;
}

export interface OriginFile {

  readonly blob: string;

  readonly content: string;
}

export interface OriginFileReading {

  readonly repository: string;

  readonly branch: string;

  readonly commit: string;

  readonly file: OriginFile | null;
}

export interface ReadOriginFileFn {
  (repo: string, path: string, revision: string | null): Promise<OriginFileReading | null>;
}

interface Hooks {
  createPool: CreatePoolFn | undefined;
  readFile: ReadFileFn | undefined;
  readDir: ReadDirFn | undefined;

  readOriginFile: ReadOriginFileFn | undefined;
}

const _hooks: Hooks = {
  createPool: undefined,
  readFile: undefined,
  readDir: undefined,
  readOriginFile: undefined,
};

export function setHooks(hooks: {
  readonly createPool: CreatePoolFn;
  readonly readFile: ReadFileFn;
  readonly readDir: ReadDirFn;
}): void {
  _hooks.createPool = hooks.createPool;
  _hooks.readFile = hooks.readFile;
  _hooks.readDir = hooks.readDir;
}

export function resetHooks(): void {
  _hooks.createPool = undefined;
  _hooks.readFile = undefined;
  _hooks.readDir = undefined;
  _hooks.readOriginFile = undefined;
}

export function setReadOriginFile(reader: ReadOriginFileFn): void {
  _hooks.readOriginFile = reader;
}

export function getCreatePool(): CreatePoolFn {
  if (_hooks.createPool === undefined) {
    throw new Error("createPool hook not initialized — call setHooks() first");
  }
  return _hooks.createPool;
}

export function getReadFile(): ReadFileFn {
  if (_hooks.readFile === undefined) {
    throw new Error("readFile hook not initialized — call setHooks() first");
  }
  return _hooks.readFile;
}

export function getReadDir(): ReadDirFn {
  if (_hooks.readDir === undefined) {
    throw new Error("readDir hook not initialized — call setHooks() first");
  }
  return _hooks.readDir;
}

export function getReadOriginFile(): ReadOriginFileFn {
  if (_hooks.readOriginFile === undefined) {
    throw new Error(
      "readOriginFile hook not initialized — this service reads no origin files; " +
        "call setReadOriginFile() at boot",
    );
  }
  return _hooks.readOriginFile;
}
