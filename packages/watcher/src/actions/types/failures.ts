export interface ItemFailure {

  readonly itemKey: string | null;

  readonly itemTitle: string;

  readonly error: string;

  readonly terminal: boolean;
}

export interface MeetingFailure {

  readonly fingerprint: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly date: string;

  readonly name: string;

  readonly error: string;

  readonly terminal: boolean;
}
