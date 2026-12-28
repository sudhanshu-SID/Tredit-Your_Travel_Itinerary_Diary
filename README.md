# Tredit

Tredit is a private travel diary and a community platform for responsible travel. It helps travellers document their journeys, learn from other people's experiences, and contribute practical advice for the next visitor.

The [remaining work and priorities](docs/left_to_do_state.md) start with making Tredit useful to a traveller with an empty community feed. Diary management, offline capture, independent trip planning and day-wise GPS maps are implemented. Real-phone battery calibration remains pending. Later work includes responsible travel improvements and private shot lists for travel videos.

The MVP connects learning before a trip with contributing after a trip. A beginner can arrive looking for guidance, use a fellow traveller's diary, and return with useful observations of their own.

## Why this project exists

Travel knowledge often stays scattered across photos, messages and personal memories. New travellers need practical context about getting around, choosing places to stay and respecting the communities and environments they visit. Experienced travellers need a simple way to preserve and share what they have learned.

Tredit brings these experiences into diaries with place-based pins and responsible-travel tips. Advice could cover a drinking-water refill point, a public bus connection, a locally run homestay, local customs or ways to avoid disturbing wildlife.

## Who it helps

- New travellers can discover diaries, save useful advice and use an existing itinerary as a starting point for their own journey.
- Experienced travellers can keep a personal archive, share practical knowledge, retain attribution when their itinerary is copied and earn recognition for helpful contributions.
- Both groups can contribute from their own experience. A first trip can produce a useful tip for someone else.

## The MVP journey

1. Sign in and complete onboarding.
2. Explore published diaries by destination, title or contributor, and filter by pin category. Switch to Practical tips to find individual advice by travel-tip category or keywords across diaries and within a destination.
3. Bookmark a diary, follow a contributor and create a private itinerary from scratch or import a published diary with attribution.
4. Start a named private trip diary or activate a saved plan. Track visited or skipped planned stops while recording actual experiences.
5. Add notes, food, spot, stay and transport pins with optional photos, place names and categorized responsible-travel tips. Enable GPS separately when route recording is wanted.
6. Finish the trip to archive it in the Ledger.
7. Keep the diary private, share it with selected signed-in travellers or publish it for the community.
8. Recognize useful original responsible-travel tips with helpful votes.

Profile collects published diaries, bookmarks, followed contributors' diaries and private diaries shared with the traveller. Private sharing uses the recipient's traveller ID from their profile, and access can be revoked.

## Responsible travel and contributor recognition

Tredit encourages better travel choices by making practical advice discoverable and giving contributors feedback when others find it helpful.

Each distinct helpful vote from another traveller on an original responsible-travel tip in a published diary earns one Tredit Score point. Authors cannot vote for themselves. Readers can withdraw votes. Imported tips retain attribution and cannot earn another set of points. Making a diary private removes its votes from the displayed total.

Profile includes contribution history, points by category and unread helpful-vote activity. Travellers can also confirm advice they personally found still useful. Those confirmations are separate from Tredit Score, and both responses are cleared if the advice changes.

Travellers can optionally record when they visited or checked a place. Readers can report outdated information, suggest corrections and report harmful, misleading or sensitive content. Profile shows reports and appeals. Provisioned moderators have a separate review queue with reversible entry hiding and recorded decisions.

The score reflects community appreciation. Environmental benefits depend on the advice and the choices travellers make. The MVP relies on community feedback, with accuracy verification and measured environmental impact left for future development.

## Current capabilities and boundaries

The local app connects account sign-in, persistent diaries, independent trip planning, itinerary imports, optional GPS recording, manual pins, photos, archiving, discovery, follows, bookmarks, private sharing and helpful voting.

Create a trip plan from Home, the Trip screen or the Ledger. Set a duration and optional departure date, then arrange places day by day. After departure, mark stops visited or skipped and record separate diary entries linked to planned stops. The original itinerary remains private for comparison after the trip.

Diaries start privately. GPS requires a separate action and pauses when leaving or hiding the trip screen. Recorded routes and exact pin coordinates remain accessible to the owner by default. A pin owner can explicitly enable sharing its saved map point for directions. Readers otherwise receive diary entries and place descriptions and can open named places in Google Maps.

The owner's map shows estimated distances, day-wise routes and separate recording segments. Balanced and precise GPS modes filter unreliable fixes and stationary jitter. Use the current-location button to view a position without starting a recording. Pins can use GPS, a recorded route point, a manually selected map point or a place name. An accidental day transition can be undone while retaining any captured entries and route points.

After an online sign-in and app-shell preparation, travellers can start a diary, edit entries, add photos and record GPS points offline. Changes and unfinished editor input are stored in IndexedDB for that account. The sync status shows pending work and retries after reconnecting. Conflicts require an explicit traveller decision. Server synchronization, community actions and new map tiles require connectivity. Sign-out locks offline access and retains unsynced drafts for the original account.

The destination catalog currently contains six editorial entries. Community diaries and insider tips come from saved traveller contributions. The app runs locally. Public deployment, moderation, reporting outdated or harmful advice, verified local guidance and measured environmental impact are future work.

## Implementation

- React and Vite with React Router, Zustand and Tailwind CSS.
- GSAP animations, Lucide icons and Leaflet maps.
- Express and PostgreSQL for the API and traveller data.
- Clerk for account access and Cloudinary for public destination images and authenticated pin photos. The catalogue stores versioned HTTPS image URLs. The offline worker caches featured photos during installation and other photos as they load.

## Run locally

Use Node.js 22.12 or newer, PostgreSQL, a Clerk application and a Cloudinary product environment. Tredit applies pending versioned database migrations on API startup. On Windows, the local setup command creates a dedicated cluster and application role using the installed PostgreSQL binaries.

