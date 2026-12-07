# drawslip-pack Worker

Organizer Pack fulfillment for secretsantaslip.online.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/webhook` | Dodo `payment.succeeded` (signed) → write `pay:{payment_id}` into KV |
| `GET` | `/check?payment_id=pay_…` | Frontend unlock probe |
| `GET` | `/health` | Liveness |

## Setup

```bash
cd pack-worker
wrangler login
wrangler kv namespace create PACK_KV
# paste the id into wrangler.jsonc (id + preview_id)
wrangler secret put DODO_PAYMENTS_WEBHOOK_KEY   # from Dodo Developer → Webhooks
wrangler deploy
```

Then in Dodo dashboard (live mode): **Developer → Webhooks → Create**

- URL: `https://drawslip-pack.<account>.workers.dev/webhook`
- Events: `payment.succeeded`

Point the static site `PACK_API_BASE` at the Worker origin.
