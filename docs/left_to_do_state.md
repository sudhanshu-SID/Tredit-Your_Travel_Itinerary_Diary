# Tredit remaining work

Last reviewed 21 December 2026

**A traveller should get value from Tredit even if they are its only user.** They should be able to plan a trip, record it through a patchy connection and return home with a private diary worth keeping. Publishing is optional. Community contributions make the next traveller's journey easier.

The [MVP requirements](prd.md) describe the current product. The [project handover](PROJECT_MEMORY.md) records implementation and verification. This file tracks future work. Check an item when its behaviour has been verified and record the evidence in the handover or linked issue.

## Delivery order

| Phase | Priority | Outcome |
| --- | --- | --- |
| 1. Everyday travel | Critical | One traveller can plan, capture, correct and revisit a trip independently. |
| 2. Responsible travel | High | Practical advice is easy to find, credit and correct. |
| 3. Discovery and community | High | Travellers can find relevant places, people and advice. |
| 4. Experience and engineering quality | High before public launch | The app stays usable, private and responsive as data grows. |
| 5. Deployment and validation | Required for public release | A private beta provides evidence for a launch decision. |

Start with diary editing and deletion, then offline capture, trip planning and maps. Follow with structured tips, destination discovery and trust controls. Apply security, performance and test work from phases 4 and 5 alongside each feature. Run a private beta before committing to the wider social features or the future creator tools.

## Phase 1 — Everyday travel

### 1.1 Give travellers control of their diaries

Implemented. Owners can manage a trip from its detail page and edit entries directly on the active timeline.

- [x] Edit a trip's name and destination.
- [x] Edit and delete individual pins, including corrections after a trip ends.
- [x] Replace or remove a photo and queue cleanup of the old stored asset.
- [x] Delete a diary or discard an unwanted imported plan.
- [x] Cancel an active trip with a clear choice about keeping its entries.
- [x] Reorder entries within a day while preserving attribution on copied pins. Moving entries between days remains in section 1.3.
- [x] Preview the reader-visible diary content before publishing.
- [x] Check ownership on every change. Test how edits and deletions affect shares, bookmarks, votes, scores and existing attributed copies.

Changing the text of a responsible-travel tip resets its helpful votes. Deleting a source diary preserves existing copies and their original contributor attribution. A cancelled active trip can be archived or permanently discarded.

Verification on 20 December 2026 covered lint, production build, a frontend rendering test of owner and reader controls, and API integration tests against a disposable PostgreSQL database initialized with the previous schema. Photo replacement, removal and retry were tested with a mocked Cloudinary provider. Live browser interaction and real provider deletion still need a follow-up check.

### 1.2 Keep recording through connection loss

Implemented with account-scoped IndexedDB journals and a service worker that caches the public app shell.

- [x] Keep private local drafts and allow offline pin creation, including manual places without GPS.
- [x] Store route points offline only while the traveller has explicitly enabled recording. Preserve pause and stop controls.
- [x] Queue photos and show when storage is low or an upload needs attention.
- [x] Restore pending work and editor input after a refresh, crash or app closure.
- [x] Sync automatically on reconnect with a manual retry option. Show pending, syncing, saved and failed states.
- [x] Give each change a stable ID so a retry cannot create duplicate entries, photos or route points.
- [x] Handle conflicting edits and deletions across devices without silently overwriting work.
- [x] Isolate drafts by account. Explain unsynced changes at sign-out and prevent another account from viewing or uploading them.

First sign-in and preparation of the app shell require a connection. Only the last locally signed-in account can open its saved own diaries offline. Sign-out locks offline access and retains unsynced work for the same account. Clearing browser data or using a different device removes access to this device's unsynced work. New map tiles, previously uploaded photo delivery, community reads and sharing require connectivity.

The operation journal preserves local changes until the server acknowledges a stable operation ID. Diary revisions detect changes on other devices. A conflict keeps the local draft available for download and lets the traveller explicitly retry, apply changes to the latest diary or use the server version.

Verification includes PostgreSQL receipt replay, lost-response recovery, account isolation, editor draft storage and an isolated Chrome test of offline capture, photos, GPS, reload and sign-out. Live Clerk and Cloudinary synchronization should be exercised during travel testing.

### 1.3 Plan without needing another traveller's itinerary

