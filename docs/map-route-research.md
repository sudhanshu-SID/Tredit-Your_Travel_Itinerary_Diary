# Maps and route recording research

Reviewed 20 December 2026 for Phase 1.4.

## Recording while the map is open

Tredit is a browser application. The W3C Geolocation specification exposes location access to a secure window and delivers watch updates when the document is active and visible. A service worker cannot provide continuous GPS tracking while the page is closed. Installing the website as a PWA does not establish a reliable background recording service. [W3C Geolocation specification, sections 6 and 7](https://www.w3.org/TR/geolocation/)

Keep recording explicitly opt-in. Suspend the watch when the page becomes hidden, the user pauses, or the trip finishes. Ask the traveller to resume when they return. Start a new route segment after an interruption or unreliable fix so distance calculations do not bridge unobserved travel. One-click location can show the current position without starting recording or saving it to a diary. If permission is denied, retain manual place entry.

Background tracking would require a separate native mobile feature and device testing.

| Platform | Requirements for a future native feature |
| --- | --- |
| Android | A user-initiated location foreground service with the appropriate location permissions and a persistent system notification. Request background authorization separately if the use case requires it. Background access is restricted and update frequency may be throttled. [Foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types#location), [foreground service overview](https://developer.android.com/develop/background-work/services/fgs), [background permission](https://developer.android.com/develop/sensors-and-location/location/permissions/background) |
| iOS | Core Location authorization and an appropriate location background capability or session. The operating system can suspend or terminate the app. Explain to travellers when location is collected in the background and prefer the least access required. [Apple background location](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background), [authorization](https://developer.apple.com/documentation/corelocation/requesting-authorization-to-use-location-services) |

Before enabling either platform, validate screen-lock behaviour, app switching, termination, battery impact, offline persistence, permission revocation and stopping from a visible system control. Sign-out and finishing a trip must also stop recording. No background permission is needed for the current foreground workflow.

## Basemaps and offline usage

The standard OpenStreetMap raster service permits normal interactive viewing. The OSM Foundation explicitly disallows downloading or preparing whole areas for offline use on this service. The official endpoint is `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. Keep the linked OpenStreetMap contributor credit clearly visible, allow normal browser caching according to the response headers and preserve the web referrer. The separate OSMF vector endpoint also prohibits bulk downloading. [OSMF raster policy](https://operations.osmfoundation.org/policies/tiles/), [vector policy](https://operations.osmfoundation.org/policies/vector/), [attribution and license](https://www.openstreetmap.org/copyright)

Phase 1.4 therefore keeps personal route points and pins available offline while street tiles may be unavailable. The service worker must continue to avoid prefetching or storing OSM tiles for offline packs. No additional map service subscription is needed for this implementation.

### Options for a later offline basemap

| Option | Practical implications |
| --- | --- |
| Regional Protomaps PMTiles | Generate or extract authorized vector basemap archives from OSM-derived data, host them ourselves and allow an explicitly bounded region download. Protomaps publishes its basemap under the ODbL Produced Work terms with OSM attribution required. Its full planet build is approximately 120 GB at zoom levels 0–15. Use its CLI region and maximum zoom options to obtain a substantially smaller package. MapLibre GL JS with the PMTiles protocol is one rendering option. Test local-file reading, styles, fonts and glyphs without connectivity. [Basemap downloads](https://docs.protomaps.com/basemaps/downloads), [extract command](https://docs.protomaps.com/pmtiles/cli#extract), [MapLibre integration](https://docs.protomaps.com/pmtiles/maplibre) |
| Licensed hosted offline tiles | Use a provider only when its specific plan permits downloading and on-device retention for Tredit's product. For example, MapTiler's published guidance states that bulk tile downloads from its API require a custom plan. Obtain a written rate and distribution authorization before introducing this dependency. [MapTiler offline-use guidance](https://docs.maptiler.com/guides/using-map/atak-maps/) |
| Self-hosted tile rendering | Generate tiles from an authorized dataset and serve them on infrastructure we control. This adds data updates, tile generation, hosting and license obligations. Separate the map archives from private route, photo and diary storage. [OSMF alternatives](https://operations.osmfoundation.org/policies/tiles/#9-alternatives-osm-derived-services-vector-tiles-and-self-hosting), [PMTiles storage considerations](https://docs.protomaps.com/pmtiles/cloud-storage) |

Recommended future investigation is a small regional PMTiles prototype during offline maps work. Evaluate the actual archive size and rendering performance before choosing a provider or changing the current Leaflet renderer. No account was provisioned, service purchased or dataset downloaded for this review.

### Illustrative storage and hosting costs

For scale, assume a 20 km × 20 km bounding box near latitude 20°, a simplified square Web Mercator grid, and an average raster tile payload of 30 KiB. These are sizing assumptions, not measured packages. Tile sizes vary significantly with content, latitude and zoom.

| Included zooms | Approximate tile count | Estimated compressed payload |
| --- | ---: | ---: |
| 12–15 | 440 | 13 MiB |
| 12–17 | 6,600 | 193 MiB |

The highest zoom accounts for most requests and storage. Adding 2 zoom levels can turn a small trip map into a large download. Measure the regional archive before offering an offline pack, display its size and expiry, permit cancellation/deletion, check available storage and protect pending diary writes. Browser storage limits and eviction vary by browser and available disk space. Use storage estimates rather than assuming a fixed quota. [Storage estimates](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/estimate), [browser eviction and persistence](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

For an illustrative hosted PMTiles archive costing 20 GB-month on Cloudflare R2 Standard, 10 GB-month are included in the monthly free allowance. Applying the posted rate for new subscriptions from 1 January 2027 of $0.0185/GB-month gives $0.185/month for storage after that allowance, before request fees. An additional 1 million chargeable read operations would cost $0.36. These USD figures exclude taxes, extract generation, rendering services, optional metered infrastructure and competing use of the free allowance. Host costs depend on actual requests, archive size and future provider terms. [Current R2 pricing and scheduled rate change](https://developers.cloudflare.com/r2/pricing/)

As a separate example, storing one route sample per 10 seconds for eight hours produces 2,880 samples. At an assumed 150 bytes per sample of JSON that is about 0.43 MB of raw data, excluding database and journal overhead. Photos and downloadable basemaps need substantially more storage. Route samples can stay private in the existing local journal without bundling a basemap.

## Reliability and battery testing

W3C documents that requesting high-accuracy fixes may increase power consumption. Apple and Android also recommend limiting both precision and update frequency to the application's needs. Discarding or batching samples reduces journal writes and network work, but filtering an already-running GPS watch does not guarantee that the GPS receiver uses less power. [W3C accuracy options](https://www.w3.org/TR/geolocation/#enablehighaccuracy-member), [Android battery guidance](https://developer.android.com/develop/sensors-and-location/location/battery), [Apple efficient location access](https://developer.apple.com/documentation/xcode/accessing-the-device-s-location-efficiently)

Initial sampling defaults should be treated as tunable engineering estimates. Check accuracy and fix timestamps, reject implausible jumps, avoid recording stationary jitter, limit how often the journal is updated, and begin a new segment when a significant time gap or pause occurs. Allow one-shot high-accuracy location independently of continuous recording. The browser chooses the underlying rate at which its position watch delivers fixes.

No real phone was available for this review. Automated browser tests can verify GPS permission and route state transitions but cannot establish battery drain on mobile hardware. Run the following field protocol before claiming a battery improvement.

1. On at least one Android phone and one iPhone, record the OS and browser versions, battery health if available, initial charge, screen brightness, network type, GPS options and route conditions.
2. Use the same 30–60 minute walk or drive, comparable screen-on time and network state, and repeat each run at least three times. Compare the map open with recording paused, the map actively recording, and a different sampling policy. Test online and with connectivity disabled.
3. Add stationary periods, weak reception, screen lock or tab switching, permission denial and manual resume. Record the timestamps and confirm there are no bridge lines across gaps, no samples saved after pause and no duplicate samples after sync.
4. Record battery percentage before and after, elapsed minutes, accepted fixes, rejected fixes, route segments, measured distance versus a known or reference route, and queue size. Compare the median battery percentage points per hour and median distance error. Use the phone's OS battery diagnostics for context.
5. Change only one tracking parameter at a time. Choose the smallest acceptable acquisition and storage workload that still captures meaningful turns and does not allow GPS drift to inflate stationary distances.

| Field run | Device / OS / browser | Duration | Network | Battery start → end | Points accepted / rejected | Distance / reference | Result |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| Map open, tracking paused | Pending physical test | — | — | — | — | — | Not measured |
| Active foreground tracking | Pending physical test | — | — | — | — | — | Not measured |
| Alternate sampling settings | Pending physical test | — | — | — | — | — | Not measured |

The implementation and automated checks can establish the foreground lifecycle and persistence behaviour. Actual device battery measurement and calibration remain a field-testing task.

### Implemented sampling settings

Balanced mode requests the lower-power geolocation hint and accepts useful movement at intervals of at least ten seconds when accuracy is within 65 metres. Precise mode requests high accuracy, accepts useful movement at intervals of at least five seconds and limits accepted fixes to 35 metres of reported accuracy. Both reject stale fixes, stationary jitter and implausible jumps, and start a separate segment after a reported interruption or a gap longer than 90 seconds. These settings are initial engineering estimates.

A deterministic one-minute simulated walk delivered 61 position callbacks with 10-metre reported accuracy. Balanced mode stored 7 points and precise mode stored 11. A stationary jitter simulation stored only its first fix. These results measure reductions in local writes and eventual API operations. They do not measure GPS hardware energy use.

## Directions to recorded places

Tredit opens a destination link using the official [Google Maps URLs directions action](https://developers.google.com/maps/documentation/urls/get-started#directions). This requires no embedded Maps API credentials. The traveller chooses whether to open the external map. A pin owner can enable reader access to its saved coordinates explicitly. Readers otherwise use the published place name with the diary destination. Recorded routes, location accuracy and route associations stay private.
