const COVER_MEMO_APPROVALS = { minutesApprovalLoneReport: "cover-memo" } as const;

export const GRANICUS_MINUTES_APPROVALS: ReadonlyMap<string, Readonly<Record<string, unknown>>> = new Map<string, Readonly<Record<string, unknown>>>([
  ["aliso-viejo", COVER_MEMO_APPROVALS],
  ["rancho-santa-margarita", COVER_MEMO_APPROVALS],
  [
    "san-juan-capistrano",
    {
      minutesApprovalLoneReport: "minutes",
      minutesOtherBodyNames: ["Successor Agency", "Housing Authority", "Public Financing Authority", "Public Financial Authority"],
    },
  ],
  ["tustin", { granicusLoneMinutesReport: "minutes", minutesApprovalLoneReport: "minutes" }],
  ["placentia", COVER_MEMO_APPROVALS],
]);

const LEGISTAR_COVER_MEMO = { minutesApprovalLoneReport: "cover-memo" } as const;

export const LEGISTAR_MINUTES_APPROVALS: ReadonlyMap<string, Readonly<Record<string, unknown>>> = new Map<string, Readonly<Record<string, unknown>>>([
  ["costa-mesa", { minutesApprovalLoneReport: "minutes" }],
  ["fullerton", LEGISTAR_COVER_MEMO],
  ["huntington-beach", LEGISTAR_COVER_MEMO],
  ["newport-beach", { ...LEGISTAR_COVER_MEMO, minutesOtherBodyNames: ["Public Facilities Corporation"] }],
  ["city-of-orange", LEGISTAR_COVER_MEMO],
  [
    "san-clemente",
    { ...LEGISTAR_COVER_MEMO, minutesOtherBodyNames: ["Commission", "Committee", "Subcommittee", "Zoning Administrator"] },
  ],
  ["westminster", LEGISTAR_COVER_MEMO],
]);
