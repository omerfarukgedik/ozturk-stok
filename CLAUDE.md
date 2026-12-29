# Öztürk Stok

Stock, quick sale (80 mm thermal receipt), purchases, customer/supplier accounts for Öztürk Ambalaj (Kozan/Adana). Runs only on the shop's LAN: one Windows PC hosts it, phones connect over Wi-Fi. Single user with a PIN. Docs and UI text are Turkish on purpose.

- `server/` — Bun + Hono + `bun:sqlite`. `index.ts` boots (paths, seed import, HTTP 3000 + HTTPS 3443 if `certs/cert.pem` exists, daily backup, opens Edge in app mode with `--kiosk-printing`). `app.ts` holds auth, SSE (`/api/events`), dashboard, settings, backup, CSV, static SPA. Business routes in `routes/`.
- Money is integer kuruş everywhere; prices are VAT-inclusive. `server/money.ts` (`computeTotals`) is shared with the web UI, keep it pure.
- Stock is a ledger: every change goes through `addMovement()` in `routes/products.ts`, which also updates the cached `products.stock_qty`.
- Schema changes: append a new string to `MIGRATIONS` in `server/db.ts` (uses `PRAGMA user_version`); never edit an old one.
- `web/` — Vite + React + Tailwind v4, hash router (`web/src/lib/router.ts`). `ScanBox` handles USB scanner, camera and name search (`12*barcode` = quantity). Receipt HTML is in `web/src/lib/receipt.ts`; receipt barcode encodes `FIS<no>`.
- `seed/products.csv` — starter list read from handwritten supplier slips; loaded on first run when the table is empty.

## Commands

- `bun run dev` — API (watch) + Vite on :5173 (data in `./data`).
- `bun test` — API and price math tests. `bun run typecheck`.
- `bun run build:win` — two forms. `dist/OzturkStok-<v>.zip`: official signed `bun.exe` + `app.js` + `public/` + `seed/`; use this one, Windows 11 Smart App Control blocks unsigned programs and downloaded `.bat` files. Never modify or patch `bun.exe`, that breaks its signature. `dist/ozturk-stok.exe`: standalone unsigned exe (baseline target, PE subsystem patched to GUI); the script temporarily rewrites `server/embedded.ts` for it, never commit the generated version. Start-up errors go to `data/log.txt` and a message box (`fatal()` in `server/index.ts`). Windows children must be spawned with `detached: true` if they should outlive the process (libuv kills them otherwise).

Brand: small "Gedik Labs" mark in the sidebar, login and receipt footer (`web/public/gedik-labs-icon.svg`, from `../marka/`).
