export interface TransientSubmitFailure {
  readonly ok: false;
  readonly terminal: false;
  readonly error: string;
}

export interface TerminalSubmitFailure {
  readonly ok: false;
  readonly terminal: true;

  readonly upstreamGone: boolean;
  readonly error: string;
}

export interface PolledFailure {
  readonly ok: false;
  readonly terminal: boolean;
  readonly upstreamGone: boolean;
  readonly error: string;
}

