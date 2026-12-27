# UI/UX Specifications

## 1. Overall Aesthetics
The UI MUST feel extremely premium. We rely heavily on:
- **Glassmorphism:** Backdrop blurs and semi-transparent panels.
- **Bento-Box Grid:** Clean, structured layouts for dashboards and content discovery.
- **Dynamic Gradients:** Smooth, subtle background gradients that enhance the premium feel.

## 2. Color Palette
*(Refer to `tailwind.config.js` for exact values)*
- **Primary:** Deep, rich tones suited for travel imagery.
- **Accents:** Vibrant colors used sparingly for key interactions and the Tredit Score.
- **Backgrounds:** Sleek dark modes or soft, neutral light modes designed to make photos pop.

## 3. Typography
- **Headings (`font-headline`):** Large, impactful typography for page titles and major stats.
- **Body:** Clean, highly legible sans-serif for content and descriptions.

## 4. Component Behaviors
- **Micro-interactions:** Every interactive element (buttons, nav items) should have a satisfying hover and active state using GSAP.
- **Page Transitions:** Smooth transitions between routes, avoiding harsh cuts.
- **Navigation:** Mobile-first `BottomNav` with active state animations. Should adapt to a side-menu or top nav on desktop.
- **Empty States:** Beautifully illustrated empty states for sections like the Ledger when a user has no trips.

## 5. First-visit clarity
- Explain the purpose of Tredit in everyday language on the sign-in screen and Home.
- Present planning, private diary capture and optional sharing as a simple journey, with clear actions at each stage.
- Use concrete examples of responsible travel and show how tips can help fellow travellers. Describe current capabilities accurately.
- Keep the interface readable on small screens, with accessible links and content that remains visible when reduced motion is enabled.


## 6. Community map experience

- Present the Community map in Explore, with a Home link explaining its value to fellow travellers.
- Keep search, category filtering, nearby location and the Add a spot action visible and readable on small screens. Use a map and side panel on desktop, and a map followed by spots or their details on mobile.
- Provide matching list entries for map markers and clusters, including at maximum zoom. Use clear loading, empty, tile-unavailable and offline states.
- Keep the spot editor focused on practical advice, a selected location, category-specific details, observation dates and optional photos. Ask for explicit public sharing consent beside the publishing action and show nearby matching spots when available.
- Show the contributor, observation and confirmation dates, directions and moderation outcomes in the detail panel. Offer recovery actions for saved drafts and failed publications under My spots.


## 7. Discovery and saved places

- Surface destination, diary, practical tip, individual entry and community map discovery in the Explore navigation.
- Keep duration, travel month and style filters grouped with diary searches. Display destinations with their region and type, and use a readable location presentation when imagery is unavailable.
- Place responsible travel guides ahead of community tips on the destination page. Show the source and review date, with clear map and trip-planning actions.
- Use a visible save action on individual entries and map details. The Saved places section provides removal, unavailable-entry feedback and a compact plan-and-day selector.


## 8. Profiles, private archives and sharing

- Group personal tools near the profile identity and keep existing diary, contribution and trust sections in a separate scrollable activity navigation on mobile.
- Explain which profile details become visible, with an explicit public-profile setting. Keep the personal travel map in its own private section with city, region and country totals, a map and editable visit list.
- Present viewer and editor permissions in plain language next to upcoming plans. Separate recipient-bound private links from public diary links, showing link expiration and a revoke action.
- Provide report and block actions with clear consequences. Show account export and deletion as distinct actions; require the typed deletion confirmation and identity reverification before removal.
- Keep beta feedback voluntary and describe which features are being considered. Do not present survey responses as live notification settings.

## 9. Phase 4.1 interaction and recovery

- Use Home, Explore, Diary, My trips and Profile as the main navigation labels. Mark the current section, provide a skip link and set focus on route changes while honouring deep links.
- The welcome screen explains planning, private diary capture and community discovery together, with direct choices for each journey.
- Use the shared action styles for primary, secondary, selected and destructive controls. Keep a visible focus indicator and aim for a comfortable 44 CSS pixel action height.
- Use labelled dialogs with a safe initial focus, Escape dismissal where safe, focus restoration and explicit destructive-action text. Inline confirmation panels use the same visual language.
- Preserve the account's unfinished travel forms on the device and explain the save state. Distinguish saving to the device from syncing to the server.
- Use lazy responsive imagery with readable unavailable-photo fallbacks. Load map code when needed and keep route summaries and manual coordinate entry usable if the map background fails.

See [the UX review](ux-review.md) for the browser checks and field testing protocol.
