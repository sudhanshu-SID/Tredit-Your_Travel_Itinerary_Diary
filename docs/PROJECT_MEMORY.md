# Tredit project handover

Updated 22 December 2026.

## Product decisions

PostgreSQL stores trips, pins, route points, follows, bookmarks, shares and votes. Clerk provides account sign-in. Cloudinary stores authenticated pin photos. A traveller earns one point for each distinct helpful vote from another traveller on an original responsible-travel tip in a published diary. Making the diary private removes those votes from the displayed total. Removing a vote reduces the total.

## Current implementation

The React app uses the Express API for traveller data. Private diaries, optional GPS capture, manual pins, photos, day transitions and archiving are connected. The Ledger opens the selected diary. Explore, destination guides and contributor profiles use visible trips. A reader can bookmark, follow, vote or import a published itinerary with attribution. Owners can grant and revoke access using a recipient's traveller ID.

The six destination images are an editorial catalog. Diary counts and insider tips come from PostgreSQL. The original MVP required connectivity for saves. Phase 1.2, recorded below, adds local capture and synchronization.

## Running and verifying

Follow the environment setup in the root README. The backend integration test passed against PostgreSQL 18 with two travellers. Browser checks covered mobile capture, publishing, desktop discovery, reload and profile preferences. The configured Clerk form rendered and the API returned 401 to a signed-out request. Windows local database setup, start and stop scripts are in the backend package. There is no deployed instance tracked by this repository.

## 4 December 2026 verification

A second backend launch reproduced EADDRINUSE on port 5000. The development launcher now recognizes the running Tredit API before starting nodemon. With the local backend restarted, a temporary Clerk development account reached onboarding and its traveller profile was saved. Through the frontend proxy, the account created a trip, attached a private Cloudinary photo, and retrieved the JPEG through the protected API route. The test account, database records and image were removed.

## 20 December 2026 planning update

The [roadmap](left_to_do_state.md) records five phases of remaining work. Prioritize a traveller who has no community content to draw on. Start with diary editing and deletion, offline capture, independent trip planning and maps. Apply privacy, backend load and testing checks as each feature is built.

Future exploration includes private plans for reels and videos tied to itinerary stops. Validate the idea with a shot checklist before expanding the scope. This update changes documentation only.

## 20 December 2026 — Phase 1.1 diary management

Owners can rename diaries, edit and delete pins, replace or remove photos, reorder entries within a day, discard upcoming plans and cancel an active trip with the option to retain its entries in the Ledger. A reader preview precedes publication.

The API checks ownership for every change. A changed tip loses its previous helpful votes. Deleting a diary cascades to pins, routes, votes, bookmarks and shares, while existing imported plans retain their attribution. The schema upgrade makes source links nullable after deletion and adds pin ordering. Photo removal is queued in PostgreSQL and retried after provider failures.

Frontend lint, production build and the owner/reader rendering test passed. Both backend tests passed against an isolated PostgreSQL database initialized with the prior schema. The expanded integration test covers unauthorized mutations, ordering, photo replacement and cleanup retry with a mocked provider, and deletion with surviving attributed copies. Browser and real Cloudinary deletion checks remain pending. The next implementation milestone is durable offline capture (1.2).

## 20 December 2026 — Phase 1.2 offline capture

Private diaries, pending operations, photos, GPS points and unfinished pin editor drafts are stored in account-scoped IndexedDB records. A service worker caches only the static app shell. An existing local session can reopen its own diary without Clerk or the API being reachable. Recording does not automatically resume after a reload. On reconnect the authenticated account drains its journal with backoff and manual retry.

The sync endpoint checks the owner, locks the diary, compares revisions and stores an operation receipt in the same transaction as the change. Replaying a committed operation cannot create a duplicate. Conflicts retain the local journal until the traveller explicitly retries, rebases or discards it. Sign-out locks local access and explains pending changes.

Automated journal and backend integration tests passed, as did isolated Chrome offline journeys using the production and Vite development servers. The test includes photo pin entry, GPS capture, reload, unsaved editor recovery and sign-out. Live provider sync and real-device battery or storage eviction behaviour remain to be checked. The next milestone is independent trip planning (1.3).

## 20 December 2026 — Phase 1.3 independent trip planning

Travellers can create upcoming plans independently from Home, Trip or the Ledger, set dates and duration, and add stops day by day. Imported itineraries can be customized, reordered and moved between days while keeping original contributor attribution.

