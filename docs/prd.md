# Tredit MVP product requirements

## Product vision

Tredit helps people travel responsibly by connecting personal travel diaries with practical knowledge shared by other travellers. A traveller can learn before a journey, document experiences during it and contribute useful guidance afterward.

The product should make both new and experienced travellers feel capable of contributing. Responsible travel includes respect for local people, customs, wildlife and places, along with thoughtful choices about transport, waste and local businesses.

Tredit should be useful even to its first traveller. Evaluate the private journey with an empty community feed and no expectation of publishing. A traveller should eventually be able to plan independently, capture memories offline and revisit a complete private diary.

## Problem and intended outcomes

Useful travel knowledge is often fragmented across personal memories, photos and messages. Beginners need practical context to make decisions in an unfamiliar place. Experienced travellers need a way to preserve their experiences and share advice that others can use.

The MVP should help a traveller find relevant experience, keep a private diary and choose what to contribute. It should reward original responsible-travel advice when other travellers find it helpful.

## Primary users

| User | Need | MVP outcome |
| --- | --- | --- |
| New traveller | Understand how others visited a place and learn responsible habits | Discover a diary, save advice or import an itinerary, then document their own experience |
| Experienced traveller | Preserve journeys and contribute practical knowledge | Record a diary, publish original tips and retain attribution when others reuse the itinerary |
| Returning contributor | Learn whether shared advice is useful | Receive helpful votes and see the resulting Tredit Score |

Experience level does not restrict contribution. A newcomer can publish a useful observation from their first trip.

## Core user journey

1. The traveller signs in and sees onboarding on their first visit.
2. They explore published diaries, open a destination or search for a destination, diary title or contributor.
3. They bookmark useful diaries, follow contributors and create a private upcoming plan from scratch or import a published itinerary as a starting point.
4. They start a new named diary or activate a saved plan.
5. During the journey, they add pins, notes, photos and optional responsible-travel tips. Route recording requires a separate action.
6. They finish the trip and revisit it in the Ledger.
7. They choose whether to keep it private, share it with selected travellers or publish it.
8. Other travellers discover the diary, reuse the itinerary with attribution and vote on useful original tips.

## MVP functional requirements

### Accounts and navigation

- Clerk handles sign-in and account access.
- The sign-in screen introduces Tredit's purpose before registration. New visitors should be able to understand its personal benefits and community mission without prior travel or product knowledge.
- First-time users receive onboarding. Completion follows the traveller account across browsers, including when a welcome choice is initially saved offline.
- Home, Explore, Trip, Ledger and Profile provide the main navigation on mobile and desktop.
- Traveller data persists in PostgreSQL across sessions.
- Editable profiles include a biography, interests and travel preferences. Profile discovery is private by default, with opt-in public profile links for signed-in travellers and independent controls for preferences, contribution statistics and connection lists.
- Profile includes a private travel map built from recorded diary destinations and personal visits to cities, towns, states and countries. Travellers can add, correct or remove their own visit records.
- Travellers can export their server records as JSON, download attached photos and export local drafts separately. Account deletion requires identity reverification and explicit confirmation, removes account-owned records and current-browser drafts, and queues identity and stored-photo cleanup.

### Discovery and learning

- Home shows destinations, community diaries and access to the traveller's active diary.
- Home explains the before, during and after travel journey, links directly to each action and illustrates how optional contributions help fellow travellers make responsible choices.
- Explore searches published diaries by destination, title and contributor, with filters for pin categories, recorded trip duration, travel month groups and styles inferred from the visible entries.
- Explore's Practical tips view searches individual tips across published diaries by advice, place, destination, category, diary or contributor. Each destination provides the same category and text filters for its own published tips. Results link to the original diary entry and directions where available.
- The eight optional responsible-travel categories are water conservation, waste management, public transport, local economy, wildlife protection, cultural respect, sustainable stays and accessibility. Older free-text tips remain discoverable as general advice.
- The database-backed destination catalog supports cities, towns, villages, regions and landmarks, including aliases and partial name searches. Destination pages provide source-linked responsible travel guidance, relevant diaries and tips, and links to nearby map spots and private trip planning. The starter catalog is expandable through a reviewed update workflow.
- Travellers can bookmark diaries, save individual public pins and map spots independently, and follow contributors. Saved places can be added to an upcoming private plan on a chosen day with source attribution. Unpublished or hidden entries become unavailable in the saved list.
- Profile provides access to published, saved, followed and privately shared diaries.

### Planning and attribution

- A traveller can import another contributor's published itinerary into a private upcoming plan.
- A traveller can create a private plan from scratch with a duration and optional departure date. The last planned day is calculated from these values.
- A traveller can add, edit, remove, reorder and move planned stops between days before starting the trip.
- Imported stops retain attribution to their source contributor when customized.
- The traveller can activate a saved plan and mark stops pending, visited or skipped. Recording a visit creates a separate, firsthand diary entry linked to its planned stop.
- The original itinerary and scheduled dates remain available to the owner during and after the journey. Planned stops and visit status remain private when the actual diary is shared or published.
- Copied advice and planned stops are ineligible for helpful-vote rewards. Original tips in actual diary entries retain the existing eligibility rules.
- Independent planning and customization of a saved plan work offline through the same synchronization journal as diary capture.

