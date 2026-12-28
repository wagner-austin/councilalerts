export enum AgencyKind {
  City = "city",
  Water = "water",
  School = "school",
  Sanitation = "sanitation",
  Fire = "fire",
  OtherDistrict = "other-district",
}

export const AGENCY_KIND_LABELS: Readonly<Record<AgencyKind, string>> = {
  [AgencyKind.City]: "Cities",
  [AgencyKind.Water]: "Water districts",
  [AgencyKind.School]: "School districts",
  [AgencyKind.Sanitation]: "Sanitation districts",
  [AgencyKind.Fire]: "Fire authorities",
  [AgencyKind.OtherDistrict]: "Other districts",
};

export const AGENCY_KIND_ORDER: readonly AgencyKind[] = [
  AgencyKind.City,
  AgencyKind.Water,
  AgencyKind.School,
  AgencyKind.Sanitation,
  AgencyKind.Fire,
  AgencyKind.OtherDistrict,
];
