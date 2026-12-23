# SilverStar weekend

The group link is https://whos-bringing-what-git-feature-silverstar-trip-hub-2027-prd4.vercel.app/ and also works at /silverstar. It follows the Vercel Preview for feature/silverstar-trip-hub-2027. Keep this branch separate from main. The deployed page comes from index.html, with the guest list supplied at build time. Do not commit private booking details, guest assignments, credentials or generated config files.

## Guest access

Anyone with the link can see the trip, including packing lists, travel plans and expenses. Guests can update passenger lists, make requests, claim items, reply and share plans. Add someone to another car to move them. Known seat limits apply. A driver can select one drivetrain and one tire type and manage their vehicle. A first name is a convenience, so avoid private pickup addresses or contact details.

Thursday through Sunday plans and village links are on Home. The Games tab shows the rules, each event and standings. No passengers, team memberships or captains are preselected.

## Arrival

Home → The duplex and Cars → Directions & parking show the same directions. The two address links go straight to Google Maps. The driving route starts at the driver's location and goes via Kelowna to the first door. Use the direct pins for local trips.

The two property names and streets are held in the shared plan under `duplex`. Only the organizer can update this section through a version-checked request. Each entry has only `name` and `street`. All trip guests can see those details. Keep access codes and private booking information out of the trip.

## TV games

Weekend picks has room for 15 games, including four TV rounds. Guests can message Pat with suggestions. At the limit the organizer can remove an unscored game to make room for a new one.

On the laptop, open Games → TV mode. Mirror the screen to the TV. Give each team one answer sheet. SilverStar pub quiz includes 15 questions and works once the page has loaded. Use the right arrow to reveal the answer and advance, and the left arrow to go back. External rounds open in a new tab and require an internet connection. Use the TV speakers for Bandle.

Keep round tallies on paper. The organizer records finishing places in Games. The TV screen stays local to the laptop and does not interrupt other guests. All drinks are optional.

## Groceries

Open More → Groceries to add an item and quantity. Anyone with the trip link can update the shopping list. Choose “I’ll buy it” or “From home”, then “Got it” once purchased or packed. Shared supplies stay in Bringing. The grocery form checks that list before adding an item. Keep personal dietary details in the cooking chat.

## Organizing

Use Organizer sign-in in Games or More and select the private organizer file. It stays in tab memory. Only the organizer can edit bedrooms, teams and scores. Bedroom changes also update the personal summary on Home. Sign out in More when finished. Do not distribute the file to guests.

Create two to four teams when ready. Each captain counts toward their team. Rank teams in each game for 5, 3, 2 or 1 point, or skip for zero. Tied teams receive the same points, then skip the occupied places. Edit result replaces that game’s scores. Undo result clears them. Award points tracks adjustments separately.

## Preview storage

Every section uses the same shared trip. The server seeds missing bedrooms from the configured assignments without replacing existing data. The app checks for changes on navigation, when the trip becomes visible and periodically while open. Refresh checks immediately. Background changes wait for active fields to lose focus before replacing the view.

Name, last tab, organizer access and unfinished forms stay in the browser. More offers an optional import of eligible entries from this browser’s older preview. Only confirmed entries are shared. Earlier replies stay local. An organizer can import a previous room list only while the shared list still matches the starting assignments.

Credentials and writes are confined to the preview endpoint. The API uses a private Vercel Blob store and version-checked writes. Unconfigured and production environments return 404 for this endpoint.

The build uses the branch-scoped SILVERSTAR_FEEDBACK_ROOMS roster and obtains the existing organizer file verifier from SILVERSTAR_FEEDBACK_HTML. SSPLAN_STORE_ID is supplied by the Preview storage connection. Vercel provides rotating OIDC authentication. Do not use production storage for testing.

## Checks

Use Node 24, npm ci, node tests/shared-trip.cjs and node tests/plan.cjs. Tests use simulated sessions, temporary keys and an in-memory store. Generate the isolated browser layout fixtures with node tests/theme-review.cjs followed by an output directory.

## Bringing and shared costs

Needed, Covered and Borrow gear are group lists. What to pack is a personal reference. Claims, offers made through “I’ll lend this”, and groceries offered from home appear on the responsible person's packing list. A comment alone never assigns a lender.

Personal entries use a separate private Blob per browser key. The key is stored under the selected name in that browser, so keep personal devices private. Use My packing list → Use another device to pair a second device before adding personal items there. Anyone with the code can read the list. The trip link and first name alone do not grant access on a fresh device.

Shared costs uses the full trip roster. The checked people share the cost equally, with spare pennies assigned in saved order. The payer can be excluded. The group sees the expense and net balances. Mark a whole bill settled only when all shares are repaid.
