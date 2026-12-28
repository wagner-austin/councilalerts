import { describe, expect, it } from "vitest";

import {
  landsOnLegistarTraining,
  googleViewerTarget,
} from "../../../../src/clients/granicus/urls.js";
import { seeded } from "../../../_city-scorecard-facts.js";

const SAN_CLEMENTE_TRAINING_PDF =
  "https://san-clemente-training.legistar1.com/san-clemente/meetings/2024/2/1001_A_City_Council_24-02-15_Regular_Meeting_Agenda.pdf";
const SAN_CLEMENTE_LANDING = `https://docs.google.com/gview?url=${encodeURIComponent(SAN_CLEMENTE_TRAINING_PDF)}&embedded=true`;
const FULLERTON_AGENDA =
  "https://fullerton.legistar1.com/fullerton/meetings/2022/1/2010_A_City_Council_-_Successor_Agency_-_Housing_Authority_22-01-18_Agenda.pdf";

describe("landsOnLegistarTraining", () => {
  it.each([
    ["San Clemente's clip 109 agenda, a training-site PDF in Google's viewer", SAN_CLEMENTE_LANDING, true],
    ["the training-site PDF itself", SAN_CLEMENTE_TRAINING_PDF, true],
    ["a training site on legistar.com", "https://huntingtonbeach-training.legistar.com/Calendar.aspx", true],
    ["Fullerton's clip 1386 agenda on its production Legistar site", FULLERTON_AGENDA, false],
    ["the production PDF in Google's viewer", `https://docs.google.com/gview?url=${encodeURIComponent(FULLERTON_AGENDA)}`, false],
    ["a Granicus event agenda", "https://san-clemente.granicus.com/GeneratedAgendaViewer.php?view_id=1&event_id=1081", false],
    ["Google's viewer naming no document", "https://docs.google.com/gview?embedded=true", false],
    ["a host merely containing training", "https://training.legistar.com/x.pdf", false],
    ["a training host on another domain", "https://san-clemente-training.legistar1.com.example.org/x.pdf", false],

    ["a host beneath a training host", "https://files.san-clemente-training.legistar1.com/x.pdf", false],

    ["a Granicus page whose url parameter names a training PDF", `https://san-clemente.granicus.com/AgendaViewer.php?url=${encodeURIComponent(SAN_CLEMENTE_TRAINING_PDF)}`, false],
    ["a link that did not open", "", false],
  ])("%s", (_label, landing, expected) => {
    expect(landsOnLegistarTraining(landing)).toBe(expected);
  });

  it("reads the wrapped document's host, over seeded tenants, domains and hosts", () => {
    const pick = seeded(110_109);
    const letters = "abcdefghijklmnopqrstuvwxyz0123456789-";
    const domains = ["legistar.com", "legistar1.com", "granicus.com", "example.org"];
    for (let run = 0; run < 300; run += 1) {
      const tenant = `${letters[pick(26)] ?? "a"}${Array.from({ length: 1 + pick(14) }, () => letters[pick(letters.length - 1)] ?? "a").join("")}`;
      const training = pick(2) === 1;
      const domain = domains[pick(domains.length)] ?? "legistar.com";
      const pdf = `https://${tenant}${training ? "-training" : ""}.${domain}/${tenant}/meetings/a.pdf`;
      const viewer = `https://docs.google.com/gview?url=${encodeURIComponent(pdf)}&embedded=true`;

      const expected = training && (domain === "legistar.com" || domain === "legistar1.com");
      expect([landsOnLegistarTraining(pdf), landsOnLegistarTraining(viewer)]).toEqual([expected, expected]);
    }
  });
});

describe("googleViewerTarget", () => {
  it("is the document Google's viewer wraps, and null for a viewer naming none or another page", () => {
    expect(googleViewerTarget(new URL(SAN_CLEMENTE_LANDING))).toBe(SAN_CLEMENTE_TRAINING_PDF);
    expect(googleViewerTarget(new URL("https://docs.google.com/gview?embedded=true"))).toBeNull();
    expect(googleViewerTarget(new URL(FULLERTON_AGENDA))).toBeNull();
    expect(googleViewerTarget(new URL(`https://san-clemente.granicus.com/AgendaViewer.php?url=${encodeURIComponent(FULLERTON_AGENDA)}`))).toBeNull();
  });
});