Planned stops are stored separately from actual diary pins. Departure retains the original plan and allows visited, skipped and pending status updates. Recording a planned visit creates a separate firsthand diary entry and links it to the stop. The owner can compare the original itinerary with the finished diary. Sharing and publishing expose actual entries and keep the original plan private.

Plan operations work through the offline journal. The schema upgrade preserves earlier upcoming draft pins as planned stops, including their IDs, attribution and photo references. Previously started and archived diaries retain their original records.

Frontend lint, tests, production build, PostgreSQL integration tests and the isolated Chrome planning journey passed. Browser tests cover creating and customizing an offline plan, starting it, visiting a stop on a different actual day, skipping another stop and reopening the archived comparison. The next milestone is maps and route recording (1.4).

## 20 December 2026 — Phase 1.4 maps and GPS

The owner's map shows estimated distance and day filters. GPS samples contain a stable identifier, day, capture timestamp, reported accuracy and recording segment. Balanced and Precise modes filter unreliable fixes and reduce unnecessary writes. Recording pauses when hidden or stopped and resumes only through an explicit action. Earlier coordinate-only routes are retained without assigning invented days or pause times.

Travellers can locate themselves with one click without recording, attach pins to recorded samples, pick approximate coordinates on the map or enter manual place names. Undoing an accidental day transition preserves and moves that day's entries and route samples to the previous day when confirmed. The original trip plan remains unchanged.

Directions open Google Maps with the saved destination or named place. Raw GPS routes remain private. Readers receive an individual pin's saved coordinates only after the owner explicitly enables directions sharing for that pin. The setting can be revoked and is cleared when the attached location changes.

Frontend tests, lint, production build, PostgreSQL integration tests and isolated Chrome offline tests passed. The [map and route research](map-route-research.md) records why background GPS remains outside the browser workflow and why standard OpenStreetMap tiles cannot be bulk-downloaded. Simulated sampling retained 7 and 11 of 61 movement callbacks in Balanced and Precise modes respectively. Physical Android and iPhone battery testing and final sampling calibration remain pending.

## 21 December 2026 — Homepage mission and first-visit clarity

Home now introduces Tredit as a place to plan trips, preserve private memories and help fellow travellers. It explains the journey before, during and after travel, with direct links to planning, diary capture, trip history and community discovery. Examples of responsible-travel tips explain the purpose of sharing and the Tredit Score. The sign-in screen also introduces these personal and community benefits before registration.

The homepage uses responsive typography and subtle entrance animations that respect reduced-motion preferences. The product requirements and design guide now explicitly require understandable first-visit messaging. The broader Phase 4 experience review and validation with new travellers remain pending.

Frontend lint, 12 unit tests, the production build and all four isolated Chrome journeys passed. The new browser test checks Home on desktop and mobile, including the mission anchor, feature links and layout with the offline image fallback.

## 21 December 2026 — Local development demo data

The manually run `npm run db:demo` command populates the local PostgreSQL database through stable labelled fixtures. The current single-account demo has six fictional community contributors, seven public diaries, one privately shared diary, one active diary, two upcoming plans, 46 diary entries and 20 planned stops. It includes sample GPS routes, visit statuses, source attribution, bookmarks, follows and helpful votes. The optional `--photos` flag attaches catalog images through authenticated Cloudinary storage; ten sample photos were attached. The live Home and Explore pages were refreshed and the populated cards and their images were verified in Chrome. No existing diaries were overwritten.

## 21 December 2026 — Phase 2.1 searchable responsible-travel tips

Travellers can categorize advice with eight optional categories when capturing or editing diary entries and private plans. Categories are validated by the API, persist in editor drafts and offline operations, and remain attached to imported advice. Existing free-text entries remain searchable as general advice. Category-only edits preserve helpful votes.

Explore now offers Practical tips alongside Travel diaries. Individual advice can be searched by words, category, place, destination, diary and contributor. Destination pages reuse the same search with their own public diaries. Results include the contributor, a link to the exact diary entry and directions where available. Search uses the published portion of the existing authorized snapshot. The demo now contains 48 diary entries and examples of all eight tip categories, including refill and step-free access advice.

Frontend lint, 14 unit tests, the production build, all five isolated Chrome journeys and three backend tests against an isolated PostgreSQL schema passed. Browser verification covered category selection and reload offline, search and filter, legacy tips, exclusion of private advice, direct links to diary entries and desktop light and mobile dark layouts. The next milestone is recognition and contribution history (2.2).

