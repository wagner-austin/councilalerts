export const TEST_MEETING_NAME_PATTERN: RegExp =
  /\btest\b|\bstaff training\b|\bfor testing(?:\s+purposes)?\b/i;

const TESTING_WORD: RegExp = /\btesting\b/i;

const BARE_TESTING_SHELL: RegExp =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|am|pm|city|town|county|council|board|commission|committee|authority|agency|regular|special|closed|session|meeting|granicus|legistar|civicclerk|onbase|primegov|escribe|only|on|at|of|the|\d+)\b|[^a-z]+/gi;

function isBareTestingName(name: string): boolean {
  if (!TESTING_WORD.test(name)) return false;
  return name.replace(BARE_TESTING_SHELL, " ").trim().toLowerCase() === "testing";
}

export function isTestMeeting(name: string): boolean {
  return TEST_MEETING_NAME_PATTERN.test(name) || isBareTestingName(name);
}
