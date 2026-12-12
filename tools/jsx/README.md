# JSX Fare Finder

Standalone personal-site tool at `/tools/jsx/`. Open `index.html` directly, or serve the site root and visit `/tools/jsx/`. All scripts, styling, Nunito fonts, guide screenshots, and fare data are local; filtering needs no backend or account. The interface follows the original compact offer guide, filter toolbar, and five-column desktop fare table. Phones use the production-style fare blocks with route and price above trip type, dates, and booking. The page begins directly with the tool, without a site header.

The December 11, 2026 snapshot contains 2,104 fare samples across 106 of 131 directional routes. JSX’s public fare widget and deal pages supplied 2,003 samples. For routes and trip types without new samples at least 14 days out, 101 earlier samples keep their original observation dates. It does not refresh automatically. `fares.js` assigns `window.JSX_FARES` with `asOf`, `routeCount`, `emptyRoutes`, and a `fares` array. Each sample contains `origin`, `destination`, `originCity`, `destinationCity`, `tripType` (`one_way` or `round_trip`), `departDate`, `returnDate` (nullable), `priceUsd`, and `seenOn`. Preserve observation dates when replacing the snapshot. Only departures at least 14 days out in the visitor’s local time appear on the map and in the table.

Route search, airport, date, price range, trip, weekend, sort, and page-size filters are stored in the URL for sharing when hosted. Booking links point directly to JSX. The referral belongs to John and was confirmed by him. Production visits load the shared anonymous PostHog tracking script with `data-app="jsx"`. Local/file use never sends analytics. Fonts, fare data, and guide assets remain local.

The two searchable-select files are local copies of the site's shared picker, included so opening the HTML directly also works. Sync them with the shared assets if the picker changes.

## Share previews and favicon

`favicon.svg` uses the JSX wordmark, with PNG browser and Apple touch fallbacks. `images/og-jsx.svg` is the editable 1200×630 share graphic; `images/og-jsx.png` is the published Facebook/Open Graph and Twitter preview. The HTML contains absolute image URLs, dimensions, MIME type, and alt text. JSX wordmark source: https://commons.wikimedia.org/wiki/File:Logo_of_JSX.svg (public-domain text logo).

The first plain `View on JSX` click opens the account check. Referral signup opens John's referral; continue opens the selected fare, including its return date. The prompt is remembered in browser local storage (`jsx-account-prompt-seen-v1`), with an in-memory fallback when storage is blocked. Escape, close, and backdrop dismiss it and return focus to the booking link. Modified clicks retain standard browser behavior.

PostHog usage: https://us.posthog.com/project/630826 — filter by `app = jsx` or pathname `/tools/jsx/`. Tracks pageviews, pageleaves, anonymous interactions, and unhandled exceptions under the shared privacy settings. Tracking starts with this deployment; older visits are not backfilled.

The offer guide has a close button and a `Show guide` restore action. Dismissal is remembered on the current browser (`jsx-guide-hidden-v1`); reopening clears that preference. Storage failures still allow hide/show within the current visit.

## Route map

The map uses all matching samples across table pages. Airport labels show the lowest outbound fare. Select a departure point to see prices to its destinations, then pick one to open the route details. Numbered circles open a searchable list of nearby airports. The map pickers and the fare table share filters, sorting and trip type. Swap reverses the selection when the catalog supports it. The route detail shows when the lowest price was seen and uses the same booking link and account dialog as the table.

The map fits the chosen airports automatically. The URL stores manual map positions in `map=x,y,width` in SVG units. Zoom with the buttons, a two-finger pinch, or Ctrl/Command and the scroll wheel. Drag the zoomed map to pan. Fit all returns to the network view and keeps the fare filters.

`map-data.js` bundles simplified geographic boundaries from [Natural Earth](https://github.com/nvkelso/natural-earth-vector), US state boundaries from [datasets/geo-admin1-us](https://github.com/datasets/geo-admin1-us), and airport coordinates from [OurAirports via datasets/airport-codes](https://github.com/datasets/airport-codes). Locations are approximate. JSX codes are preserved in the interface: EDC maps to KEDC, TSM to KSKX, SCF to KSDL, CLD to KCRQ, DSI to KDTS, CSW to MMSL, and DJT to KPBI. Update coordinate coverage when adding airports to the fare snapshot.

Validation: `node --test tools/jsx/tests/*.test.cjs` (the DOM integration test uses the site's existing jsdom development dependency). It covers direction-specific minimum prices, round-trip totals and return dates, airport coordinate coverage, filtering across table pages, empty results, zoom/fit, and the account prompt on map booking links.

The October 21, 2026 referral layout keeps a compact flight-credit offer above the filters and repeats it beside a selected matching route. Closing either offer hides both and remembers the choice (`jsx-credit-offers-hidden-v1`). While dismissed, fare links skip the account upsell. A small Show flight credit offer button restores the offers; the guide has its separate hide/show preference.

Original November data came from the supplied `jsx-fares-2026-11-08.md` export from nextcard.com/tools/jsx. All 1,201 detailed fares and the summary minima were reconciled before import. Every sample carries the supplied snapshot observation date, November 8, 2026. This remains a saved snapshot, not a live quote. The map catalog matches the export’s 131 routes. Added Bedford (BED/KBED) coordinates from [OurAirports](https://ourairports.com/airports/KBED/) and Teterboro (TEB/KTEB) coordinates from [FAA data via AirNav](https://www.airnav.com/airport/KTEB).

## Boston route update — November 16, 2026

Boston / Bedford (BED, Hanscom Field) is searchable by Boston or Bedford. The existing BED–TEB and BED–OPF catalog entries now carry announced start dates in both directions: February 8, 2027 for New York / Teterboro, and February 11, 2027 for seasonal Miami service. Blue dashed routes and start-date labels distinguish announcements from sampled fares. JSX markets New York as NYC, so Boston–Teterboro check-route links use NYC in the booking URL. The saved November 8 fare snapshot and its prices are unchanged. Source: [JSX’s homepage Boston announcement](https://www.jsx.com/), corroborated by [Boston.com](https://www.boston.com/travel/flights/2026/11/13/hop-on-public-charter-air-carrier-will-debut-in-greater-boston-in-2027/) and [Upgraded Points](https://upgradedpoints.com/news/jsx-boston-routes-first-time/).

On November 17, 2026, both tools added five Oakland–Santa Monica fare samples shown on JSX’s [Oakland fares](https://flights.jsx.com/en/flights-from-oakland), [Santa Monica arrivals](https://flights.jsx.com/en/flights-to-santa-monica), [Santa Monica departures](https://flights.jsx.com/en/flights-from-santa-monica), and [Oakland–Santa Monica route](https://flights.jsx.com/en/flights-from-oakland-to-santa-monica) pages. These rows carry their own observation date.

On December 3, 2026, JSX’s public route, origin, and destination listings supplied a new snapshot for both tools. It contains 380 dated fare samples across 99 of 131 directional routes. Repeated itineraries use the most recently seen listed price when available. One-way and round-trip prices are sampled separately.
