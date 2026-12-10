# Changelog

All notable changes to Harbor are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- The panel depends on react-router and react-router-dom 7.18.7, which include the fixes for GHSA-2rq8-3rm6-2w8f and GHSA-qhgm-jj2j-75wj.
- Project quotas are checked inside an immediate SQLite transaction, so two uploads cannot both pass a quota that only one of them fits.
- Login lockouts are no longer dropped when the failure map is full. New keys fail closed until a slot frees.
- Deleting a destination queues remote copies that no other destination still needs, tries to delete them, and keeps the destination if a delete fails.
- Only the owner can point a project at a destination.
- Copying one backup requires `backup:write`. A read-only key can no longer start an upload.
- A session cookie cannot download a backup unless the request sends `X-Harbor-Request: 1`.

### Added

- Each page that waits on data shows a layout-matched skeleton after a short delay. Fast responses skip it, and a refresh keeps the data already on screen.
- The panel is denser and uses the full width of the window. Controls are 36px on a mouse and 44px on a touch screen.
- The agent prompt tells a coding agent to read `HARBOR_URL` and `HARBOR_TOKEN` from the environment. It no longer asks for a pasted key or a test backup.
- A project can select several destinations. Each backup is uploaded to all of them, and the run is success, partial, or failed from those results. The backup lists the status, size, and remote path of every destination.
- Destination-only mode, per project and as the default for new projects. The archive is written to a temp file, uploaded, then removed. Download and retention use the destinations. A destination-only project must keep at least one destination.
- Panel pages stack into cards below the tablet breakpoint, and Playwright checks 360, 390, 768, 1024, 1280, and 1440 pixel widths for overflow.
- The panel follows the current ZenPanel shell: fixed sidebar with a matching content offset, brand-colored active item, skip link, focus rings, command search (Ctrl+K or `/`), toasts, confirm dialogs, kind filters, project sorting, bulk delete, and a failure count on the dashboard.
- Vitest covers the command search and confirm dialog. Playwright signs in against a local Harbor and opens the dashboard. `go test -race` runs in CI.
- Harbor's logo is the sidebar, sign-in, and setup mark, the browser icon, and the README header. The original file is in `docs/brand`, with a trimmed transparent version for dark backgrounds.
- The Telegram client pulls in `github.com/andybalholm/brotli` 1.2.7 and `github.com/klauspost/compress` 1.20.2, which include the fixes for GO-2026-6888 and GO-2026-6865.
- The README includes a prompt you can paste into any AI agent. The API guide stays the short curl and CLI page and adds Copy for AI agent, which copies that prompt with this install's address filled in. The prompt does not contain the API key. The same button is on a project page and names that project. The prompt tells the agent to add a backup command to the application open in the chat, keep the key in HARBOR_TOKEN, and document the command in that application's README.
- Telegram destinations sign in as your account with an api_id and api_hash from my.telegram.org. The MTProto session is stored encrypted and is left out of API responses. A regular account uploads one document up to 2 GB, and a Premium account up to 4 GB. Larger backups are split. Retention deletes those messages.

### Fixed

- Dialog backdrops cover the viewport from the top edge. The page stack's sibling margin no longer shifts a fixed layer down over the header.
- Opening the destination list no longer swallows the next click. Create still submits while the list is open, and Escape closes the list before the dialog.
- The Telegram QR code is drawn across the whole image, so it shows large enough to scan. Sign-in opens in a dialog instead of stretching the destination card.
- Telegram sign-in leads with a QR code (`auth.exportLoginToken`, then `auth.importLoginToken` when the account is on another datacenter, then `auth.checkPassword` when a cloud password is required). Phone login is one `auth.sendCode`, then `auth.signIn`, on the same connection. A second click waits for the request already in flight. The panel does not show protocol names, and it does not offer resend or cancel.
- The Destinations page lists each destination with its status and Test, Edit, and Delete actions. Adding one starts from a service grid, then a short form. Telegram sign-in leads with the QR code. The page does not show protocol names or datacenter numbers.
- Requesting a Telegram login code stops after about 45 seconds, keeps that MTProto connection open until the code or cloud password is entered, and the panel shows Telegram's error instead of a proxy HTML page.

