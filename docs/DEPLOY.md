# Deploying Stalla

- **API** → Google Cloud Run, with Postgres on Cloud SQL
- **Demo site** → Firebase Hosting at `stalla.askpinda.com`

The site calls the API at its own Cloud Run URL (or `api.stalla.askpinda.com`), not through a Firebase `/api` rewrite. Firebase Hosting buffers rewritten responses, which would break the live seat stream (Server-Sent Events).

Replace `PROJECT_ID` and `REGION` (e.g. `europe-west1`) below.

## 1. Database (Cloud SQL)

```bash
gcloud sql instances create stalla-db --database-version=POSTGRES_16 \
  --edition=ENTERPRISE --tier=db-f1-micro --region=REGION
gcloud sql databases create stalla --instance=stalla-db
gcloud sql users create stalla --instance=stalla-db --password='CHOOSE_A_STRONG_PASSWORD'
```

Keep the connection string in Secret Manager:

```bash
printf 'postgres://stalla:PASSWORD@/stalla?host=/cloudsql/PROJECT_ID:REGION:stalla-db' | \
  gcloud secrets create stalla-database-url --data-file=-
```

## 2. API (Cloud Run)

From the repo root:

```bash
gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT_ID/stalla/api -f apps/api/Dockerfile .
# (create the Artifact Registry repo once: gcloud artifacts repositories create stalla --repository-format=docker --location=REGION)

gcloud run deploy stalla-api \
  --image REGION-docker.pkg.dev/PROJECT_ID/stalla/api \
  --region REGION --allow-unauthenticated \
  --add-cloudsql-instances PROJECT_ID:REGION:stalla-db \
  --set-secrets DATABASE_URL=stalla-database-url:latest \
  --set-env-vars CORS_ORIGINS=https://stalla.askpinda.com,DASHBOARD_ORIGINS=https://dashboard.stalla.askpinda.com,COOKIE_DOMAIN=.askpinda.com,NODE_ENV=production,DEMO_CHECKOUT=true \
  --timeout 3600 --min-instances 0 --max-instances 2 --cpu-boost --concurrency 500
```

- `--timeout 3600` keeps live seat streams open for up to an hour (browsers reconnect on their own).
- `--min-instances 0` lets the service scale to zero so an idle demo costs nothing. Expired holds are cleaned up as soon as the next container starts.
- Migrations run on boot.
- `DEMO_CHECKOUT=true` is only for the public demo. Leave it off for real events.

Optional backup for the sweeper: set `INTERNAL_TOKEN` and have Cloud Scheduler `POST /internal/tick` with header `x-internal-token` every minute.

Create the demo org, keys and event once (from your machine, through the Cloud SQL Auth Proxy):

```bash
DATABASE_URL=postgres://stalla:PASSWORD@localhost:5432/stalla pnpm --filter @stalla/api seed
```

## 3. Demo site (Firebase Hosting)

```bash
npm i -g firebase-tools && firebase login
# set your project id in .firebaserc, then create the site once:
firebase hosting:sites:create stalla-askpinda

cat > apps/web/.env.production.local <<EOF
VITE_STALLA_API=https://YOUR-CLOUD-RUN-URL
VITE_STALLA_KEY=pk_test_...
VITE_STALLA_EVENT=...
EOF

pnpm --filter @stalla/web build
firebase deploy --only hosting
```

Then in the Firebase console → Hosting → `stalla-askpinda` → **Add custom domain** → `stalla.askpinda.com`, and add the DNS records it shows you.

## 4. Dashboard (Firebase Hosting, second site)

```bash
firebase hosting:sites:create stalla-dashboard
echo "VITE_API_URL=https://api.stalla.askpinda.com" > apps/dashboard/.env.production.local
pnpm --filter @stalla/dashboard build
firebase deploy --only hosting:stalla-dashboard
```

Map `dashboard.stalla.askpinda.com` to it in the Firebase console, and map `api.stalla.askpinda.com` to the Cloud Run service (Cloud Run → Manage custom domains). Both being under `askpinda.com` is what lets the login cookie work across them.


## 6. Optional services (set as Cloud Run env vars or secrets)

| Variable | What it turns on |
| --- | --- |
| `DASHBOARD_URL` | Used in password-reset emails, e.g. `https://dashboard.stalla.askpinda.com` |
| `RESEND_API_KEY`, `MAIL_FROM` | Real email for password resets. Without it the link is only logged. |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | AI venue setup from a description or seating-chart image. Without it, a seat-count estimate is used. |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_CURRENCY` | Card checkout for the Growth plan. Point Paystack's webhook at `https://api.stalla.askpinda.com/v1/billing/paystack`. Without it, plan changes become requests that email `SALES_EMAIL`. |
| `DEMO_ACCOUNTS` | `false` switches off the one-click demo account. Demo orgs are deleted after a day. |

In production, `EXPOSE_DEV_LINKS` is ignored: reset links are only ever emailed.

## Keeping the demo close to free

The defaults here are set for a demo you show to clients, not for steady traffic.

- Cloud Run scales to zero (`--min-instances 0`, max 2, startup CPU boost). The first request after a pause waits a few seconds for a container to start. Never set min instances back to 1 unless you need instant responses.
- The API now listens right away and retries the database for about two minutes, so a sleeping or just-started database shows a "Waking up the demo" notice in the dashboard and widget instead of an error.
- Run `./scripts/cost-audit.sh` to list what is running and a rough monthly cost.
- Run `./scripts/save-money.sh` once to apply the Cloud Run settings, keep only the 3 newest images, expire old build uploads and add a $5 monthly budget alert.
- Cloud SQL has a private IP only. A public IP is billed by the hour even while the instance is stopped, which would cancel most of the saving. Cloud Run reaches the private IP over Direct VPC egress (`--network default --subnet default --vpc-egress private-ranges-only`). `./scripts/private-db.sh` made this change on the existing instance: backup, add the private IP, switch and check the app, then remove the public IP.
- Between demos the database is stopped: `./scripts/demo.sh down`. Stopped, it only bills for storage (about $1.70 a month for 10 GB).
- Before showing a client: `./scripts/demo.sh up` starts the database, wakes the app and tells you when it is ready (1 to 3 minutes). If someone opens the demo while the database is stopped, they see the waking-up notice and then an error after about two minutes.
- Backups: `./scripts/backup-db.sh` exports the database to `gs://<project>-db-backups` (needs it running).