- [x] Create an upcoming trip from scratch and set dates and duration.
- [x] Build a day-by-day itinerary and add places before departure.
- [x] Customize imported plans and move places between days.
- [x] Mark planned stops as visited or skipped. Keep plans distinct from actual diary entries.
- [x] Start a saved plan and retain its original itinerary for comparison with the journey.

Plans are accessible from Home, Trip and the Ledger's upcoming tab. A traveller can leave the departure date flexible, set it later, and shorten or extend the plan before departure. Stops can be edited, removed, moved between days or reordered within a day.

The original itinerary and planned dates remain private and retain their content after departure. Visit status can be corrected during or after the trip. Recording a visit creates a separate diary entry linked to its planned stop and marks that stop visited. The planned day and the actual diary day may differ.

New imports copy attributed stops into the private itinerary. Upgraded upcoming plans preserve existing stop IDs, notes, attribution and photos. Historical active and archived diaries retain their previous entries because their original plans may no longer be reconstructable.

Verification covers independent offline planning, dates, moving and ordering stops, activation, visit status and the archived comparison. PostgreSQL tests also cover imported attribution, source deletion, migration of earlier plans and keeping planned content private when publishing the actual diary.

### 1.4 Improve maps and route recording

- [x] Show estimated distance travelled and day-by-day routes on the owner's map.
- [x] Connect pins to recorded route locations and support manual places or map-picked positions when GPS is unavailable.
- [x] Handle denied permissions, inaccurate fixes, interrupted recording and route gaps.
- [ ] Measure battery use on real phones and tune recording frequency. Balanced and Precise sampling modes are implemented and verified with simulated fixes. The remaining work is physical-device measurement and calibration.
- [x] Evaluate background recording separately, including consent, device support and visible recording controls.
- [x] Investigate offline map availability, storage costs and map provider permissions.
- [x] Add a one-click current-location button without automatically starting recording.
- [x] Offer an undo action for an accidental next-day transition. Preserve entries and route points when moving them to the previous day.
- [x] Open directions to recorded places in Google Maps. Owners can use their saved coordinates. Readers use the named place or the exact saved point when the owner explicitly enables sharing for that pin.

The recording modes and map split routes into separate segments at pauses, day changes and significant signal interruptions. Distances are estimates from accepted GPS samples. Earlier saved points without day or pause metadata remain available under an explicitly unassigned earlier-route filter. The current-location lookup does not save a route point or start recording.

The [map and route research](map-route-research.md) covers offline map permissions, approximate storage and hosting costs, background GPS feasibility and a real-phone battery test protocol. The existing OpenStreetMap interactive tiles are retained. Offline route and pin viewing works with the available map background. No unauthorized tile downloads are performed. Browser recording remains foreground-only and pauses when the screen is hidden.

In a simulated one-minute walk, Balanced GPS accepted 7 of 61 fixes and Precise GPS accepted 11. This verifies reduced persistence workload. Actual Android and iPhone battery consumption has not been measured and remains a field-testing item.

Verification includes distance and gap calculations, day undo, direction-sharing privacy, permission denial, one-shot location without recording, offline route-point attachment and map-picked pin placement. The backend integration tests cover sample replay, day correction and owner-only raw route access.


**Phase check.** With an empty community feed, create a trip, go offline, add and correct a photo pin, close and reopen the app, reconnect twice and finish the trip. The Ledger should show one correct entry. The journey should also work with GPS denied.

## Phase 2 — Responsible travel

### 2.1 Make practical advice searchable

- [x] Add structured categories to tips while retaining existing free-text advice.
- [x] Let travellers search and filter tips directly across diaries and within a destination.

| Category | Example |
| --- | --- |
| Water conservation | Drinking-water refill point |
| Waste management | Recycling or plastic collection point |
| Public transport | Local bus connection |
| Local economy | Locally owned homestay or restaurant |
| Wildlife protection | Where to keep a safe distance |
| Cultural respect | Customs or photography restrictions |
| Sustainable stays | Accommodation with specific responsible practices |
| Accessibility | Accessible routes and facilities |
- this feature is i think very important as sometimes in the travel we don't know where we can find water or good food, or where we should throw the garbage and all those things that will make us a good traveller.3

