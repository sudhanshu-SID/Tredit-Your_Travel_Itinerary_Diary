# Technical Architecture

## 1. Tech Stack
- **Frontend Framework:** React (Vite setup)
- **Routing:** React Router v7
- **Styling:** Tailwind CSS (customized with a robust design system)
- **State Management:** Zustand (`src/store/useStore.js`, API-backed session state)
- **Animations:** GSAP (GreenSock) for high-end micro-interactions
- **Icons:** `lucide-react`
- **Mapping:** Leaflet (`react-leaflet`)
- **Backend / Database:** Express.js + PostgreSQL for persistent relational storage. Clerk verifies sessions and Cloudinary stores authenticated photos.

## 2. Folder and File Structure

We follow a modular monorepo structure to separate frontend presentation from backend logic.

```
Tredit/
├── docs/                # Project memory, planning files, and architecture docs
│   └── prototypes/      # Legacy static HTML UI prototypes for reference
├── backend/             # Node.js + Express backend application
│   ├── package.json     # Backend dependencies and scripts
│   └── src/
│       ├── config/      # Environment variables and database connection config
│       ├── controllers/ # Request handlers (Business logic entry)
│       ├── db/          # PostgreSQL connection, migrations, and raw SQL
│       ├── middleware/  # Custom Express middlewares (Auth, Error Handling)
│       ├── models/      # Relational data models representing DB tables
│       ├── routes/      # Express API route definitions
│       ├── utils/       # Shared backend helper functions
│       └── server.js    # Express application entry point
└── frontend/            # React + Vite frontend application
    ├── index.html       # Vite entry HTML
    ├── package.json     # Frontend dependencies and scripts
    ├── public/          # Static assets served as-is
    └── src/
        ├── assets/      # Global assets processed by Vite
        ├── components/
        │   ├── common/  # Reusable UI components (TripCard, Buttons)
        │   └── layout/  # Structural components (BottomNav, WithNav wrapper)
        ├── pages/       # Route-level React components
        │   ├── Home/
        │   ├── Profile/
        │   ├── Trip/
        │   ├── TripDetail/
        │   ├── Ledger/
        │   ├── Explore/
        │   ├── Destination/
        │   └── Onboarding/
        ├── store/       # Zustand store for global state management
        ├── utils/       # Frontend helper functions
        ├── App.jsx      # Main router configuration
        └── index.css    # Global Tailwind imports and base styles
```

## 3. App Flow & Architecture Diagram
- **Onboarding:** Initial user entry, snap-scroll storytelling, minimal login.
- **Home / Dashboard:** User lands on a bento-grid layout displaying active trips and key stats.
- **Active Trip Flow:** User starts tracking -> `Trip.jsx` handles state -> Map updates -> User adds Pins -> End Day / Finish Trip.
- **Ledger Flow:** Finished trips move to `Ledger.jsx` -> Tredit score calculated and displayed.
- **Explore Flow:** Search published diaries or individual practical tips -> filter by category or destination -> open the original diary entry and its directions.

## 4. Edge Cases & Considerations
- **Connectivity:** IndexedDB stores the traveller's own cached diaries, queued capture operations and unfinished editor input. GPS points are persisted locally while recording is enabled. First sign-in, synchronization and loading new map tiles require connectivity.
- **Privacy:** GPS tracking must always require explicit consent ("Start Tracking My Day"). Fallback to manual location entry.
- **Performance:** Extensive GSAP animations and Leaflet maps require optimization on low-end devices.

## 5. Planned engineering work

The current API builds a snapshot of visible diaries and pins for the client. Many writes trigger a full refresh. Measure the cost before separating paginated summaries from diary details, moving discovery filters to the server and returning smaller updates after writes. Preserve access checks for every read and write.

Responsible-travel advice retains the existing `ethicalNote` JSON field, with an optional validated `tipCategory` field on diary pins and planned stops. Legacy entries without a category remain valid, and older edit payloads preserve an existing category when advice is retained. Import preserves category and attribution. Client-side individual-tip search uses published diaries from the existing authorized snapshot, reuses the destination filter and excludes private diaries and planned stops. Server-side query and pagination work is tracked in Phase 4.2.

Recognition uses separate unique reader-and-pin records for helpful votes and confirmations. A helpful-vote notification receipt is retained per reader and original tip, with an unread timestamp state. The inbox reads only currently eligible votes on diaries published by the authenticated author and groups the latest 30 tips. A lightweight unread endpoint polls at most every 90 seconds while the browser is visible, plus when returning to the tab. The full contribution summary is fetched when requested, with saved own-diary data used offline. The notification detail is kept online only.

