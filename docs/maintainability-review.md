# Phase 4.3 maintainability and coverage

Implemented 22 December 2026.

## Account onboarding

The account session includes an onboarding completion flag from PostgreSQL. A traveller who chooses Home, planning, diary capture or community discovery records completion using the authenticated, idempotent `PUT /api/me/onboarding` endpoint. The account is identified by the verified session. The database keeps the first completion timestamp and includes it in the traveller's private profile and data export.

The browser retains this choice in its account-scoped local journal. A choice made offline or during a temporary API failure is retried on reconnect, with an account-generation check to prevent an old response changing a different account. Previous browser-only completion markers are migrated when that account next connects. A previously completed account opens Home in another browser after synchronization. A new account remains eligible for the welcome page.

## Database migrations

The former cumulative schema is frozen in `backend/src/db/migrations/0001-baseline.sql`. It upgrades supported unversioned installations, including old draft pins, earlier GPS records and existing foreign keys. Version 0002 seeds the initial editorial catalog while preserving existing destination edits. Version 0003 adds onboarding completion to travellers.

The migration runner reads ordered SQL files, checks their SHA-256 checksums against the `schema_migrations` table and commits pending migrations and history together inside a PostgreSQL transaction. A transaction-level advisory lock serializes concurrent startups. If any migration fails, the pending changes and history roll back. Earlier committed versions remain intact. The runner checks applied history for missing, modified or out-of-order migrations, preventing a changed script from being silently replayed.

From the backend directory:

```powershell
npm run db:migrate
```

This command can run separately before deployment. API startup also applies pending versions for compatibility with local development. An up-to-date database performs the version check and skips schema and catalog initialization. To add a change, create the next numbered SQL file. Preserve committed migration files and correct a previously applied schema change with a forward migration.

The legacy upgrade test creates a separate synthetic schema containing pre-versioned records, runs two migration processes concurrently and checks that plan attribution, photos, route history and customized catalog content survive. A second test introduces a failing migration, verifies rollback, retries a repaired pending file and checks that a modified applied migration is rejected.

Reference documentation for transaction-scoped locks.

- [PostgreSQL advisory locking functions](https://www.postgresql.org/docs/18/functions-admin.html)

## Test coverage

- Account-scoped onboarding tests exercise offline completion, retry, reconnect, a fresh browser record, legacy markers and a delayed response after account switching.
- Shared loading and error states are exercised by a browser fixture. Invalid plan duration, accessible labels, keyboard skip navigation, dialog focus, Escape and retained form values are checked through actual interface controls. The existing 50-view audit now fails if its interactive-label heuristic identifies an unlabeled control.
- PostgreSQL API integration coverage includes competing edits at the same revision, a replay-safe winner and loser retry, signed authenticated thumbnail delivery, private grants and revocation, unpublishing, score changes and GPS batch replay. The media provider is mocked in the isolated tests.
- The real-database browser journey opens the real React app through two isolated synthetic sessions and a loopback API fixture using the same production route implementations. It plans a solo trip, records a visit and responsible tip, finishes and publishes, searches from the second account, votes helpful, imports the plan with attribution, reopens the owner in a fresh browser, unpublishes, shares privately and revokes the reader. The copied itinerary remains available.

The loopback test identity adapter is restricted to the two synthetic fixture IDs and is outside the production server and frontend build. It does not require external Clerk or Cloudinary credentials.

## Run locally

From the backend directory, after starting the configured local PostgreSQL cluster:

```powershell
npm run test:db
npm run test:journeys
```

Both commands create separate disposable databases. The first requires integration results with no skipped tests, and the second starts the real-database Playwright test. To run the required backend suite against an explicitly supplied disposable database in another environment, set `TEST_DATABASE_URL` and run `npm run test:ci`.

From the frontend directory:

```powershell
npm run lint
npm test
npm run build
npx playwright test --config=playwright.config.js --workers=1
npx playwright test --config=playwright.dev.config.js --workers=1
```

The production config exercises the built offline shell. The development config selects only signed-in development fixtures. The integration config requires `TEST_DATABASE_URL` and selects only real-database journeys. Local browser runs normally use Chrome. On a constrained machine, the optional `TREDIT_BROWSER_EXECUTABLE` can select an installed Chromium executable. CI installs the Chromium build matching Playwright.

## Verified results

- 22 frontend unit tests passed, plus lint and the production build.
- Seven required backend tests passed with no skips, using an isolated PostgreSQL database. The required-test command fails if the database connection is missing.
- Nine production offline browser tests and seven signed-in browser tests passed. The screen audit checked 50 route-width combinations with zero document overflows, page exceptions or unlabeled interactive elements under the audit heuristic.
- One real-database browser test passed across the full solo and two-account journey, including an owner reopening in a fresh browser and access revocation.
- The existing development database reports all three migration versions as applied. The explicit migration command reports that the schema is up to date, and the API health endpoint returns 200.

Branded Chrome encountered a Windows paging-file limit during verification. The local tests completed using an installed Chromium headless shell, with offline state explicitly emulated in the offline test fixture for browser builds that continue to report an online navigator during a service-worker navigation. Network requests remained disabled. The production suite also passed with the synthetic public key used by CI.

## Continuous integration

[The verification workflow](../.github/workflows/verification.yml) installs locked dependencies with Node 22, starts a fresh PostgreSQL 18 service container, requires backend integration tests without skips, and runs frontend lint, tests and production build. It installs Chromium, then runs the production, signed-in and real-database browser suites sequentially. Failure traces and screenshots are retained as workflow artifacts. It uses synthetic credentials for the disposable service and a synthetic public Clerk key for the offline app shell.

The workflow runs on pushes and pull requests. The workflow YAML was parsed locally and all equivalent test suites ran successfully with disposable databases. The hosted workflow awaits the next repository push or pull request.

- [GitHub Actions service containers](https://docs.github.com/en/actions/tutorials/use-containerized-services/use-docker-service-containers)
- [Playwright continuous integration](https://playwright.dev/docs/ci)

Physical low-end phone testing and real traveller/production beta measurements remain the field-validation work in Phase 4.
