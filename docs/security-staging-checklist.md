# SOURCE AO security staging checklist

This branch intentionally fails closed in production until its shared session store and public-form challenge are configured.

## Required backend environment

Configure these values only in the isolated staging backend first:

- `NODE_ENV=production`
- `UPSTASH_REDIS_REST_URL`: HTTPS Upstash Redis REST endpoint.
- `UPSTASH_REDIS_REST_TOKEN`: write-capable token scoped to the staging Redis database.
- `SOURCE_AO_BOOTSTRAP_SECRET`: random value with at least 32 characters. Do not reuse it across environments.
- `TURNSTILE_SITE_KEY`: Cloudflare Turnstile public site key for the staging hostnames.
- `TURNSTILE_SECRET_KEY`: matching Cloudflare Turnstile secret for staging.
- `TURNSTILE_ALLOWED_HOSTNAMES`: comma-separated exact hostnames registered in the Turnstile widget, e.g. `staging.example.com,preview.example.com`.
- `SOURCE_AO_ALLOWED_ORIGINS`: comma-separated exact HTTPS origins allowed to call the staging API.

Never put secret values in Git, frontend bundles, issue comments, or this document.

## Behaviour introduced by this branch

- Production startup refuses to use volatile in-memory sessions. It requires Upstash Redis REST credentials.
- Session keys contain only a SHA-256 digest of the opaque browser token; the Redis value stores the user ID and expiry.
- Login creates an eight-hour Redis session. Logout deletes it. Every protected request resolves the session from the shared store.
- Public intake POST endpoints require a valid Cloudflare Turnstile token in `cf-turnstile-response`, `turnstileToken`, or `turnstile_token`.
- Turnstile verification is performed server-side against Cloudflare and validates the exact hostname.
- If production has no Turnstile secret configured, public intake returns HTTP 503 rather than silently accepting unverified submissions.
- The browser must render the Turnstile widget using the public site key returned by `GET /api/website-leads/config` and include the response token in each public POST body.

## Staging acceptance tests

1. Confirm the API refuses to start with missing Redis credentials.
2. Confirm login creates a Redis key with an eight-hour expiry.
3. Confirm the same cookie authenticates against two independent API instances.
4. Confirm logout invalidates the session on both instances.
5. Confirm a missing, expired, invalid, or wrong-host Turnstile token is rejected.
6. Confirm valid Turnstile tokens allow the existing RFQ, partner, website-lead, and form-submission endpoints.
7. Confirm protected API routes reject anonymous requests and non-admin roles.
8. Confirm public RFQ intake still works from the HMATIAS website after the frontend passes the Turnstile token.
9. Run `bun run test:security`, `bun run lint`, and `bun run build`.

## Release gate

Do not merge or deploy this branch to production until staging passes all acceptance tests, the production Redis database and Turnstile widget are provisioned separately, all exposed credentials have been rotated, and the backend service has the matching environment variables. The static Vercel preview is not an authenticated backend staging environment.
