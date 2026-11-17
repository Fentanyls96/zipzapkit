# License gateway

The only server component. The Worker depends on `PaymentProvider`, `LicenseStore`, `HumanCheck`, `Clock` and `RateLimiter` ports. There are no provider SDKs or external runtime packages. The default entry point uses D1, Turnstile, edge rate-limit bindings, the system clock and **FakeProvider only**. Fake checkout URLs use the reserved `.invalid` domain and cannot take a payment.

No account, D1 instance, secret, route or deployment has been created. The SKU display price in `src/skus.ts` is a fake-provider placeholder. Owner-approved pricing and a real provider adapter are needed before selling access. SKU IDs, features, duration and display price/currency live only in that file. Engines never import it.

## Owner configuration

These are the complete required Worker bindings and secrets. No payment-provider credential is needed for FakeProvider.

| Kind | Name | Owner supplies |
| --- | --- | --- |
| D1 binding | `DB` | A D1 database; replace the name/ID placeholders and apply `migrations/0001_licenses.sql` before use. |
| Rate-limit binding | `CHECKOUT_RATE_LIMIT` | An edge rate-limit namespace; replace its placeholder namespace ID. Policy is in `wrangler.jsonc`. |
| Rate-limit binding | `REDEEM_RATE_LIMIT` | A separate edge rate-limit namespace and namespace ID. |
| Secret | `LICENSE_PRIVATE_KEY` | Ed25519 PKCS8 DER encoded as unpadded base64url. Never a public/build-time environment variable. |
| Secret | `FAKE_WEBHOOK_SECRET` | A random shared fake-webhook signing secret, at least 32 characters. |
| Secret | `TURNSTILE_SECRET_KEY` | The owner's Turnstile secret. Configure the widget for the site hostname and `action: 'checkout'`. |
| Secret | `RATE_LIMIT_SECRET` | A separate random HMAC secret, at least 32 characters, for opaque daily IP buckets. |
| Variable | `SITE_ORIGIN` | The exact site origin, without a path or trailing slash. Use HTTPS for a public site. |
| Variable | `LICENSE_PUBLIC_KEY` | Matching Ed25519 SPKI DER encoded as unpadded base64url; publish this to clients. |
| Variable | `PAYMENT_PROVIDER` | `fake`. Other values fail closed until a real adapter is implemented. |

`wrangler.jsonc` has placeholders only and disables the default workers.dev route. The owner must configure the intended gateway route/domain when deploying later. The web checkout UI takes the public Turnstile site key through `PUBLIC_TURNSTILE_SITE_KEY`; it is not a gateway secret. See `apps/web/PAYMENTS.md` for all three public build settings. The gateway verifies hostname and action and does not forward an IP to Turnstile.

For local keys, run from the repository root:

```sh
npm run license:dev-key
```

This writes the dev key pair and separate random fake-webhook/rate-limit secrets into `workers/gateway/.dev.vars`, with mode `0600`. It prints no keys, is git-ignored and refuses overwrites. Add the Turnstile secret locally if running the Worker in the future. Dev credentials must never be reused for a public deployment. No dev server is needed for tests or builds.

## API

All bodies are JSON. All responses use `Cache-Control: no-store`. Errors contain a machine code only. Install IDs are opaque, case-sensitive identifiers of 8–128 ASCII letters, digits, underscores or hyphens. Clients should generate high-entropy installation IDs locally; the server does not fingerprint devices. Query parameters never start processing or purchases.

| Endpoint | Request | Successful response |
| --- | --- | --- |
| `POST /checkout` | `{sku, installId, turnstileToken}` | `{checkoutId, url}` after the human check; the server retains the checkout's SKU and initiating install. |
| `POST /webhook` | Signed provider event (below) | `{licenseId, code}` once; records the order and creates the license atomically. This receipt is for the fake provider simulator, not browser checkout polling. |
| `POST /redeem` | `{code, installId}` **or** `{checkoutId, installId}` | `{token}`. A checkout ID works only on its initiating install after a verified payment. A code can bind another install. |
| `POST /refresh` | `{token, installId}` | `{token}` if the signature, token lifetime, install binding and backing license are still valid. |

Unknown/unpaid/expired/revoked licenses and incorrect receipts return `401`; replayed events or duplicate orders/checkouts return `409`; rate/quota limits return `429`. An ignored, correctly signed provider event returns `{ignored: true}`. Invalid input, signatures, CORS, body size and unavailable configuration are rejected before issuing a token. Checkout/redeem bodies are capped at 16 KiB and webhooks at 64 KiB, including bodies without Content-Length.

Only `SITE_ORIGIN` receives CORS permission, with POST and Content-Type preflights. Other supplied origins (including `null`) are rejected. Server-to-server requests without Origin are permitted so providers/native clients can use the API; CORS is not authentication.

## Fake webhook protocol