Explore has a Practical tips view with text search and a category filter. Destination pages use the same search for their own diaries. Each result shows the advice, place, contributor, a link to the exact diary entry and directions when available. Tips from old diaries without a category remain searchable under General advice. Travellers can select or change a category while editing diary entries or private plan stops, including offline capture. Category-only edits retain helpful votes. The existing visibility-filtered snapshot supplies the search, and server-side pagination remains part of Phase 4.2.

### 2.2 Make recognition understandable

Keep one point per distinct eligible helpful vote on an original published tip. The score reflects community appreciation. It cannot establish environmental impact.

- [x] Show contribution history and a score breakdown by tip and category.
- [x] Notify authors about helpful votes and evaluate recognition badges.
- [x] Detect duplicate contributions, spam and coordinated voting. Preserve existing self-vote and copied-tip restrictions.
- [x] Allow community confirmation that advice remains useful, separately from scoring.
- [x] Define what evidence would support measuring environmental outcomes before displaying any impact claims.

Profile now includes a contribution history, points by category and separate confirmation counts. The Home score and Ledger link to this history. Helpful votes received after the notification feature launches appear in a grouped in-app inbox with unread counts and a mark-read action. Earlier votes keep their score without invented notification dates. Withdrawn votes disappear from active vote activity, and repeated voting does not create a second receipt for the same advice. Editing advice resets votes, confirmations and notifications for that tip. Category-only edits preserve them.

Recognition starts with two private milestones, sharing an original tip and receiving an independent community confirmation. These acknowledge participation without competitive rankings or thresholds that incentivize excess posting. Evaluate their effect on helpfulness and contribution quality during the beta before introducing further badges.

Initial abuse detection records review signals for identical normalized advice at the same place and destination by the same author, repeated vote or confirmation changes, and concentrated vote bursts from multiple accounts. Additions are limited to 30 per traveller within ten minutes, with withdrawals still available. Signals are heuristic and do not automatically remove earned points. Action records expire after one day and signals after 30 days without renewed activity. The review workflow remains part of Phase 2.3. Detection thresholds need calibration with real beta traffic, especially to distinguish coordinated abuse from genuine shared interest.

Environmental outcome claims require a defined measurable outcome, an independently supported baseline or comparison, reliable evidence of actions taken and a transparent method for attribution, uncertainty and avoiding duplicate counts. Any future measurement should be validated against representative real-world data with appropriate privacy controls. Helpful votes and confirmations indicate community appreciation and reported usefulness, so the score does not quantify environmental benefit.

### 2.3 Keep advice trustworthy

- [x] Display when a tip was last observed or a place was visited.
- [x] Let readers confirm current advice, flag outdated information and suggest corrections.
- [x] Accept reports of misleading, harmful or sensitive content.
- [x] Provide a moderation queue, review decisions, removal tools and a way to appeal.
- [x] Explore verified local guidance and define who can verify a contributor.

Diary entries have an optional observation date that survives offline edits. Earlier entries display that an observation date is unavailable. Practical tips and diary details also display the most recent community confirmation when available. Readers can report a published entry as outdated, suggest a correction, or report misleading, harmful or sensitive content. Profile's Reports & appeals section tracks submitted reports, correction requests and moderation decisions. Only reviewers receive the details of sensitive, harmful or misleading reports.

Authorized moderators can review public reports, appeals and recognition signals, record a factual decision, request a correction or hide an entry from other travellers. Moderation-hidden entries are excluded from public and shared diary reads, photos, itinerary imports, tip discovery and score totals. Owners retain access for correction and appeal. Accepting an appeal restores the entry's eligibility under its existing diary visibility. Reviewers cannot decide cases involving themselves, and version checks require a fresh review when the entry changes. Private entries are inaccessible to reviewers unless the owner explicitly submits that entry in an appeal. Reports and appeals have bounded queues and per-account submission limits.