Recognition writes serialize per actor and lock the diary and pin to enforce eligibility and idempotence. An indexed rolling action log supports a ten-minute addition budget and flags for repeated actions and concentrated votes. Exact duplicate advice checks run on publication and published diary edits. Review signals contain identifiers and counts without advice text, are retained for a limited period, and will inform the moderation workflow in Phase 2.3. The API preserves withdrawals and category-only edits, and clears votes, confirmations and notification receipts together when advice changes.

Trust and moderation use an explicit `observedOn` calendar date on pin entries, with the latest confirmation timestamp from distinct reader responses. `tip_reports` and `tip_appeals` store submitted details, state and review decisions. The `moderators` table is provisioned by a trusted operator, independently of ordinary sign-in and profile updates. The server checks the role for each queue read, photo request and decision. The local `db:moderator` provisioning command is restricted to the development database.

The moderation state and current decision reference live on the pin row, so hiding content advances the parent diary revision and applies to photo access, sharing, itinerary copying, discovery and recognition. Review operations lock the diary and pin before review records, validate the reviewed content version and record the decision in the same transaction. Pending appeals superseded by a newer decision are closed explicitly. Reports retain no copy of the entry's private text or coordinates. Moderators see public fields of a reported entry or the current entry expressly submitted by its owner in an appeal. Own cases are excluded from a reviewer's queue.

The trust and moderation endpoints return bounded pending queues and recent decisions. Reports and appeals have account-scoped submission limits, and repeated identical pending submissions are idempotent. Review actions do not require synchronizing unrelated private diary edits. Moderator responses and report activity stay in online memory; the existing diary journal retains original owner entries and their saved observation dates.

The [remaining work](left_to_do_state.md) tracks these changes alongside versioned migrations, load testing and security checks.

## 6. Offline capture and synchronization

The client stores an account-scoped journal with the last server revision and pending operations in IndexedDB. The same journal supplies the private diary UI during connection loss. Editor drafts are stored separately by account and trip or pin. Shared and other travellers' diaries are kept in online memory only. The service worker precaches public app-shell assets and excludes API requests.

The `POST /api/sync` endpoint verifies the authenticated traveller and expected diary revision. A transaction applies a change and records its operation ID together with the result. PostgreSQL revisions change when trips, pins, planned stops or route points are modified. A repeated operation returns its prior result. Upload cleanup is queued for unused photos. The client retains conflicting changes until the traveller resolves them.

Offline access uses the last locally verified account on the current browser. Sign-out locks the local session, and an online session must match the queued operation's owner before uploading. Remote account revocation is checked when connectivity returns. Local journal storage depends on browser storage availability, and new map tiles are outside the app-shell cache.

## 7. Independent trip planning

Trips store the optional planned departure date and duration separately from the actual start and finish timestamps. The `planned_stops` table stores a stop's day, order, content, attribution and visit status. The itinerary's content and dates can be edited while the trip is a draft. Starting a trip retains those values and enables visit-status changes.

Actual diary pins remain in the pins table. A firsthand entry may reference a planned stop, and recording the visit marks that stop visited in the same transaction. Snapshot responses include the plan and its linked stop IDs only for its owner. Imported advice remains attributed in the plan and does not receive helpful votes.

Plan creation, changes to dates and stops, activation and visit status use the same offline journal and revision checks as diary capture. Upgrading an existing installation moves old draft pins into planned stops while preserving their IDs, attribution, ordering and photos. Existing active and archived diaries are retained as previously recorded.

## 8. Route samples and map privacy

Route points now include an optional diary day, capture timestamp, accuracy, segment UUID and stable client sample identifier. These fields are nullable for historical points whose original metadata is unknown. Owner-only route detail responses expose the samples. The existing coordinate-pair response is retained for compatibility.

The foreground position watcher filters stale, inaccurate, stationary and implausible fixes before queuing an operation. Pausing, hiding the screen, changing tracking mode or recovering after a significant interruption starts a new segment. The client calculates approximate geographic distances per segment and day without joining gaps. Undoing an accidental day transition moves its pins and route points into the previous day and preserves the route segment boundaries.

Pin location may come from a current GPS fix, manual map selection or a route sample. The server resolves a linked sample from the owner's trip and uses its recorded coordinates. Exact pin coordinates, accuracy and route associations remain private by default. A separate per-pin sharing setting reveals only the saved destination coordinates to authorized readers. The original captured route stays owner-only.

The map uses the standard OpenStreetMap interactive tile service. It does not prefetch or store offline tile packs in the service worker. The [map and route research](map-route-research.md) records provider terms, native background location options, storage estimates and a field battery test protocol.