### Changed

- The API guide uses the address the panel is open on. Set `HARBOR_PUBLIC_URL` when that address should be a fixed origin instead. Health reports it as `public_url`.

- Panel pages use the full width beside the sidebar, with the same padding on narrow and wide screens.
- The sidebar stays in the page row on wide screens, so destination cards and the other pages start to the right of it instead of underneath. On a narrow screen it stays off to the side until the menu is opened.
- A missing API response says to refresh and try again, instead of showing a raw request status.

## [0.2.0] - 2026-11-20

### Security

- Destination secrets and webhook signing secrets are encrypted at rest with AES-256-GCM. The key is `secret.key` in the data directory, or `HARBOR_SECRET_KEY` (64 hex characters or base64 of 32 bytes) when that file does not exist yet. An existing key file is kept even if the environment variable is also set. Plaintext rows from an older install are sealed the next time Harbor opens the database.
- Webhook signing secrets are returned once, when the webhook is created. Listing webhooks no longer includes them.
- Cookie-authenticated changes, including the first setup and sign-in, require the header `X-Harbor-Request: 1`. Requests that send only a Bearer API key do not.
- Only the owner can add, test, or remove destinations, or rename the instance. Operators can still manage projects and backups.
- Webhook URLs and custom storage endpoints cannot point at a link-local or cloud metadata address. Ordinary private addresses, including MinIO on the same machine or LAN, still work. Webhook requests do not use an HTTP proxy.
- Backup downloads are sent as `application/octet-stream`.
- The audit log keeps the newest 10,000 rows. Sign-in lockouts keep a bounded number of addresses. A `?` in the data directory path cannot change SQLite pragmas.
- A project quota check no longer wraps past the size of a 64-bit integer.
- CI pins GitHub Actions by commit and gives the test jobs read-only contents permission. `govulncheck` and `npm audit` run in CI. The Go job and the image build use Go 1.26.11, which includes the standard-library fixes through 1.26.6.
- A new data directory no longer signs in as `admin@harbor.local` / `admin@123456`. The first visit creates the owner. An existing install that still has that password logs a warning at startup.
- Sign-in and password changes lock for 15 minutes after 8 failed attempts from the same address or email.
- Changing a password revokes every other session.
- JSON request bodies are limited to 1 MiB. Responses send `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and a Content-Security-Policy. API responses use `Cache-Control: no-store`.
- Webhook deliveries do not follow redirects, so a signed body is not sent to a second host.
- The data directory, SQLite file, and desktop log are owner-readable only. The container runs as the `harbor` user and has a health check.
- `X-Forwarded-For` is ignored unless `HARBOR_TRUST_PROXY=1`. Invalid numeric settings fall back to the defaults, and `HARBOR_CORS_ORIGIN` must be an origin with no path.
- The panel ships Geist and Outfit itself, so the UI does not call Google Fonts.

## [0.1.2] - 2026-10-28

### Added

- Object storage destinations. Backups stay on this machine, and a project can also keep a second copy. Cloudflare R2 and Backblaze B2 stay inside the 10 GB free allowance unless that is turned off. Other S3-compatible services can be added from the same page.

## [0.1.1] - 2026-10-16

### Added

- Desktop mode in the release binaries. `harbor` opens the same panel in a window on Windows, Linux, and macOS.
- The release image is also published to Docker Hub as `foisalislambd/harbor`.

## [0.1.0] - 2026-10-16

### Added

- One Go server with SQLite metadata and content-addressed backup files.
- Projects, API keys, retention, quotas, schedules, webhooks, and an audit log.
- A panel at `/` for the vault, plus `harbor push` and a Docker image.