1. Copy `backend/.env.example` to `backend/.env`. Set both Clerk keys, the Cloudinary URL and the frontend origin. For an existing PostgreSQL database, supply its connection string. For the Windows local database, leave DATABASE_URL empty. Keep the secret key and Cloudinary URL on the server.
2. Copy `frontend/.env.example` to `frontend/.env.local` and set VITE_CLERK_PUBLISHABLE_KEY to the publishable key for the same Clerk application. Enable a free sign-in method such as email codes in the Clerk dashboard.
3. In `backend`, run `npm ci`. On Windows, run `npm run db:setup` once for a new local database, or `npm run db:start` after a reboot. The server binds to localhost port 55439 and stores its data under the ignored `backend/.local` directory. Run `npm run dev` to start the API. Use `npm run db:stop` to shut down the local database.
4. In `frontend`, run `npm ci` and `npm run dev`. Open the Vite URL. The default origin is `http://localhost:5173`, with `/api` proxied to port 5000. Set `APP_ORIGIN` to the exact origin you use.

For deployment, serve the frontend build and the API on the same HTTPS origin. Send `/api/*` to Express and frontend routes to the Vite build. Photo uploads are optional. A failed upload leaves the pin editor open.

Use a [production Clerk instance](https://clerk.com/docs/guides/development/deployment/production) for the public domain. Set `VITE_CLERK_PUBLISHABLE_KEY` to its live publishable key before building the frontend. Set the matching `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` on the server. With `NODE_ENV=production`, the API requires live keys and an exact HTTPS `APP_ORIGIN` without a trailing slash. Development keys are suitable for local testing.

### Local demo data

After signing in once, run `npm run db:demo` in `backend` to populate a local development database with labelled fictional contributors, community diaries, personal history, an active diary, upcoming plans, imported stops, map route samples, community spots, votes, bookmarks and sharing. Refresh the app to see the data. With multiple accounts, specify `npm run db:demo -- --owner=<traveller ID>` using the ID shown in Profile. Use `--community-only` for public demo diaries and practical map spots without adding personal trips. Open Explore and select Community map to browse labelled fictional examples across all eight categories. Add `--photos` to attach pictures from the existing destination catalog through the configured authenticated Cloudinary storage. The script uses stable fixture IDs, preserves existing diary records, and skips creating an active demo diary when another trip is already active.

Run `npm run db:moderator` in `backend` to grant the sole existing local development traveller access to the moderation queue. Use `--owner=<traveller ID>` when multiple accounts exist. The demo includes reports, appeals, observation dates and a fictional recognition signal. Refresh Profile and select Moderation or Reports & appeals. Production moderator grants require a trusted operator to provision the appropriate account in the `moderators` table.

## Verification

Run `npm run lint`, `npm test` and `npm run build` in `frontend`. With Chrome installed, run `npm run test:browser` for the offline journey against the production build. Run `npm run test:browser -- --config playwright.dev.config.js` for the same journey against Vite development mode. Both browser tests use an isolated synthetic account.

In `backend`, set `TEST_DATABASE_URL` to a disposable PostgreSQL database and run `npm test`. Integration tests exercise ownership and synchronization with two isolated identities. Verifying live provider sign-in, photo delivery and sync requires configured development accounts.


### Destination catalog

The development database is seeded with ten editorial destinations, including six featured places, plus villages, a city and a landmark. Explore > Destinations searches the catalog. To update or add reviewed locations, copy the record structure in `backend/src/db/catalog-seed.json`, include an approximate map center, aliases and source-linked guide details with a review date, and run `npm run db:catalog -- <reviewed-json-file>` in the backend. Startup migrations preserve existing catalog edits. Use the database credentials of the intended environment.

Explore > Places & entries searches public diary pins and community spots. Profile > Saved places manages independently saved entries and adds them to upcoming plans. The demo seed adds three examples to the selected development account.


### Profiles, privacy and collaboration

Profile > About edits biography, interests and preferences and controls public profile visibility. Travel map displays only the signed-in traveller's personal visits. Privacy & data contains blocked travellers, report status, JSON export, protected photo download links, local draft export, the beta interaction survey and account deletion. The account deletion action uses Clerk's recent-authentication check and a retryable identity removal worker. Configure `CLERK_WEBHOOK_SIGNING_SECRET` and subscribe to `user.deleted` at the production `/api/webhooks/clerk` endpoint to handle account removal initiated directly in Clerk as well. See [Clerk's webhook setup](https://clerk.com/docs/guides/development/webhooks/syncing). Configure the production webhook during deployment; no actual identity is deleted by the test fixtures.

Archived private diaries support expiring recipient-specific links. Upcoming plans include a Plan together section to grant viewer/editor roles and revoke access. The demo seed adds fictional public contributor profiles, one personal visit, two shared upcoming plans with different permissions, and example traveller report and interaction feedback records.

### Backend load and isolated verification

From the backend directory, run `npm run test:db` for required integration tests and `npm run test:journeys` for the two-account browser journey against separate disposable databases on the configured Windows local cluster. Run `npm run db:migrate` to apply pending database versions before startup. Run `npm run bench:load` for the synthetic load benchmark, including concurrent discovery, reconnects and mocked photo uploads. The test and benchmark commands use uniquely named temporary databases and leave the development database intact.

The API uses compact account summaries, bounded discovery and private route pages, targeted diary refreshes and GPS batches. Database pool size and timeouts can be configured in `backend/.env` using the defaults in `.env.example`. See [backend load review](docs/backend-load-review.md) for measurements and provisional performance budgets.

The [maintainability review](docs/maintainability-review.md) describes versioned migrations, account onboarding, verification commands and the GitHub Actions workflow.