### Private diary and active trip

- A new trip requires a name and destination and starts privately.
- A traveller can have one active trip at a time.
- Pins support notes, food, spots, stays and transport.
- A pin includes a title and can include notes, a manual place name, coordinates, a photo and a responsible-travel tip.
- A traveller can optionally categorize their responsible-travel advice in a diary entry or private plan stop. Categories survive offline synchronization and itinerary import with attribution.
- Manual pin entry works without GPS permission.
- GPS route recording requires explicit action. Accepted points include capture time, reported accuracy, diary day and recording segment. Balanced and precise modes filter unreliable fixes, and distance estimates exclude known gaps.
- Recording pauses when leaving or hiding the active trip screen, permission is denied or device storage cannot save a point. Temporary GPS signal loss begins a new segment when a reliable fix returns.
- The owner can inspect total and day-wise recorded distances, locate their current position without recording, or attach a pin to GPS, a recorded route point or a manually selected map position.
- The traveller can advance to the next day and finish the trip.
- An accidental day transition can be undone. If entries or route points exist on that day, the traveller confirms moving them into the previous diary day. Recording segment boundaries remain intact.
- Private diaries and editor drafts are stored locally by account. Changes and photos can be captured offline and synchronized after reconnecting. A failed local save preserves editor input.
- Repeated sync requests must not duplicate entries, photos or route points. Conflicting server changes require an explicit decision.
- Signing out explains unsynced work and locks offline access. The same account can recover its pending changes after signing in again.
- Owners can correct trip details and individual entries, remove or replace photos and reorder pins within a day.
- Cancelling an active trip offers the choice to keep the diary in the Ledger or discard it permanently.

### Ledger and sharing

- Finishing a trip archives it in the Ledger.
- Owners can read diary entries and privately view their recorded route.
- Owners can publish a completed diary or make it private again.
- Owners can preview reader-visible content before publishing, delete completed diaries and discard unwanted plans.
- Owners can grant and revoke private access using a signed-in recipient's traveller ID. Recipient-bound private diary links expire after seven days and can be revoked. Publication changes revoke outstanding private links. Public diary URLs continue to respect publication and access settings.
- Upcoming private plans can be shared with an explicit viewer or editor. Viewers can read the itinerary and editors can add, edit and remove stops. Collaboration ends when the trip leaves draft status, with revision checks for concurrent edits.
- Travellers can block and report another traveller. Blocking removes bilateral follows, private shares, collaboration, saved interactions and access to each other's community content. User reports appear in the authorized moderator queue. Beta feedback records preferences on future comments, questions, replies and notification frequency.
- Shared readers can read diary entries and place descriptions. Recorded routes, route associations and exact pin coordinates remain private by default.
- The owner can explicitly enable access to an individual saved map point for directions. Readers otherwise open the named place with the diary destination in an external map. No destination link is sent to the map provider until the traveller opens it.
- Pin photos use authenticated Cloudinary storage and an API route that checks diary access.

### Helpful votes and Tredit Score

- A signed-in reader can mark an original responsible-travel tip helpful when its diary is published.
- Each reader can cast one vote per tip and can withdraw it.
- An author cannot vote on their own tips.
- One eligible helpful vote contributes one point to the author's Tredit Score.
- Copied tips cannot earn another set of points.
- Making a diary private excludes its votes from the displayed score. Withdrawing a vote reduces the total.
- Editing a tip's text resets its helpful votes. Deleting a pin or diary removes associated votes. Existing imported copies retain contributor attribution even if their source is deleted.
- Categorizing an existing tip without changing the advice preserves its helpful votes.
- The score communicates how helpful the community finds published contributions.
- Profile offers a contribution history of original published tips, points per tip and category, and separate community confirmation counts. The score links to this history from Home and Ledger.
- In-app helpful-vote activity groups new votes by tip and displays unread counts. Authors can mark the activity read. Existing votes without trustworthy event timestamps remain in the score.
- Readers can independently confirm that they found published original advice still useful, and withdraw their confirmation. Confirmations do not change Tredit Score. Changes to the advice text reset both kinds of response.
- An optional observation date records when the traveller visited or checked a place. Readers see the provided date and the latest community confirmation, when available. Earlier entries retain unknown observation dates.
- Readers can report a published entry as outdated, suggest corrections, or report misleading, harmful or sensitive content. The original author can view correction suggestions and reviewed decisions, and appeal a restriction. The reporter's identity and private safety-report details stay out of the author's view.
- Authorized reviewers can close reports, request an update or hide an entry from other travellers. Hidden entries remain available to their owner and are removed from public discovery, reader access, media, imports and score eligibility. Accepting an appeal restores the existing visibility and any eligible unchanged advice responses. Reviewers cannot rule on their own cases.
- Recognition milestones acknowledge an original published tip and advice confirmed by a fellow traveller. Initial server-side duplicate and voting-pattern signals support future moderation, with rate limits on additions and continued access to withdrawal.