For verification, prefer official destination and service information where available. The [Goa tourism transport guide](https://goatourism.gov.in/within-goa/) and [Jaipur municipal portal](https://www.jaipurmc.org/) demonstrate useful source types. A future source-checked label should show its source, scope and review date. A verified local contributor designation requires separate evidence of a relevant local role, consent, scope, expiry and revocation, reviewed by an expressly appointed trust reviewer without a conflict of interest. Publication, helpful votes, ordinary sign-in and community confirmations alone cannot establish that designation. The criteria are defined now; a live verification badge or collection of identity documents awaits a verified-local pilot with a suitable evidence retention workflow.

### 2.4 Build a community map of practical travel spots

Give travellers a worldwide map of useful places and a quick way to share a discovery, even when they have no active diary. The same spot can help someone visiting the area today or planning a future journey.

- [x] Add an Explore map with category filters, search by place, a map viewport for the surrounding area and an optional current-location action. Show a useful list alongside or beneath the map on mobile.
- [x] Support standalone public spot contributions with a name, category, map position, useful details, date observed and optional photo. Let travellers choose their location manually or use a one-time GPS fix with consent.
- [x] Let a traveller explicitly contribute an existing diary pin as a public spot, retaining its attribution. Keep private diaries, recorded routes and unrelated locations private.
- [x] Provide useful category-specific details, such as reported drinking-water availability, the kind of waste accepted, bus stop or route information, locally owned businesses and accessibility features. Leave unknown details visibly unknown.
- [x] Let readers open the spot details and directions directly from the map. Display the contributor, observation date, community confirmations and reports of changes or closure.
- [x] Suggest nearby existing spots before creating a new one. Let travellers confirm or propose changes to an existing spot, with moderation and correction history.
- [x] Extend the offline journal to retain unfinished spot contributions and synchronize them after reconnecting without creating duplicate submissions.
- [x] Reuse the recognition and trust rules from Phases 2.2 and 2.3. Recognize useful original contributions without awarding duplicate credit when a diary pin is also shown on the map.
- [x] Load only spots within the visible map bounds at supported zoom levels, with bounded responses, spatial indexes, clustering and request rate limits. Keep public map data independent of private diary snapshots.

**Phase check (verified 21 December 2026).** A traveller can mark a refill point or waste collection facility on the map without starting a diary. A second traveller can discover that public spot nearby, open its directions, see when it was observed and report a closure. A reviewer can act on the report.

**Implementation notes.** Explore offers a worldwide community map with contributed-place search and six editorial destination shortcuts. Public discovery and tiles require connectivity. Offline drafts and publication queues are account-scoped. The local demo contains 14 labelled fictional spots across all eight categories, including a linked diary contribution and a personal spot. Phase 3.1 expands the catalog and deliberately shared diary-place discovery. Distributed rate limiting and production-scale load tests remain infrastructure work.

## Phase 3 — Discovery and community

### 3.1 Expand discovery

- [x] Move the six editorial destinations into a database-backed catalog with an update workflow.
- [x] Support cities, villages, regions and landmarks in search.
- [x] Expand the practical-spots map from Phase 2.4 with destination catalog search and discovery of intentionally shared diary places. Keep owners' recorded routes and unshared pin coordinates private.
- [x] Build destination-specific responsible travel guides.
- [x] Filter by travel duration, season and travel style.
- [x] Search individual pins and tips and save them independently of a whole diary.

**Phase 3.1 check (verified 21 December 2026).** Travellers can search the destination catalog or individual public entries, open a source-linked guide, filter travel diaries, save an individual entry and add it to an upcoming plan with attribution. Map discovery includes only intentionally shared public diary points. Saved entries and plan reuse recheck visibility. The starter catalog has ten reviewed places and can be expanded by an operator. New destination searches, public saved places and entry imports require connectivity. Offline private planning and diary capture continue to work.

### 3.2 Improve profiles and personal archives

- [x] Support an editable biography, travel interests and preferences.
- [x] Build a private personal travel map with visited cities, states and countries.
- [x] Show contribution statistics and follower and following lists with visibility controls.
- [x] Add profile privacy settings before introducing public profile links.
- [x] Let travellers export their records and delete their accounts and personal data.

**Phase 3.2 check (verified 21 December 2026).** Profiles are private by default. Travellers can edit their interests and preferences, control profile visibility, inspect and extend their private visited-place map, export server JSON and download attached photos or local drafts. Account deletion is protected by identity reverification and typed confirmation. The database and local cleanup paths, photo queue, attribution anonymization and Clerk identity worker were tested with disposable accounts and a mocked provider. Configure the signed Clerk deletion webhook before public release.

### 3.3 Introduce interactions gradually

- [x] Add user blocking and reporting before opening new interaction channels.
- [x] Add shareable diary links that respect visibility changes and revoked access.
- [x] Test collaborative trip planning with explicit viewer and editor permissions.
- [ ] Evaluate diary comments, contributor questions, replies and notification preferences with beta users. The opt-in feedback form and moderator aggregate review panel are implemented. Collect and assess real beta responses before deciding which interaction features to release; exclude local demo responses from evaluation.

**Phase check (core journey verified 21 December 2026).** A traveller can find and save one relevant tip, use it in a plan and control who sees their own activity.

**Phase 3.3 implementation check.** Bilateral blocking restricts access and interactions, traveller reports reach the moderator queue, private links are recipient-bound and expire or revoke correctly, and shared drafts enforce viewer/editor roles and stop-edit revision checks. The demo account includes viewer and editor examples. Real beta evaluation remains open until participants have used the feedback form.

## Phase 4 — Experience and engineering quality

### 4.1 Review every screen

- [x] Explain Tredit's personal benefits and community mission on Home and sign-in, with examples and direct links to planning, recording and shared diaries.
- [ ] Validate first-visit comprehension and navigation with travellers who have never used Tredit.
- [x] Audit the main journeys against the [design guide](design.md) on mobile and desktop.
- [x] Standardize buttons, cards, forms, dialogs and destructive action confirmations.
- [x] Improve empty states, loading skeletons, success feedback, errors and recovery paths.
- [x] Check navigation, deep links and browser back behaviour, especially with unsaved travel forms.
- [x] Test keyboard access, focus, accessible labels, and reduced motion in browser checks. Review contrast in light and dark themes.
- [ ] Walk through the important journeys with real assistive technology and record remaining contrast findings.
- [x] Profile a simulated slower CPU and connection. Optimize images, animations and map loading.
- [ ] Repeat the profile on a physical low-end phone with a weak connection and live map tiles.

**Phase 4.1 implementation.** See the [UX review](ux-review.md) for findings, fixes, repeatable browser tests and the first-visit field validation protocol. Real traveller and physical-device validation remain open.

### 4.2 Reduce backend load

The earlier snapshot aggregated every visible diary and its entries. Phase 4.2 replaces that read path in the current app with bounded collections and requested diary details. See the [backend load review](backend-load-review.md) for the isolated before-and-after measurements, implementation and operational limits.

- [x] Measure response bytes, query count, database time, peak memory and 95th-percentile latency for opening the app, searching, bookmarking and saving a pin.
- [x] Replace the full snapshot with a small account and active-trip response, paginated diary summaries and on-demand details. Load route history in bounded pages.
- [x] Move search and category filtering to the API. Apply visibility rules before pagination and enforce maximum page sizes.
- [x] Return changed records or refresh only affected views after writes. A bookmark should not reload every pin and route.
- [x] Inspect query plans with representative diary, vote and route volumes. Add indexes for measured bottlenecks and avoid repeated per-pin vote lookups.
- [x] Batch GPS writes, bound batch sizes and limit concurrent sync jobs. Back off on transient failures and respect server retry instructions.
- [x] Generate thumbnails, lazy-load media and evaluate authenticated direct uploads to avoid large base64 JSON requests. Preserve access checks and clean up abandoned uploads.
- [x] Cache public catalog data separately. Keep private responses out of shared caches and test unpublishing and revocation.
- [x] Bound database connections, request duration and slow queries. Test simultaneous uploads, reconnects and discovery traffic against a disposable environment.
- [x] Compare results with the synthetic baseline and establish provisional regression budgets.
- [ ] Recalibrate performance budgets with measured real beta traffic, live media uploads and deployment capacity.

**Phase 4.2 implementation check.** The synthetic account-open response fell from approximately 6.52 MB to 19 KB, with a local p95 of 51.5 ms. The implementation is recorded in the backend load review; real beta performance measurements remain open.

### 4.3 Improve maintainability and automated coverage

- [x] Persist onboarding completion on the account so it follows the traveller across browsers.
- [x] Replace startup-only schema initialization with versioned database migrations and test upgrades and recovery.
- [x] Add frontend tests for forms, loading, failures, accessibility and session changes.
- [x] Expand API integration tests for ownership, revocation, media, score changes, concurrent updates and offline retries.
- [x] Automate the complete solo journey and a two-account publish, import, vote, share and revoke journey.
- [x] Configure continuous integration with lint, builds, browser and backend tests, a disposable PostgreSQL database and required integration coverage. Verify the equivalent commands locally.
- [ ] Confirm the hosted GitHub Actions run after the changes are pushed.

**Phase 4.3 implementation check.** The working development database records all three migrations. The local suites passed 22 frontend unit tests, seven required backend tests and 17 browser tests, including the real-database solo and two-account journey. See the [maintainability review](maintainability-review.md) for details. The hosted workflow and physical low-end phone and beta traffic validation remain open.

## Phase 5 — Deployment and validation

### 5.1 Protect accounts, diaries and infrastructure

Existing protections include Clerk authentication, origin checks, private API cache headers, owner-only route access and authenticated photos. Extend and verify them as new features ship.

- [ ] Test signed-out users, owners, recipients, revoked recipients and unrelated accounts against each protected action, including photo downloads and exports.
- [ ] Validate request fields, lengths, coordinates and identifiers server-side. Use route-specific body limits and parameterized database queries.
- [ ] Rate-limit expensive reads, writes, uploads, imports, reports and votes by account and source. Test legitimate sync bursts and return actionable retry feedback.
- [ ] Validate actual image type, decoded size and dimensions. Enforce storage quotas and verify delivered files contain no hidden GPS metadata.
- [ ] Review session expiry, allowed origins, cross-site request protections, security headers and safe rendering of user content.
- [ ] Separate environments and credentials, restrict service and database permissions, rotate secrets and scan dependencies.
- [ ] Exclude tokens, private notes, photo links and precise locations from logs and analytics. Restrict administrative access and audit moderation actions.
- [ ] Define retention and deletion for routes, local drafts, photos, backups and account records. Verify deletion across providers.
- [ ] Prepare privacy information, terms, consent controls and a process for handling abuse and security incidents.
- [ ] Complete a production security review and resolve critical findings before public access.

### 5.2 Prepare hosting and operations

- [ ] Host the frontend and API over HTTPS on a custom domain with correct API and client-side routing.
- [ ] Provision managed PostgreSQL and configure separate development, staging and production environments.
- [ ] Configure production Clerk and Cloudinary settings and verify sign-in, redirects and protected media delivery.
- [ ] Automate deployment, migrations, smoke tests and rollback.
- [ ] Schedule encrypted backups and rehearse restoration in isolation.
- [ ] Monitor availability, error rates, database saturation, sync failures, upload costs and latency. Document alert response and recovery steps.

### 5.3 Validate with real travellers

- [ ] Run an invitation-only beta with beginners and experienced travellers. Include someone starting with no community content.
- [ ] Observe planning before departure, capture during a real trip and Ledger use afterward. Ask what was lost, confusing or worth repeating.
- [ ] Check whether beginners find useful guidance, contributors share practical tips and helpful votes reflect usefulness.
- [ ] Use feedback to define adoption targets and privacy-conscious analytics for first saved pins, completed trips, return visits, sync failures and useful contributions.
- [ ] Review reliability, security, moderation capacity and user feedback before deciding on public launch.

## Future direction — Plan travel content before departure

After the basic trip planner works, test a private creative plan attached to an itinerary. A traveller could prepare a reel about a local bus journey, list the shots they want at each stop and check them off while travelling. This should work even if they never publish a diary.

- [ ] Attach an idea to a trip, day or place with a working title, format, story angle and intended audience.
- [ ] Draft a hook, shot list, talking points, voiceover notes and a closing scene for a reel or longer video.
- [ ] Schedule shots by stop or time of day. Record permission needs, local filming restrictions and alternatives.
- [ ] Open a compact offline checklist during the trip and mark shots captured, skipped or needing another take.
- [ ] Link diary pins and photos to planned shots and review missing footage before leaving a place.
- [ ] Collect captured material and notes into a post-trip editing checklist or exportable outline.
- [ ] Keep creative notes private when publishing, sharing or importing a diary. Require a separate explicit choice to share a creative plan.

**First experiment.** Ask one traveller to plan a short video across three stops and use the checklist offline. Find out whether it helped them capture what they intended before investing in video hosting, editing or social publishing.
