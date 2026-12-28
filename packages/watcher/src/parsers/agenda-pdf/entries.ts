const CALL_TO_ORDER = /CALL TO ORDER/i;

const ROLL_CALL = /ROLL CALL/i;

export function openingEntry(texts: readonly string[]): RegExp {
  return texts.some((text) => CALL_TO_ORDER.test(text)) ? CALL_TO_ORDER : ROLL_CALL;
}

const CALLS_TO_ORDER = /^Call to order\b/i;

export function callsToOrder(text: string): boolean {
  return CALLS_TO_ORDER.test(text);
}

const NAMES_BUSINESS_TO_FOLLOW = /\bbusiness to be transacted\b.*\bas follows:$|\bthe items listed below\.$/i;

export function namesBusinessToFollow(paragraph: string): boolean {
  return NAMES_BUSINESS_TO_FOLLOW.test(paragraph);
}

const ADJOURNMENT = /^(?:A?DJOURNMENT\b|A?DJOURN THE (?:[A-Z]+ )?MEETING\b|A?DJOURN[.:]?$)/i;

export function isAdjournment(text: string): boolean {
  return ADJOURNMENT.test(text);
}

const SESSION_OPENING = /^(?:CALL TO ORDER\b|(?:ADJOURNED\s+)?(?:REGULAR|SPECIAL|JOINT)\b[A-Z&\s]*?\bMEETING\b)/i;

export function opensSessionText(text: string): boolean {
  return SESSION_OPENING.test(text);
}

const PROCEDURAL_ENTRY =
  /^(?:CALL TO ORDER|(?:COUNCIL\s+)?ROLL CALL|PUBLIC COMMENTS?|ORAL COMMUNICATIONS|INVOCATION|PLEDGE OF ALLEGIANCE|SALUTE TO THE FLAG|ADDITIONS\s*\/\s*DELETIONS|ADJOURN(?:MENT)?)\b/i;

export function isProceduralEntry(text: string): boolean {
  return PROCEDURAL_ENTRY.test(text);
}
