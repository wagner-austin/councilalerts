import { isExpeditedRun } from "../extract-pdf/priority.js";

export enum TranscribeQueuePriority {

  Backfill = -1,

  NewMeeting = 0,

  Expedited = 1,
}

export enum TranscribeSubmitter {

  Poll = "poll",

  Redrive = "redrive",
}

export function transcribeJobPriority(submitter: TranscribeSubmitter, runPriority: number): TranscribeQueuePriority {
  if (isExpeditedRun(runPriority)) return TranscribeQueuePriority.Expedited;
  return submitter === TranscribeSubmitter.Poll ? TranscribeQueuePriority.NewMeeting : TranscribeQueuePriority.Backfill;
}
