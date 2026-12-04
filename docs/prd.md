# Tredit MVP product requirements

## Product vision

Tredit helps people travel responsibly by connecting personal travel diaries with practical knowledge shared by other travellers. A traveller can learn before a journey, document experiences during it and contribute useful guidance afterward.

The product should make both new and experienced travellers feel capable of contributing. Responsible travel includes respect for local people, customs, wildlife and places, along with thoughtful choices about transport, waste and local businesses.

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
3. They bookmark useful diaries, follow contributors or import a published itinerary as a private upcoming plan.
4. They start a new named diary or activate an imported plan.
5. During the journey, they add pins, notes, photos and optional responsible-travel tips. Route recording requires a separate action.
6. They finish the trip and revisit it in the Ledger.
7. They choose whether to keep it private, share it with selected travellers or publish it.
8. Other travellers discover the diary, reuse the itinerary with attribution and vote on useful original tips.

## MVP functional requirements

### Accounts and navigation

- Clerk handles sign-in and account access.
- First-time users receive onboarding.
- Home, Explore, Trip, Ledger and Profile provide the main navigation on mobile and desktop.
- Traveller data persists in PostgreSQL across sessions.

### Discovery and learning

- Home shows destinations, community diaries and access to the traveller's active diary.
- Explore searches published diaries by destination, title and contributor, with filters for pin categories.
- Destination pages gather relevant published diaries and responsible-travel tips.
- Travellers can bookmark diaries and follow contributors.
- Profile provides access to published, saved, followed and privately shared diaries.

### Planning and attribution

- A traveller can import another contributor's published itinerary into a private upcoming plan.
- Imported pins retain attribution to their source contributor.
- The traveller can activate that plan and add their own experiences during the journey.
- Copied pins are ineligible for helpful-vote rewards.

### Private diary and active trip

- A new trip requires a name and destination and starts privately.
- A traveller can have one active trip at a time.
- Pins support notes, food, spots, stays and transport.
- A pin includes a title and can include notes, a manual place name, coordinates, a photo and a responsible-travel tip.
- Manual pin entry works without GPS permission.
- GPS route recording requires explicit action. Recording can be paused and pauses when leaving the active trip screen or when sending a route point fails.
- The traveller can advance to the next day and finish the trip.
- Failed pin saves preserve the editor's input so the traveller can retry.

### Ledger and sharing

- Finishing a trip archives it in the Ledger.
- Owners can read diary entries and privately view their recorded route.
- Owners can publish a completed diary or make it private again.
- Owners can grant and revoke private access using a signed-in recipient's traveller ID.
- Shared readers can read diary entries and place descriptions. Exact coordinates and recorded routes remain accessible to the owner.
- Pin photos use authenticated Cloudinary storage and an API route that checks diary access.

### Helpful votes and Tredit Score

- A signed-in reader can mark an original responsible-travel tip helpful when its diary is published.
- Each reader can cast one vote per tip and can withdraw it.
- An author cannot vote on their own tips.
- One eligible helpful vote contributes one point to the author's Tredit Score.
- Copied tips cannot earn another set of points.
- Making a diary private excludes its votes from the displayed score. Withdrawing a vote reduces the total.
- The score communicates how helpful the community finds published contributions.

## How the MVP supports responsible travel

Responsible-travel tips should provide advice a visitor can act on. Examples include finding a refill tap, using a bus connection, choosing a locally run stay, understanding local customs and avoiding disturbance to wildlife.

Discovery makes that advice available before a trip. Journaling gives travellers a place to preserve what they observe. Publishing and attribution let others learn from it, and helpful votes give contributors feedback.

These mechanisms are intended to encourage better decisions. The MVP depends on traveller contributions and community judgement. It does not yet measure environmental outcomes or verify the accuracy of advice.

## Experience and quality requirements

- Follow the established premium visual direction, typography and component conventions in the design documentation.
- Support mobile use during travel and desktop use for browsing and reviewing diaries.
- Make navigation, controls and status feedback understandable and keyboard accessible.
- Provide loading, empty, error and success states.
- Keep location collection explicit and enforce diary access in the backend.
- Use real saved data for diary counts, contributions and score totals.
- Require connectivity for server saves and communicate failures while preserving unsaved pin input.

## MVP acceptance criteria

- A new account can complete onboarding, start a private trip and add a manual pin without GPS.
- A traveller can attach a photo, advance days, finish a trip and reopen it from the Ledger.
- A published diary appears in discovery and can be bookmarked, followed and imported with attribution.
- A different traveller can vote once on an original responsible-travel tip and withdraw the vote.
- Self-votes and votes on copied tips are rejected.
- An authorized recipient can read a privately shared diary, and revoking access removes that access.
- Other travellers cannot retrieve an owner's exact coordinates or recorded route.
- Account sign-in and authenticated photo delivery work through the normal app entry points.

## MVP learning goals

Evaluate whether people can complete the diary-to-contribution journey and whether the resulting advice helps other travellers. Early feedback should establish whether beginners find relevant guidance, whether experienced travellers contribute practical tips and whether helpful votes reflect useful advice.

Numerical adoption targets and analytics instrumentation remain to be defined after initial user feedback.

## Current delivery and future development

The core MVP flow is implemented locally with PostgreSQL, Clerk and Cloudinary. Live development checks have exercised sign-in, profile creation, trip creation and private photo upload and delivery. The destination catalog starts with six editorial entries, while diaries and tips come from traveller contributions.

Public deployment, offline saving, moderation and reporting, handling outdated advice, verified local guidance and measured environmental impact remain future development. Their detailed requirements will follow user feedback and product decisions.