## How the MVP supports responsible travel

Responsible-travel tips should provide advice a visitor can act on. Examples include finding a refill tap, using a bus connection, choosing a locally run stay, understanding local customs and avoiding disturbance to wildlife.

Discovery makes that advice available before a trip. Journaling gives travellers a place to preserve what they observe. Publishing and attribution let others learn from it, and helpful votes give contributors feedback.

These mechanisms are intended to encourage better decisions. The MVP depends on traveller contributions and community judgement. It does not yet measure environmental outcomes or verify the accuracy of advice.

Any future environmental outcome measurement requires a defined outcome and measurement period, reliable evidence of actual traveller actions, a defensible baseline or comparison and independent validation. The methodology must disclose attribution limits and uncertainty, prevent duplicate counting and protect traveller privacy. Community helpfulness and confirmation counts support recognition and usability feedback.

Source-checked local guidance will use a direct authoritative reference with a review date and a defined scope, such as [Goa Tourism's local transport information](https://goatourism.gov.in/within-goa/) or [Jaipur's municipal service portal](https://www.jaipurmc.org/). A verified local contributor role would be reviewed separately by an appointed trust reviewer using corroborated local affiliation or relevant responsibility, with consent, renewal and revocation. A public verification indicator will require the evidence workflow to be in place, including restricted access and retention. Community observations and confirmations are displayed as traveller-reported information.

### Community map of practical travel spots

Explore includes a global community map where travellers discover and contribute practical places. Search finds catalog destinations and contributed places by name and advice. Public diary locations explicitly enabled for directions also appear on the map, with duplicates suppressed when the same pin is published as a community spot. The map loads spots within the current viewport and supports category filters and a one-time location fix. Examples include drinking-water refill points, waste and recycling facilities, public transport stops, locally run businesses and accessible facilities. Travellers can contribute a spot without creating a trip, or explicitly share a location from an existing diary.

Public spot details explain what a traveller can expect, when it was observed and who contributed the information. Travellers can open directions, confirm current information, suggest corrections or report closures. Owners can edit or withdraw their spots. A linked diary contribution keeps its attribution and shares only the explicitly selected fields and location. Standalone original spots earn helpful-vote recognition. Linked copies retain recognition on the original advice. Unfinished drafts and consented submissions survive connection loss and publish when the account reconnects. Category-specific details remain visibly unknown until a traveller supplies them. The catalog has ten starter destinations and a controlled expansion workflow.

## Experience and quality requirements

- Follow the established premium visual direction, typography and component conventions in the design documentation.
- Support mobile use during travel and desktop use for browsing and reviewing diaries.
- Make navigation, controls and status feedback understandable and keyboard accessible.
- Provide loading, empty, error and success states.
- Keep location collection explicit and enforce diary access in the backend.
- Use real saved data for diary counts, contributions and score totals.
- Require connectivity for first sign-in, server synchronization, discovery and sharing. Show local save, synchronization progress and failure feedback.

## MVP acceptance criteria

- A new account can complete onboarding, start a private trip and add a manual pin without GPS.
- A traveller can attach a photo, advance days, finish a trip and reopen it from the Ledger.
- A published diary appears in discovery and can be bookmarked, followed and imported with attribution.
- A traveller can create a plan without community content, move a stop to another day, start the plan and compare its original stops with actual diary entries after finishing.
- A different traveller can vote once on an original responsible-travel tip and withdraw the vote.
- Self-votes and votes on copied tips are rejected.
- An authorized recipient can read a privately shared diary, and revoking access removes that access.
- Other travellers cannot retrieve the owner's recorded route. Exact pin coordinates are hidden unless the owner has expressly enabled sharing that saved point for directions.
- Account sign-in and authenticated photo delivery work through the normal app entry points.

## MVP learning goals

Evaluate whether people can complete the diary-to-contribution journey and whether the resulting advice helps other travellers. Early feedback should establish whether beginners find relevant guidance, whether experienced travellers contribute practical tips and whether helpful votes reflect useful advice.

Numerical adoption targets and analytics instrumentation remain to be defined after initial user feedback.

## Current delivery and future development

The core MVP flow is implemented locally with PostgreSQL, Clerk and Cloudinary. Live development checks have exercised sign-in, profile creation, trip creation and private photo upload and delivery. The destination catalog starts with six editorial entries, while diaries and tips come from traveller contributions.

The [prioritized roadmap](left_to_do_state.md) tracks work beyond the local MVP. Diary management, offline capture, independent planning and foreground map improvements are implemented. Physical phone battery measurement remains pending. Next product work covers responsible travel, trust, discovery, reliability and deployment. A future experiment will let travellers plan reels and videos by day and place, with creative notes kept private when a diary is published.