## 21 December 2026 — Phase 2.2 recognition and contribution history

The Profile Contributions view shows current score, original published tips, a breakdown by category and separate community confirmations. Home and Ledger link directly to the view. Helpful-vote activity uses a persistent receipt per reader and tip, with grouped unread notifications and a mark-read action. Existing votes retain their score without invented notification dates, and repeated votes on the same advice cannot create another notification receipt. Confirmations have distinct reader-and-tip records and can be withdrawn. Text edits reset responses and category changes preserve them.

The backend serializes recognition writes, enforces existing self-vote, copied-tip and publication eligibility, caps additions at 30 per account per ten minutes and records signals for exact duplicate advice, repeated actions and concentrated vote bursts. Withdrawals remain available. These are review signals for the moderation workflow in Phase 2.3. Short-lived activity logs support detection without storing private advice text. The app checks unread counts through a small endpoint while visible, instead of polling entire diary snapshots.

The first-tip and confirmed-advice milestones recognize current contributions without competitive ranking. The product requirements now specify what evidence would be needed to measure real environmental outcomes. Demo fixtures were extended with confirmations and simulated notification receipts from fictional contributors; the local account has nine score points, six confirmations and five unread helpful votes.

Frontend lint, sixteen unit tests, the production build, six isolated Chrome journeys and three backend tests using an isolated PostgreSQL schema passed. The backend checks duplicate and concurrent responses, confirmation privacy and separation from score, notification withdrawal and read behavior, response reset on edit, abuse signal creation and rate limiting. Desktop and mobile contribution views were verified with cached data, and live recognition values were checked against the local database. The next milestone is trustworthy advice and moderation (2.3).

## 21 December 2026 — Phase 2.3 trustworthy advice and moderation

Diary entries can record an explicit optional observation date, including offline capture and editing. Community tips display the observation date when available and the most recent independent confirmation. Older entries retain unknown observation dates. Readers can submit outdated-information reports, correction suggestions and reports of misleading, harmful or sensitive public entries. Profile's Reports & appeals section provides report status, suggestions for authors, decisions and an appeal form.

The moderation queue is protected by an operator-provisioned moderator record checked on the backend. Reviewers see pending reports, appeals, recognition signals and recent decisions. They can close reports, request corrections or hide entries, and decide appeals. Private entries can be inspected only through the owner's explicit entry appeal. Review actions check current entry versions, retain decisions and prevent reviewers from deciding their own cases. Hiding advances the diary revision and excludes the entry from other travellers' snapshots, search, media, itinerary imports and recognition. Owners retain access for correction and appeal.

Official local guidance and proposed contributor verification criteria are documented in the product requirements and roadmap, covering relevant authority, evidence, scope, dates, conflict of interest and revocation. The evidence-collection and verified-brand pilot is future work.

Local demo observations and review cases were seeded without changing the nine-point score. The sole existing development traveller was granted local moderator access; the database contains two reviewable pending reports, one pending appeal and one fictional recognition signal, plus the owner's correction suggestion and hidden demo entry available for appeal. The dev-only browser fixture uses intercepted APIs and a synthetic account to verify the real moderation UI without a production authentication bypass.

Frontend lint, sixteen unit tests, the production build, six production-build Chrome journeys, the online moderation UI fixture on desktop and mobile, and four backend tests in an isolated PostgreSQL schema passed. Coverage includes stale reviews, authorization, duplicate submissions and rate limits, private-entry redaction, hidden-photo and import protection, score changes, rejected and accepted appeals, and observation-date persistence. The next milestone is the community map of practical travel spots (2.4).


## 21 December 2026 ? Community map (Phase 2.4)

Explore and the Home mission link to the community map. Travellers can browse worldwide by viewport, filter eight practical categories, search contributed names and places, use six editorial destination shortcuts, and center the map on a one-time location fix. A standalone spot or an explicitly shared owned diary pin includes public coordinates, advice, optional category-specific details, observation date and photo. Similar nearby spots appear during contribution. Spot details provide directions, helpful votes on original contributions, confirmations, reports and corrections. My spots provides editing and withdrawal.

