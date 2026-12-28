# Contributing: Adding a City Council or State

Council Alerts uses deterministic, per-platform parsers and a strict central registry. Every municipality must be registered in all six places below so the collector, database categories, time zones, and public search portal stay in sync.

## Supported Meeting Platforms

The collector (`packages/watcher`) includes parsers and clients for:

- AgendaLink (`agendalink_structural`)
- CivicClerk (`civicclerk_structural`)
- CivicPlus AgendaCenter (`civicplus_structural`)
- Destiny AgendaQuick (`destiny_structural`)
- DNN Digital Assets (`dnn_digital_assets_structural`)
- eScribe (`escribe_structural`)
- GovAccess Archive (`govaccess_archive_structural`)
- Granicus (`granicus_structural`)
- Laserfiche Portal (`laserfiche_portal_structural`)
- Legistar (`legistar_structural`)
- OnBase (`onbase_structural`)
- PrimeGov (`primegov_structural`)
- Provox iCompass (`provox_structural`)
- Revize (`revize_structural`)
- WordPress Year Pages (`wordpress_year_pages_structural`)

## Step-by-Step: Add a New City Council

Pick a lowercase kebab-case jurisdiction slug (for example, `springfield` or `springfield-il` if expanding across states) and register it in each file:

1. **Public portal jurisdictions** — `packages/shared/src/public-portal-jurisdictions.ts`
   Add an entry to `PUBLISHED_JURISDICTIONS` with `jurisdiction`, `kind: AgencyKind.City`, and `basis`.

2. **Display label** — `packages/shared/src/category-labels.ts`
   Add `"<slug>": "<Display Name>"` to `JURISDICTION_LABELS`.

3. **IANA time zone** — `packages/shared/src/jurisdiction-time-zones.ts`
   Add `{ jurisdiction: "<slug>", timeZone: "<IANA/Zone>" }` to `JURISDICTION_TIME_ZONES`.

4. **Document category slugs** — `packages/shared/src/document-category-slug.ts`
   Add the `<slug>.council.{agenda,minutes,attachment,staff-report,transcript}` members to `CategorySlug`.

5. **Published body allowlist** — `packages/public-portal/src/public-portal-bodies.ts`
   Add `"<slug>.council"` to `PUBLISHED_BODIES`.

6. **Source registry entry** — `packages/civic-sources/src/source-registry/`
   Add the `RegisteredBody` definition (platform, source URL/config, `archiveFloorDate`, and `watcherActions`) and include it in `SOURCE_REGISTRY` in `packages/civic-sources/src/source-registry/index.ts`.

## Adding a New Platform

If a city uses a meeting platform not listed above:

1. Add the `MeetingPlatform` and `SourceType` enum members in `packages/shared/src/meeting-platform.ts`.
2. Add the strict source-config decoder in `packages/civic-sources/src/source-registry/platform-configs/`.
3. Implement the HTTP client under `packages/watcher/src/clients/<platform>/` and structural parser under `packages/watcher/src/parsers/meeting/`.
4. Register the parser in `packages/watcher/src/parsers/register-defaults.ts`.
5. Add offline unit tests backed by captured fixtures and `@councilalerts/shared`'s `startStubServer` (never hit live municipal sites in `npm test`).

## Verification

Run the full build and test suite before opening a pull request:

```bash
npm run check
```

The registry consistency suites in `packages/civic-sources/tests/` verify that every registered body has valid categories, labels, time zones, and publication policy entries.
