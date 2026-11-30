# Hot Maroon Sauce

A server-rendered Cloudflare Workers storefront with D1 inventory and a Stripe USD sandbox checkout. It also includes email-link customer accounts, saved addresses and wishlists, scheduled coupons, order tracking, an admin workspace, newsletter signup, and storefront support. The preview uses imagery and initial listed prices from the existing store.

## Run locally

Install Node.js 22 or later, then run these commands from the project root.

```sh
npm test
npm run dev
```

Open the localhost URL printed by Wrangler. Check the homepage, Hot and Mild selector, product filters, front and back label controls, and bag persistence after reload. `npm run build` checks whether Wrangler can bundle the Worker and assets without deploying.

## Deploy from GitHub to Cloudflare

For the existing `hotmaroonsauce.pages.dev` project, use the repository root, production branch `main`, build command `npm run build:pages`, and build output directory `dist`. Pages serves the storefront and catalog without a database binding. The Workers setup below supports scheduled order emails and Worker rate limit bindings.

### Deploy as a Worker

1. Push this directory to your GitHub repository.
2. Connect the repository in Cloudflare Workers & Pages using Workers Builds.
3. Use the repository root, leave the build command empty, and set the deploy command to `npm run deploy`. Match the Cloudflare Worker's name to the name in `wrangler.jsonc`.
4. Review the result on its `workers.dev` or staging hostname. Keep checkout on the current merchant storefront until the replacement commerce backend is configured and tested.

GitHub Actions runs the automated tests and a Wrangler dry run. On an approved public hostname, set `PUBLIC_ORIGIN` to its HTTPS origin to publish canonical URLs and the sitemap. Preview pages are marked noindex by default.

For a manual deployment, authenticate locally with `npx wrangler@4 login` and run `npm run deploy`.

## Connect D1 inventory

Create a D1 database with `npx wrangler@4 d1 create hot-maroon-inventory`. Add the returned database name and ID to a `d1_databases` entry in `wrangler.jsonc`. Use `DB` as the binding name. Apply the migration with `npx wrangler@4 d1 migrations apply hot-maroon-inventory --local` for development or `--remote` for the deployed environment.

Load approved rows into `sellable_variants` with IDs matching `src/catalog.mjs`, approved SKUs, USD prices in cents and available quantities. Add each approved bundle's component rows before making it active. With D1 bound, product pages and the bag use D1 prices and availability. Checkout reserves shared bottle stock atomically. For disposable local data after running migrations, run `npx wrangler@4 d1 execute hot-maroon-inventory --local --file test/seed-sandbox.sql`.

## Configure and test integrations

For a credential-free local client demo, apply the D1 migrations and both sandbox seed files, then start Wrangler with `--var LOCAL_DEMO:true`. The demo campaign uses `DEMO10` and the checkout records a reference and total in the separate `demo_orders` table. It accepts requests on loopback only, collects no payment or address details, and leaves the Stripe order and inventory records intact. Keep the demonstration seed out of merchant databases.

Copy `.env.example` to `.dev.vars` for local Wrangler development. Set deployed secrets through Cloudflare Workers, including `STRIPE_TEST_SECRET`, `STRIPE_WEBHOOK_SECRET`, `ADMIN_TOKEN`, and `RESEND_API_KEY` as applicable. Put non-secret values under Wrangler `vars` or Cloudflare environment variables.

- **Stripe.** Use test mode, a USD test account, and webhook endpoint `/api/payments/stripe`. Subscribe to `checkout.session.completed` and `checkout.session.expired`. Stripe CLI forwarding can be used locally. Add products to the bag, try a successful test card, confirm the order becomes paid, and try a declining test card and a cancelled checkout. Replay a webhook and check that the order and stock update once. The sandbox uses US-only address collection and configurable test shipping cents.
- **Accounts.** Set a verified Resend sender in `ACCOUNT_FROM_EMAIL` and keep the configured Worker account rate limiter. Test signing in via an email link, signing out, address management and wishlist. Enable `SEND_TEST_ORDER_EMAILS=true` only when ready to email invited testers. The Worker cron processes outgoing test receipts.
- **Admin.** Set a randomly generated `ADMIN_TOKEN` of at least 32 characters. In `/admin`, select an area and enter the token. Inventory uses a signed quantity adjustment (`stockDelta`), so a change of +5 adds five units. Add individual variants before bundles. Campaign dates use ISO timestamps with timezone offsets. Percent amounts use basis points, with 1000 representing 10 percent. Fixed amounts and minimums use cents. Use Products and Content to publish approved labels, policies and editorial copy. The refunds area supports full Stripe sandbox refunds by order reference. Restock only through a separate inventory adjustment once appropriate.
- **Support.** The FAQ-backed helper operates without an AI service. To use Workers AI for topic classification, add the `AI` binding and set `AI_MODEL` to a supported chat model. Its responses come from the storefront’s fixed support answers.

## Files

- `src/worker.mjs` renders pages and exposes the catalog API.
- `src/catalog.mjs` contains the storefront snapshot and merges D1 prices, availability and SKUs.
- `public/store.css` contains responsive design tokens and reduced-motion styles.
- `public/store.js` handles the heat selector, label gallery, shopping bag, checkout and tracking.
- `public/services.js` handles admin, account, newsletter and support forms.
- `migrations/` defines D1 commerce, support and account tables.
- `wrangler.jsonc` configures Workers and static assets.
- `test/` covers routing, inventory contention, quote and discount rules, account verification, admin authorization and signed webhook handling.

## Before production cutover

- The preview includes the existing storefront logo and group bottle image under `public/brand/`. To use a supplied master logo file, add it there and set `BRAND_LOGO_PATH` to its corresponding URL path. Individual label art still links to the merchant's public CDN. Add approved original product images and update the catalog paths when available.
- Load approved merchant inventory, campaigns, label copy, policies and food pairings. The storefront has an existing-shop handoff for customers who need to purchase while sandbox testing is in progress.
- Confirm live payment provider settings, shipping regions and rates, tax configuration, and settlement and refund workflows. The checkout currently requires Stripe test credentials. Reconcile pending orders whose provider session could not be created or confirmed before adjustments to reserved stock.
- Verify Cloudflare bindings and the real Stripe and Resend integrations in staging, then complete mobile, keyboard, performance and accessibility QA. Protect admin access with a merchant-approved identity setup before giving multiple operators access.
