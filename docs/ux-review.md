# Phase 4.1 UX review

Reviewed 22 December 2026.

## Scope

Tredit should explain itself on the first visit and remain useful to one traveller with no community content. The review covered the onboarding and Home, active diary, past and upcoming trips, new plan, itinerary, private and public diary details, Explore views, destination guide, community map and spot detail, private travel map, profile and privacy, saved places, contributions, reports and appeals, moderation, public profile, and private share link.

The repeatable browser fixture checks 25 routes at 320 × 640 and 1440 × 900 CSS pixels. The fixture uses synthetic diaries, places and profiles. External images and map tiles are deliberately blocked to check fallback behaviour. Production browser scenarios use a synthetic local account and exercise the actual service worker and IndexedDB.

## Findings and changes

| Area | Finding | Change |
| --- | --- | --- |
| First visit | Full-screen welcome panels required scrolling to discover the choices. | Explain the three main uses on one page and give direct links for planning, recording and exploring. |
| Navigation | The label Ledger was unfamiliar, and the active state was inconsistent on detail screens. | Use My trips and Diary in the main navigation, highlight the relevant section and add a skip link, page titles and route focus. Preserve entry hash links and history navigation. |
| Active diary | Map-overlay actions competed for space and small controls were difficult to use. | Move tracking, finish-trip, map-view and add-pin actions into a visible toolbar. Give maps a clear heading and correct marker icons. |
| Forms and actions | Different control sizes, native confirmations and draft loss caused inconsistent interactions. | Use shared action styles, visible input labels and keyboard-accessible native dialogs. Keep account-scoped unfinished plan, diary details, schedule, stop, rename, pin and community spot drafts. Require explicit confirmation for destructive draft removal. |
| Recovery | Empty journeys and unavailable photos or maps could leave the user uncertain about the next action. | Offer planning and capture actions in empty states, visible progress and sync status, photo fallbacks, GPS and manual coordinate alternatives, and a dismissible status message. |
| Accessibility | Small targets, muted labels and missing focus feedback made some interactions difficult. | Increase target sizes, improve light and dark status colours, add accessible names and pressed states, trap and restore dialog focus, respect reduced motion and support typed coordinates. |
| Performance | Large remote images and map initialization could add unnecessary work. | Use responsive image variants for supported cover sources, lazy-load images and the active diary map, decode images asynchronously, and coalesce map resize work. The service worker retains static offline assets. |

Minimum target-size checks use the 24 CSS pixel criterion as a heuristic. Inline attribution links and labelled checkbox inputs may have a smaller measured rectangle. The browser check flags unlabeled interactive elements and document overflow. Sampled solid palette contrast ratios are 16.26:1 for light body text, 9.39:1 for light navigation, 9.34:1 for the light primary action, 15.46:1 for dark body text, 10.22:1 for dark navigation, 8.74:1 for the dark primary action and 8.37:1 for dark error text. It does not replace an assistive-technology walkthrough or a full visual contrast evaluation.

- [WCAG 2.2 target size (minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [WCAG 2.2 focus visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html)

## Verification

Run from the frontend directory.

```powershell
npm run lint
npm test
npm run build
npx playwright test --workers=1
npx playwright test --config=playwright.dev.config.js --workers=1 --grep "screen audit across|profile|moderation|collaboration"
```

Final verification passed on 22 December 2026. Frontend lint and production build passed, all 19 unit tests passed, all nine production browser tests passed, and all three signed-in browser checks passed. The screen audit recorded 50 route-width combinations, zero document-width overflows, zero page exceptions and zero unlabeled interactive elements under the heuristic. The remaining 46 short element rectangles were labelled checkbox inputs and Leaflet attribution links. First-visit navigation and draft recovery also passed five consecutive repeated runs. The throttled production run prepared the offline shell in 2,242 ms and opened the cached plan form in 541 ms.

The production tests cover the mission, discovery, offline capture and synchronization, itinerary editing, route and denied GPS handling, map-spot drafts, first-visit navigation, browser back, dialog keyboard focus, and a throttled mobile shell. The simulated connection uses four-times CPU slowdown, 150 ms network latency, 200,000 bytes/s download and 75,000 bytes/s upload. The measured readiness time includes service-worker preparation with blocked external services and a synthetic account. These measurements are specific to this machine and fixture. [Chrome device mode](https://developer.chrome.com/docs/devtools/device-mode) and [performance reference](https://developer.chrome.com/docs/devtools/performance/reference) describe the simulation.

Account and community settings continue to require their explicit Save or Submit actions. The travel form recovery tests cover the draft workflows listed above.

## Field validation still required

Recruit five travellers who have never used Tredit, including one who travels infrequently. Give them a fresh account on their preferred device and ask them to complete the tasks without explaining the interface.

1. Explain what Tredit does after looking at the first screen.
2. Plan a two-day trip, add a stop, leave and return to the unfinished plan.
3. Start a diary and record a memory without GPS. Reopen it when offline.
4. Find a water refill or transport-related map spot and save useful advice.
5. Share a diary with a nominated traveller, revoke access and find the profile privacy controls.

Record task completion, time, navigation mistakes, assistance needed, misunderstood terms and comments. Ask participants where they expected each action to appear and whether they would use the private tools if the community were empty. Review the findings and fix recurring friction before closing the first-visit validation item.

Also run the journeys on a physical low-memory Android handset over a weak mobile connection, with live map tiles and remote images. Check loading delay, smooth scrolling, GPS battery impact and keyboard behaviour. Repeat key paths using a screen reader and keyboard, including dialog focus, route labels, dynamic messages and contrast in both themes.