`FakeProvider.createCheckout()` creates a cryptographically random checkout ID and a nonfunctional hosted URL. A harness simulates the completed payment by posting these fields to `/webhook`:

```ts
{
  type: 'checkout.completed',
  eventId, orderId, checkoutId, customerReference,
  sku, installId,
  amountMinor: selectedSku.priceMinor,
  currency: selectedSku.currency
}
```

`checkoutId`, SKU and install must match a previously server-created checkout. Payment amount/currency must match `skus.ts`. The adapter discards unrelated data, including email. The fake provider does not complete a checkout by itself.

The `fake-signature` header is exactly `t=<unix-seconds>,v1=<64 lowercase hex characters>`. The signature is **HMAC-SHA256** with `FAKE_WEBHOOK_SECRET` over UTF-8 bytes of `timestamp + '.' + rawBody`. No whitespace/JSON reserialization is allowed after signing. The timestamp must be within five minutes of the server clock, past or future. `FakeProvider.signWebhook(rawBody, timestamp)` is a test/simulator helper, never an HTTP endpoint. WebCrypto verifies the HMAC.

Database uniqueness on `(provider, eventId)`, `(provider, orderId)` and `checkoutId` prevents repeated issuance, including simultaneous deliveries. A replay returns `409` and does not reveal the previously created code. Failed database batches roll back both the order and license. A future provider adapter should acknowledge/map retries according to its provider protocol and arrange buyer code delivery/resend; this task includes no email delivery service. If a fake webhook response is lost, the paid checkout ID still redeems on the initiating install. Only the code digest is stored, so a code cannot be recovered from the database.

## Tokens, binding and privacy

`@repo/license` emits compact JWS (`EdDSA`/Ed25519), with `licenseId`, `features`, `installId`, `issuedAt` and `expiresAt` in Unix seconds. Newly issued tokens also include signed `passExpiresAt` for display; the verifier accepts older tokens without it and requires it to be no earlier than token expiry when present. A token lasts at most 24 hours and never past the backing license expiry. A pass starts when its successful webhook is recorded. Refresh requires an unexpired token; an expired token can be replaced by redeeming the code or originating checkout again while the pass remains valid. Clients must use the verifier with their own install ID and clock before enabling features. No private key is needed in the browser or worker. The web adapter and tool worker additionally check expiry each time `entitlements.has()` is called.

The first three installs do not consume a replacement allowance. A new fourth install evicts the oldest **binding**, counting one rebind; a license allows five such replacements in a rolling 24 hours. Redeeming on an existing install neither changes its age nor consumes allowance. Refresh never recreates an evicted binding. D1 `batch()` runs transactions; the SQL trigger performs quota checks, eviction, audit and insertion inside one statement. Sequence numbers break equal-timestamp ties. The returned license is read in the same transaction. There is no read-then-write quota check in application code.

License codes contain twelve unbiased base32 symbols (60 random bits), formatted `ZZK-XXXX-XXXX-XXXX`. Whitespace around a code and lowercase input are normalized. Only a SHA-256 digest is stored/indexed; a fixed-length comparison checks digests without a matching-prefix early exit. Do not log requests, tokens, webhook responses or raw codes. The gateway itself does not log them.

Storage consists of pending checkout IDs/SKUs/initiating installs, provider event/order/customer references, license IDs/code digests/features/validity, bound install IDs and timestamps/rebind history. No files, file-derived values, email or raw IPs are stored. The limiter receives a daily rotating keyed digest of the trusted `CF-Connecting-IP`, not the IP. `X-Forwarded-For` is ignored; a missing trusted IP uses a shared bucket. Edge counters are transient and the edge limiter is per Cloudflare location, not a globally serialized quota. Turnstile is the only external verification call; processing engines remain offline.

Eviction/revocation stops server renewal immediately but cannot retract a valid offline token already issued; its remaining lifetime is bounded by 24 hours. There is no device fingerprinting, admin HTTP API or refund/revocation webhook mapping. The web checkout UI remains disabled by configuration, and no real provider exists. The store exposes revocation for a later trusted administrative integration. Public-key rotation is a later operational feature; retain the key while its tokens remain in use.

## Verification

Run the five root commands from `AGENTS.md`. Typechecks compile `packages/license` separately against DOM and WebWorker libs with no Node types, and the gateway against WebWorker libs. The build bundles a self-contained Worker into `workers/gateway/dist/worker.mjs`, separate from static site output. The runtime license audit discovers both workspaces.

Vitest runs the endpoint suite against both the in-memory store and the D1 adapter. The latter executes the real migration, trigger and transactional batches in Node's SQLite, including concurrent endpoint calls, quota rollback and webhook replay. It does not contact D1/Turnstile/payment services. Token verification is also tested from a browser-targeted bundle in a separate Node worker using only the public key. Hosted D1 and live Turnstile verification remain owner/reviewer checks once accounts and bindings exist.
