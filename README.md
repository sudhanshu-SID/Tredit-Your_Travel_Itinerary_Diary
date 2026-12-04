# Tredit

Tredit is a private travel diary and a community platform for responsible travel. It helps travellers document their journeys, learn from other people's experiences, and contribute practical advice for the next visitor.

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
2. Explore published diaries by destination, title or contributor, and filter by pin category.
3. Bookmark a diary, follow a contributor or import a published itinerary into upcoming plans with attribution.
4. Start a named private trip diary, or start an imported plan.
5. Add notes, food, spot, stay and transport pins with optional photos, place names and responsible-travel tips. Enable GPS separately when route recording is wanted.
6. Finish the trip to archive it in the Ledger.
7. Keep the diary private, share it with selected signed-in travellers or publish it for the community.
8. Recognize useful original responsible-travel tips with helpful votes.

Profile collects published diaries, bookmarks, followed contributors' diaries and private diaries shared with the traveller. Private sharing uses the recipient's traveller ID from their profile, and access can be revoked.

## Responsible travel and contributor recognition

Tredit encourages better travel choices by making practical advice discoverable and giving contributors feedback when others find it helpful.

Each distinct helpful vote from another traveller on an original responsible-travel tip in a published diary earns one Tredit Score point. Authors cannot vote for themselves. Readers can withdraw votes. Imported tips retain attribution and cannot earn another set of points. Making a diary private removes its votes from the displayed total.

The score reflects community appreciation. Environmental benefits depend on the advice and the choices travellers make. The MVP relies on community feedback, with accuracy verification and measured environmental impact left for future development.

## Current capabilities and boundaries

The local app connects account sign-in, persistent diaries, optional GPS recording, manual pins, photos, archiving, discovery, follows, bookmarks, itinerary imports, private sharing and helpful voting.

Diaries start privately. GPS requires a separate action and pauses when leaving the trip screen. Shared readers receive diary entries and place descriptions, while exact coordinates and recorded routes remain accessible to the owner. Saving requires connectivity, and a failed pin save leaves the editor open.

The destination catalog currently contains six editorial entries. Community diaries and insider tips come from saved traveller contributions. The app runs locally. Public deployment, moderation, reporting outdated or harmful advice, verified local guidance and measured environmental impact are future work.

## Implementation

- React and Vite with React Router, Zustand and Tailwind CSS.
- GSAP animations, Lucide icons and Leaflet maps.
- Express and PostgreSQL for the API and traveller data.
- Clerk for account access and Cloudinary for authenticated pin photos.

## Run locally

Use Node.js 22.12 or newer, PostgreSQL, a Clerk application and a Cloudinary product environment. Tredit creates its tables on API startup. On Windows, the local setup command creates a dedicated cluster and application role using the installed PostgreSQL binaries.

1. Copy `backend/.env.example` to `backend/.env`. Set both Clerk keys, the Cloudinary URL and the frontend origin. For an existing PostgreSQL database, supply its connection string. For the Windows local database, leave DATABASE_URL empty. Keep the secret key and Cloudinary URL on the server.
2. Copy `frontend/.env.example` to `frontend/.env.local` and set VITE_CLERK_PUBLISHABLE_KEY to the publishable key for the same Clerk application. Enable a free sign-in method such as email codes in the Clerk dashboard.
3. In `backend`, run `npm ci`. On Windows, run `npm run db:setup` once for a new local database, or `npm run db:start` after a reboot. The server binds to localhost port 55439 and stores its data under the ignored `backend/.local` directory. Run `npm run dev` to start the API. Use `npm run db:stop` to shut down the local database.
4. In `frontend`, run `npm ci` and `npm run dev`. Open the Vite URL. The default origin is `http://localhost:5173`, with `/api` proxied to port 5000. Set `APP_ORIGIN` to the exact origin you use.

For deployment, serve the frontend build and the API on the same HTTPS origin. Send `/api/*` to Express and frontend routes to the Vite build. Photo uploads are optional. A failed upload leaves the pin editor open.

## Verification

Run `npm run lint` and `npm run build` in `frontend`. In `backend`, set `TEST_DATABASE_URL` to a disposable PostgreSQL database and run `npm test`. Integration tests exercise the API with two isolated test identities. Verifying provider sign-in and real photo delivery requires configured development accounts.