PostgreSQL spatial and full-text indexes support the dedicated map feed, which returns bounded clusters and individual spots. Map backing records are excluded from diary snapshots and diary management. Linked spots retain attribution, reveal an original diary link only while public, and disappear from public discovery when their source is hidden or deleted. Existing moderation and recognition handle standalone spots, while linked copies earn no duplicate helpful-vote points. Queued submissions retain a stable UUID in the account-scoped offline journal and survive lost responses and reconnects.

The local development database now contains 14 fictional map spots spanning all eight categories, including a linked public diary spot and a personal contribution. The existing 12 visible demo diaries, 49 entries, 20 planned stops and 10 diary photos were preserved. Map discovery, search, nearby suggestions and My spots queries ran against the migrated local database.

Verification passed in an isolated PostgreSQL schema, including publication consent, duplicate replay and photo upload, private source attribution, separate diary visibility, spatial bounds and co-located results, recognition, editing, withdrawal and moderator hiding. Frontend lint, 17 unit tests, the production build, seven production-build browser journeys and the online map and moderation fixtures passed. Browser fixtures intercept external traffic, so the map background fallback was exercised in place of live tiles. The next milestone is Phase 3.1, expanded discovery.


## 21 December 2026 ? Expanded discovery (Phase 3.1)

The original six editorial destinations were migrated into a PostgreSQL catalog with a reviewed JSON update command. Four additional starter destinations demonstrate cities, villages and landmarks, giving ten destinations and five location types. Catalog searches support names, region, country, aliases and prefix matching. Destination detail pages provide source-linked responsible travel guidance with review dates, map links and a prefilled planning link. Home reads the featured catalog online and keeps its previous editorial suggestions for offline access.

Explore now offers a destination catalog, individual public places and entries, practical tips and travel diaries. Diary filters combine the recorded number of travel days, month-group season and styles inferred from visible pin categories. The community map includes deliberately shared public diary places with an explicit direction-sharing opt-in and hides a duplicate diary marker when a linked public map spot already represents it. The separate spatial index covers eligible public-direction coordinates. Private diaries, hidden content and unshared coordinates remain outside map discovery.

Profile > Saved places manages individual pin and spot bookmarks independently of diary saves. Saved content is checked against current visibility, and revoked saves show an unavailable state without source information. The saved entry can be copied into an owned upcoming itinerary on a selected day using a stable stop ID, retaining contributor attribution. Private coordinates, source photos and recognition are excluded from the copy.

The local database has ten catalog destinations, 14 demo community spots and three independently saved entry examples for the existing demo traveller. Existing 12 visible demo diaries, 49 diary entries, 20 planned stops and ten diary photos were preserved. The new discovery endpoints have bounded search and saved-entry pages, a maximum of 500 saves per account and process-local request limits.

Verification includes the isolated PostgreSQL integration suite for catalog updates, prefix search, saved-entry isolation, idempotent source-attributed plan reuse, private and hidden entry revocation, and opt-in/revocation of diary map coordinates. Frontend lint, 18 unit tests and the production build passed. Seven production-build browser journeys passed, as did three signed-in browser fixtures for expanded discovery, community map and moderation. The fixtures use intercepted APIs and block external assets. Phase 3.2, profiles and personal archives, follows this milestone.


## 21 December 2026 ? Profiles, personal archives and early interactions (Phases 3.2 and 3.3)

Profile now separates personal tools from existing diary and community activity. About supports an editable biography, travel interests and preferences with opt-in public profiles and visibility controls for contribution statistics and connection lists. Travel map combines approximate catalog locations from visited diary entries with manually recorded private places. The current demo profile remains private and has five diary-derived catalog places and one explicitly labelled manual visit. Privacy & data provides blocked travellers, report status, JSON record exports, protected photo downloads, offline draft exports, beta feedback and account deletion.

Blocking removes bilateral interaction grants and filters blocked content from diary, media, map, discovery, recognition and sharing access. Traveller reports are reviewed by authorized moderators. Private diary links are bound to a recipient, stored as token hashes, expire after seven days and are invalidated by revocation or visibility changes. Shared diary detail performs a live access check before rendering another traveller's content. Upcoming plan collaboration supports viewer and editor roles. Editors can add, edit or delete planned stops with revision and operation-receipt checks. Role access is removed when the owner starts the trip.

