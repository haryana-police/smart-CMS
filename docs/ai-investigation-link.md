# Opening AI Investigation (InvestiQ) from smart-CMS

## How the launch works

1. The sidebar, the home card and the FIR **CDR Analysis** button all open
   `/ai-investigation` (optionally `?firId=…&view=telecom`).
2. `src/app/ai-investigation/route.ts` signs an HMAC SSO token with
   `AI_INVESTIGATION_SSO_SECRET`, syncs the FIR (facts, persons, documents,
   telecom) to InvestiQ, and returns `307` to
   `/api/ai-investigation-app/index.html#cmsSso=…`.
3. `src/lib/aiInvestigationProxy.ts` serves that mount from InvestiQ, so the
   Investigator opens **on the CMS origin** and needs no separate login.

InvestiQ accepts the token only if its own `AI_INVESTIGATION_SSO_SECRET` is
**byte-identical** to the CMS value. Everything below follows from that.

## Local development (the default in `.env.example`)

```dotenv
AI_INVESTIGATION_SSO_SECRET=<64-char shared secret>
AI_INVESTIGATION_URL=http://127.0.0.1:5175
AI_INVESTIGATION_PUBLIC_URL=http://127.0.0.1:5175
AI_INVESTIGATION_AUTOSTART=true
```

`scripts/ensure-investiq.mjs` (on `predev`) and `src/lib/aiInvestigationProcess.ts`
(on demand) start the sibling `AI-Investigation/backend/server.js` on loopback in
CMS-only mode. The shared secret already lives in
`AI-Investigation/backend/.env`, so a fresh `npm run investiq:sync` keeps both
sides paired.

## Test VM / container deployment

InvestiQ is reachable on the published port and must never be auto-started from
the CMS container:

```dotenv
AI_INVESTIGATION_URL=http://112.196.123.220:18093
AI_INVESTIGATION_PUBLIC_URL=http://112.196.123.220:18093
AI_INVESTIGATION_AUTOSTART=false
```

When CMS itself runs in Docker and InvestiQ is a host process, use
`AI_INVESTIGATION_URL=http://host.docker.internal:5175`.

## Deploying (git carries config, never the secret)

`deploy/deploy.env` (CMS) and `AI-Investigation/deploy.env` are **tracked** and hold
only non-secret wiring — InvestiQ URL, auto-start flag, allowed origins,
CMS-only/demo flags. Docker Compose loads them *before* the host's git-ignored
`.env`, so the host always wins. A `git pull` therefore arrives with the correct
wiring and cannot lock a box in place.

The shared HMAC secret stays out of git. It is paired on the VM automatically:
`scripts/deploy.sh` pulls the sibling `AI-Investigation` checkout, then ends with
`deploy/sync-investiq.sh`, which reuses an existing valid secret or mints one and
writes it to `smart-CMS/.env`, `AI-Investigation/backend/.env` and
`AI-Investigation/.env`. That step also:

- **rebuilds and recreates** the `18k-investiq` container (`--build`), so the
  image runs the code that was just pulled — without it a new view stays
  invisible even when the secret is correct;
- rewrites `SMART_CMS_PUBLIC_URL`/`CMS_PUBLIC_URL` from the InvestiQ public URL
  (18093 -> 18091), so a stale host value cannot shadow `deploy.env` and send the
  browser to a port that does not answer;
- proves the handshake with a signed `sync-fir` probe (`400` = paired,
  `401` = mismatch).

If the VM's deploy hook does not run `scripts/deploy.sh`, run the pairing once by
hand — it is idempotent:

```sh
sh deploy/sync-investiq.sh --public-url http://112.196.123.220:18093
```

## The one failure mode: secret mismatch

The launch page reports

> Could not open AI Investigation — `Invalid CMS SSO token signature.`

That means the token was well-formed but InvestiQ rejected the signature: the two
sides hold different secrets. A server can also be reachable and healthy in this
state — health checks pass, only SSO fails.

Diagnose without mutating anything: sign a `cms-sync` token with the CMS secret
and `POST` it to `<investiq>/api/integrations/cms/sync-fir` with body `{}`.
`401` = mismatch, `400 caseData.id is required` = the secret matches.

Fix by pairing the files rather than editing one side:

```powershell
cd smart-CMS
npm run investiq:sync              # local: .env.local + AI-Investigation/backend/.env
npm run investiq:sync -- --docker  # Test VM: .env + backend/.env + AI-Investigation/.env
```

## Verifying

```powershell
# CMS side (launch, sync, SSO, proxy, auto-start)
node --test tests/ai-investigation-integration.test.cjs
node --test tests/sync-investiq.test.cjs

# InvestiQ side (SSO verification, FIR + telecom merge, standalone auth)
cd ../AI-Investigation
node _validate_cms_integration.js
node _validate_cms_fir_parity.js
node _validate_telecom_integration.js
```

End to end: sign in to CMS, open **AI Investigation**. A working launch shows
HTTP `307` to `/api/ai-investigation-app/index.html#cmsSso=…` followed by `200`
from the proxy mount. For an FIR launch, the FIR appears in InvestiQ with its
synced documents, and the Telecom view embeds `/telecom?embed=1&firId=…`.
