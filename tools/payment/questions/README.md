# Payment Questions

Private notes use the existing question allowlist, rich text editor and Inbox / Waiting / Done queues. Delete note moves a note to recoverable Trash and retains its screenshots and history.

## Inbox navigation

The desktop landing view opens the most recently updated Inbox note. The phone landing view opens the list. Use `?queue=open`, `?queue=waiting`, `?queue=resolved`, or `?queue=trash` to link to a list. The editor uses `note` for the Convex ID. `sort=oldest` changes the order. `panel` restores history, earlier details, the share manager, or a numbered image. The owner link still requires sign-in.

Use / to focus search, Enter to open the first result, and Cmd/Ctrl + S to save immediately. The authenticated list supplies the editor text. History and images load independently, and a late response cannot overwrite an unsaved edit.

## Recovery and privacy

Convex remains the source of saved notes and screenshots. Until the server acknowledges changes, an account-specific IndexedDB draft keeps the text, upload bytes, and idempotency keys on the current device. A failed write shows a retry action. A local recovery failure warns the owner to keep the tab open. A conflicting edit requires a choice before it can replace the saved version.

URLs use random IDs for local drafts and searches. Recent search text stays in the current browser, scoped to the verified owner (up to 24 searches). Other devices can open saved notes but cannot retrieve those local drafts or queries. Use Share to give a recipient read-only access.

## Expiring recipient links

Choose **Share → Create 7-day link**, then copy the link. Each creation generates a separate 32-byte random capability. Authorized owners can copy active links again or disable them. Recipients need no account and can only view that question's latest saved note, current screenshots, status and payment details. Earlier edit history, author emails and other questions stay private.

The recipient URL stores its token in the fragment. Read-only requests send it in `X-Payment-Share-Token` to `/payment-question-share` or `/payment-question-share-file`. The server checks note ownership, Trash state, link revocation and fixed expiration for each request. Both HTTP actions check the current clock outside query caching. Image reads validate the file belongs to that question. No public storage URLs are returned. Responses use `no-store`; the recipient page has no Clerk, third-party scripts, referrers or browser persistence. It clears visible content at expiration and rechecks access when reopened or focused.

Trash revokes every existing link permanently. Restoring a note allows new links; it does not reactivate old ones. Link expiration is fixed at creation and never extended by copying, opening or retrying creation.

Keep live tokens and financial data out of public source and tests. Use synthetic notes and images for verification. Preserve the deployed backend's unrelated modules, routes and tables when deploying.
