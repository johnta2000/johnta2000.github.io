# Packing

Private packing checklist at `/tools/packing/`, linked from the authenticated app directory only after `packing:verify` approves the account.

**Add trip** creates a fresh checklist immediately and focuses its editable name. Each trip keeps its own items and checkmarks. Click an item’s text or checkbox to pack it. The pencil opens inline editing; Enter or leaving the field saves, and Escape cancels. Add or remove items within each section, and use Remaining only while packing. Deleting a trip requires confirmation; Escape cancels the dialog.

**Default checklist** edits the starting list for future trips. Existing trips keep their own copies, and new trips always start unchecked.

The private workspace permits only `johnta2018@gmail.com` through the existing `https://clerk.john-ta.com` identity provider. Every full workspace and link management operation verifies the owner before reading or writing data. Explicitly unverified identities, other issuers, unapproved accounts, and signed-out visitors are denied. The pinned issuer’s email-code verification flow can omit the optional verification claim, consistent with the existing personal tools.

Lists save to the private `packingWorkspaces` table on the existing `rapid-shark-565` Convex deployment. Saves are serialized and versioned to prevent overwriting another device’s changes. Failed saves retain the latest pending draft in memory and show Retry save and Download unsaved list controls. A conflict requires reviewing the saved version instead of overwriting it. Sign-out clears rendered lists and drafts; late network responses cannot reopen the tool. No trip data or browser tokens are published in the repository.

## Sharing one trip

Open a trip and choose **Share → Create edit link → Copy link**. Anyone with an edit link can check or uncheck, add, rename and remove items on that trip without signing in. Everyone edits the same checklist. Guests cannot access other trips or the template, delete the trip, or manage links. The default checklist cannot be shared.

Previously issued links stay view-only. Choose **Shared → Allow editing** to enable changes for everyone with that URL. **Switch to view only** turns off editing without disabling the link. Editable lists refresh every five seconds while visible. View-only guest pages refresh every 30 seconds. **Remaining only** is a local display preference.

Choose **Shared → Stop sharing** to disable the link for everyone. One link per trip stays active until revoked or the trip is deleted. Deleting a trip removes its share in the same transaction. The next guest request will fail, including the next automatic refresh. Recipients can still retain copies of anything they already saw.

The owner’s browser generates a 256-bit random token. Links use `/tools/packing/shared/#TOKEN` and the guest page sends the token only in the `X-Packing-Token` header to `GET /packing-share` and `POST /packing-share`. The endpoint exposes only the trip name and checklist, including section and item IDs for editors. Each guest write checks link permissions and applies one item change in a single transaction. Owner saves merge independent item changes and preserve conflicting drafts for review. The page uses no Clerk, analytics or external scripts. The private `packingShares` table keeps links separate from editable state and downloaded drafts.

## Development

The earlier file preview’s `jt-packing-v1` browser storage is left untouched. File-preview data does not automatically transfer to the production origin.

Serve the static files from the repository root. Production Clerk sign-in requires the configured `john-ta.com` origin. There is no authentication bypass for file or localhost previews. No frontend build or dependency changes are needed.

Run `node --test tools/packing/tests/*.test.cjs login/tests/access.test.cjs tests/analytics.test.cjs`. The tests cover checklist interactions, owner authorization, guest access, link revocation, stale versions, failed saves and session changes using synthetic records. They do not modify real packing data.

Deploy the Packing backend before the static pages. Use a current deployed baseline and preserve unrelated functions, routes and tables. The sharing change requires `packing.ts`, `packingTables.ts`, `packingShareHttp.ts` and the GET, POST and OPTIONS routes in `http.ts`. The existing schema already includes `packingTables`.