## 9. Community map of practical travel spots

The authenticated map endpoints under `/api/spots` serve a separate public feed, search, nearby suggestions, spot details and owner management. The `community_spots` table indexes coordinates using PostgreSQL GiST point containment and text using GIN full-text search. Archived spot backing records reuse the existing pin, photo, helpful-vote and moderation infrastructure. A dedicated `is_spot` flag excludes those backing records from diary snapshots, routes, imports and diary mutations. The diary snapshot includes only the owner's aggregate map score.

Map queries validate a geographic bounding box and zoom between 2 and 19, including antimeridian-crossing bounds. Server-side spatial grouping returns up to 150 clusters or individual spots. At maximum zoom, coincident points appear individually in the list. Viewport queries have a five-second PostgreSQL statement timeout. Search and nearby suggestions return at most 12 records, and owner management returns up to 100. The frontend debounces viewport and nearby queries and cancels outdated requests. Process-local per-account request limits allow 90 reads and 12 writes per minute. A PostgreSQL advisory lock and daily limit of 20 new spots per account protect creation across processes. Distributed request limiting and representative load benchmarks remain future infrastructure work. [PostgreSQL GiST operators](https://www.postgresql.org/docs/current/gist.html) document the spatial indexing operations.

Contributions require explicit consent to publish the selected location and fields. Owners can start from a diary pin they own, review the fields and choose whether to include a new photo. The source association is unique. The copied advice maintains its attribution, and the original diary link is returned only while the diary is public. Removing or hiding the source entry suppresses its linked spot. A linked spot can receive confirmations, with helpful-vote credit retained on the original advice. Standalone public spots participate in the existing recognition, report and appeal workflows. Owners can edit or withdraw spots through dedicated endpoints, with revision checks for edits and moderation restrictions preserved.

Account-scoped IndexedDB stores unfinished editors and queued publications. Stable client-generated spot UUIDs make repeated submissions idempotent. The publication queue waits for a locally captured source pin to synchronize before uploading a linked spot. Failed submissions retain the draft and can be retried or edited. The offline shell includes the map page and editor, while public map results remain online and the standard tile service is used for interactive browsing under the [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/).


## 10. Expanded discovery and saved entries

The `destinations` table is seeded from the reviewed `backend/src/db/catalog-seed.json` file at migration time. Existing catalog rows are preserved on startup. An operator can update or add rows using `npm run db:catalog -- <reviewed-json-file>` in the backend, which validates the records and upserts them in one transaction. The catalog supports city, town, village, region and landmark classifications, aliases, approximate map centers, featured order, optional imagery and source-reviewed guide entries. The featured catalog loads independently of the diary snapshot. The six original editorial suggestions remain available as an offline fallback.

Authenticated catalog queries use prefix full-text search and return up to 40 destinations. Destination pages display the guide's source link and review date. Guidance is editorial preparation advice and includes prompts to check current conditions with the source. Trip discovery filters recorded duration, departure month groups and styles inferred from visible pin types and responsible-travel categories.

The separate `/api/discovery/entries` endpoint searches individual public pins and map spots. Results expose only permitted coordinates and explicit public fields, return 30 records per page and use a five-second statement timeout. The map feed includes published diary points whose owners opted into direction sharing, excludes hidden and unshared points, and suppresses a diary point when it already has a visible linked community spot. A partial GiST index supports those shared points. Private routes remain outside discovery. Catalog, discovery and map requests have process-local per-account budgets.

The `saved_entries` table records individual bookmarks independently of diary bookmarks, with a 500-entry per-account limit and paginated results. Every detail, list and plan import rechecks public availability. When a source becomes private or hidden, the saved list shows an unavailable item with a remove action. It exposes no private source content. Deletion cascades to saved references. Source-attributed plan reuse validates that the receiving trip belongs to the traveller and is an upcoming draft, locks the plan row and appends an attributed stop on the selected day. Stable stop IDs make response retries idempotent. Original location coordinates, photos and recognition are excluded from the copied stop. The existing itinerary synchronization and revision conflict handling protect concurrent edits.


## 11. Profiles, private archives and interaction controls

The `traveller_profiles` table stores biography, interests, preferences and opt-in visibility flags separately from the identity record. The owner endpoint returns private profile details, contribution statistics and connection lists. Public profile access requires a signed-in viewer and the owner's opt-in, and includes only independently enabled statistics, preferences and connection lists. Public connection lists include only members who have opted into public profiles. Owner lists include up to 100 entries per direction. Published diaries retain independent visibility settings.

The personal travel map queries only the authenticated owner's recorded trips with actual entries and matches known destination names to the catalog. Catalog centers provide approximate map points. Unknown destinations remain listed for manual resolution. Users can record up to 500 additional visits with city, region, country, optional date and coordinates. These records are accessible only through owner endpoints. The private map reuses the interactive map canvas without requesting the community feed.

The bilateral `can_interact` predicate applies to diary snapshots, shared access, map viewport and search, entry discovery and media. Blocking deletes bilateral follows, shares, private link grants, plan collaboration, bookmarks, saved entries, confirmations, helpful votes and notifications. Pairwise advisory locks serialize new interactions with blocking. Unblocking restores eligibility to interact and leaves removed grants withdrawn. User reports have pending uniqueness and a daily submission budget. Reviewers cannot close their own reports or reports about themselves; authorized reviews retain notes.

Public diary URLs resolve using the current visibility rules. Private links store only hashed random tokens, are recipient-bound, expire after seven days, and require the signed-in recipient to redeem the link. Owners can revoke a link; revoking a recipient's private share also removes their link. A database trigger invalidates private links when publication changes. Shared diary detail verifies access when opened, on window focus and periodically, including before showing private content. Community data remains in online memory.

Draft collaboration is stored in `plan_collaborators`, separate from archived diary sharing. Viewers receive itinerary details only; editors use a dedicated online stop mutation endpoint. The server locks the draft and permission row, validates the revision, and records idempotency receipts. Editing is limited to adding, updating and removing planned stops. Starting a plan removes collaboration grants, and a later diary remains subject to the owner's ordinary sharing controls.

Personal data export returns the authenticated owner's server records in JSON, including private routes, plans, profile, visits, saved references, contributions and relationships. Photo downloads use protected API links; locally queued data can be exported separately from the offline journal. Account removal requires Clerk reverification and a live session, plus a typed confirmation. A transaction queues associated photo cleanup, removes owned records and relationships, anonymizes identifiable attribution in copied itineraries, and writes an account deletion record that prevents stale sessions from recreating the profile. A worker retries Clerk identity deletion and removes the raw identity from its queue once completed; a hashed tombstone expires after one day. The current browser clears only the deleted account's IndexedDB records and drafts and signs out. Another device must reconnect for its local account state to be invalidated. Existing third-party copies with legacy attribution that lacks identifiable provenance may retain historical text. For deletions initiated outside Tredit, the signed `user.deleted` webhook at `/api/webhooks/clerk` performs the same cleanup when configured. See [Clerk reverification](https://clerk.com/docs/guides/secure/reverification), [deleting users](https://clerk.com/docs/reference/backend/user/delete-user), and [signed webhooks](https://clerk.com/docs/guides/development/webhooks/syncing).

The optional beta interaction survey records one editable response per traveller. Moderators receive aggregate preferences and recent free-text feedback without account identifiers. The survey facilitates evaluation of comments, contributor questions, replies and notification preferences with actual beta travellers before opening new interaction channels.


## Phase 4.2 bounded account reads and operating limits

The current app opens with `/api/session`, paginated diary summaries and the active diary entries. Collection and advice filters run in PostgreSQL before pagination after access checks. Diary details and private route pages are loaded on demand. The account-scoped local journal preserves already downloaded private details and pending revisions when a summary arrives; foreign details stay in memory. Older clients can still use the rate-limited snapshot route.

Diary writes reconcile only the affected record; bookmark and follow actions patch local view state. Consecutive GPS operations are sent in batches of up to 50 with one atomic transaction, per-operation receipts and revision validation. A lost batch response can be retried safely.

Catalog data is public and cached separately with a 60-second lifetime. Private data and permission-checked photo delivery retain no-store headers. Cover thumbnails use signed Cloudinary transforms; device-side resizing reduces the size of large newly captured photos while preserving offline journal capture.

Database connections, pool waits, statement and lock timeouts, HTTP request duration and upload concurrency have explicit limits. See [the load review](backend-load-review.md) for measured results, budgets and reproduction commands.


## Phase 4.3 versioned schema and automated verification

The migration runner applies numbered SQL files from `backend/src/db/migrations`, serializes concurrent startup with an advisory transaction lock, checks applied file checksums and records versions atomically. The legacy one-time baseline upgrades existing databases without resetting traveller records. Catalog seeding is versioned and retains customized entries. The explicit `db:migrate` command can run before starting an API instance.

Onboarding completion is private account metadata returned by the session API. The idempotent completion endpoint records the timestamp and the local journal retains pending completion across offline use and temporary failure. Existing per-account browser markers are accepted on first reconnect.

The [maintainability review](maintainability-review.md) describes migration recovery, required integration coverage, the real-database browser fixture and CI workflow.
