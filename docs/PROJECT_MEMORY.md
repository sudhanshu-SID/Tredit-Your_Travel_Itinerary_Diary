# Tredit project handover

Updated 2 December 2026.

## Product decisions

PostgreSQL stores trips, pins, route points, follows, bookmarks, shares and votes. Clerk provides account sign-in. Cloudinary stores authenticated pin photos. A traveller earns one point for each distinct helpful vote from another traveller on an original responsible-travel tip in a published diary. Making the diary private removes those votes from the displayed total. Removing a vote reduces the total.

## Current implementation

The React app uses the Express API for traveller data. Private diaries, optional GPS capture, manual pins, photos, day transitions and archiving are connected. The Ledger opens the selected diary. Explore, destination guides and contributor profiles use visible trips. A reader can bookmark, follow, vote or import a published itinerary with attribution. Owners can grant and revoke access using a recipient's traveller ID.

The six destination images are an editorial catalog. Diary counts and insider tips come from PostgreSQL. A session requires connectivity. A failed save leaves the editor open. GPS recording pauses on connection loss.

## Running and verifying

Follow the environment setup in the root README. The backend integration test passed against PostgreSQL 18 with two travellers. Browser checks covered mobile capture, publishing, desktop discovery, reload and profile preferences. The configured Clerk form rendered and the API returned 401 to a signed-out request. Windows local database setup, start and stop scripts are in the backend package. There is no deployed instance tracked by this repository.

## 4 December 2026 verification

A second backend launch reproduced EADDRINUSE on port 5000. The development launcher now recognizes the running Tredit API before starting nodemon. With the local backend restarted, a temporary Clerk development account reached onboarding and its traveller profile was saved. Through the frontend proxy, the account created a trip, attached a private Cloudinary photo, and retrieved the JPEG through the protected API route. The test account, database records and image were removed.
