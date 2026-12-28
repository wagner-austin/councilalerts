export interface ItemSucceeded {
  readonly ok: true;
}

export interface ItemFailed {
  readonly ok: false;
  readonly terminal: boolean;
  readonly error: string;
}

export interface ItemPending {
  readonly ok: false;
  readonly pending: true;

  readonly jobId: string;

  readonly queuedMs: number;
}

export interface JobSubmitted {
  readonly ok: true;
  readonly jobId: string;
}
