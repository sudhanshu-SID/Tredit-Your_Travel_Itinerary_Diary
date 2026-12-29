# Travel Companions pilot

## Try the flow

Use two separate test accounts. Create dated plans for Manali in the coming week. From My trips open Travel companions, or choose Companions in Explore. Saving interests in onboarding or Profile → About never enrols a traveller.

1. Choose the first plan, pick Photography and host a photo walk with one open place. Confirm the sharing notice and join.
2. Join with the second plan as a solo traveller. Choose Request to join on the photo walk.
3. Refresh matches on the first account and accept the guest. Each person can now send a private message. Other guests do not see the thread.
4. Withdraw either card. Refresh the other account to check that the match and chat have disappeared.

## Pilot boundaries

- Manali, Goa, Rishikesh, Jaipur, Kasol and McLeod Ganj. The destination before the first comma must match a city, ignoring case and outer spaces. Only synced plans or active trips with planned dates qualify. The maximum duration is 31 days and the start must be within 180 days or already underway.
- One listing per traveller. An outing can offer one to five places. A pair uses two places. Each pair of cards has one contact request, either a connection or a request to join an outing. Guests are in touch with the host individually.
- PostgreSQL filters by city and dates, excludes blocks in both directions, then prioritises existing requests and connections, overlap and shared interests. Both parties must enable flexibility for a gap of up to three days. An outing requires the guest to be there on the actual day. No AI service receives traveller data.
- Home and My trips show counts on opening or returning to the window. Discovery refreshes every 30 seconds and an open chat checks for messages every six seconds while visible. No push or email notifications.
- A card discloses a handle, month, city, overlap or flexibility, party size, chosen tags and eligible activity. Matching can indirectly reveal dates, especially for a one-day trip. Accepted outing participants receive the activity date. A private profile does not make a voluntarily shared card private.
- A block drops the connection. Disconnecting removes the messages. Withdrawal, changes to the destination or schedule, archiving a trip, deleting a trip and deleting an account remove the associated card and threads. Expiry uses India time. Expired cards immediately stop matching. Physical deletion runs in batches on discovery reads, so storage can outlast expiry. This is not a fixed deletion guarantee.
- Messages are stored as readable text in PostgreSQL and are not end-to-end encrypted. Reports go to the existing traveller moderation queue. They contain the reporter's description. They do not automatically preserve a copy of the chat.

## Before opening the service to the public

Decide how the pilot will handle age assurance, impersonation, affiliation of a second traveller in a pair, report evidence and retention, repeat unwanted requests, urgent moderation, backups, appeals, and the privacy notice and terms. Age is self-declared. There is no identity verification badge. Use synthetic data until these decisions have been reviewed.

Track opt-in rate, matches per city, accepted requests, response time and reports in aggregate. Review the 60-result cap, polling traffic, query plans and database connections before expanding cities. Avoid collecting chat contents or precise itineraries for analytics.