Account deletion requires Clerk recent reverification, a live session and a typed confirmation. Database cleanup removes account-owned records, queues stored-photo cleanup and anonymizes identifiable attribution in other travellers' copied plans. A persistent retry worker deletes the Clerk identity and retains a short-lived hash to protect against stale sessions. The current browser erases the account's cached diary and unfinished editor records. The identity-provider webhook for externally initiated account deletion is implemented and requires the deployment signing secret. Tests use a synthetic account and mocked identity deletion, so they do not delete the user's actual Clerk account.

The local demo now contains 14 visible diaries, including two additional shared plans (viewer and editor), 49 diary entries, 30 planned stops, ten diary photos, 14 community spots and ten catalog destinations. Both roles are illustrated on the demo owner's upcoming plan as well. Fictional user reports and feedback examples allow local moderator review. The owner's profile defaults to private.

Verification includes frontend unit coverage for account-scoped local deletion and access-gated shared diaries, and the isolated PostgreSQL integration for private profiles, visit ownership, link recipient/expiry/revocation, collaborative edit ownership and stale revisions, blocking, report review, survey responses, complete database deletion, anonymous copied attribution and mocked identity/photo cleanup. Browser tests verify profile editing, privacy preview, manual visit creation, record exports, typed deletion confirmation using a test-only callback, private link creation/revocation, shared editor/viewer behaviour and access revocation. The production build lazy-loads Profile and the private map. The earlier offline and discovery workflows remain covered by regression tests.

Real beta evaluation of proposed comments, questions, replies and notification frequency is deliberately pending. The feedback collection and moderator aggregate review are ready; fictional demo responses do not establish participant preferences.


## 22 December 2026 - Phase 4.1 experience review

Reviewed 25 screen routes at narrow mobile and desktop widths. The welcome page now offers direct travel planning, private diary recording and community discovery choices. My trips and Diary make navigation clearer, including entry deep links and keyboard focus on route changes.

Shared action styles, native labelled confirmation dialogs, larger targets and a clearer active-diary toolbar make the main journeys more consistent. Account-scoped IndexedDB drafts now cover new plans, initial diary details, itinerary dates and stops, and diary renames in addition to earlier pin and map spot drafts. Responsive remote imagery, lazy map code, coalesced map resizing and offline fallbacks reduce unnecessary work.

Lint, production build, 19 frontend unit tests, nine production browser scenarios and three signed-in browser checks passed. The final 50 screen-width checks recorded zero document overflow and zero page exceptions. See [UX review](ux-review.md) for the verification and field testing protocol. Actual first-time traveller sessions, physical low-end device profiling and assistive-technology walkthroughs remain open.


## 22 December 2026 - Phase 4.2 backend load

The current app uses a compact account session, server-filtered diary/advice pages and on-demand details and private route pages. IndexedDB retains downloaded private details and pending operation baselines; foreign details remain online-only. Bookmark/follow writes patch affected cards; other writes refresh only the affected diary. Atomic route batches retain the existing per-operation receipt and revision semantics.

The synthetic baseline with 330 archived diaries, 6,600 entries and 2,000 GPS points showed a 6.52 MB account snapshot. The compact session was about 19 KB, and the local p95 fell from 773.5 ms to 51.5 ms. Concurrent searches and reconnects completed while uploads recovered through bounded retry. Added database query indexes, a bounded connection pool, timeout and upload limits, signed cover thumbnails, client photo compression and a public catalog cache.

See [backend load review](backend-load-review.md) for the reproducible benchmark, performance budgets, and direct-upload evaluation. Real beta traffic and live provider validation remain open.


## 22 December 2026 - Phase 4.3 maintainability and automated coverage

Account onboarding completion is persisted through the authenticated endpoint, migrated from earlier browser markers, and retained in the local journal across offline use or temporary failures. A fresh browser receives the server preference and pending responses remain account-scoped.

The database uses three immutable, checksummed SQL versions for the legacy baseline, initial catalog and account onboarding. A transaction-scoped lock serializes startup; failures roll back pending schema changes and migration history. The development database is up to date. The explicit migration command supports deployment without reapplying completed versions.

Seven required backend tests, 22 frontend tests and 17 browser tests passed locally, including true database-backed solo and two-account publication, import, voting, private sharing and revocation. The 50-screen audit had no overflow, page exceptions or unlabeled interactive elements under its heuristic. GitHub Actions now defines the same verification workflow with an isolated PostgreSQL service and fails when backend integration tests are skipped. The hosted run is pending the next push.

See [maintainability review](maintainability-review.md) for verification commands and migration recovery.
