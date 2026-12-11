#!/usr/bin/env bash
# One-command launch: Cloud SQL + Cloud Run API + two Firebase sites.
# Usage: PROJECT_ID=my-proj FIREBASE_PROJECT=my-fb REGION=europe-west1 ./scripts/launch.sh
# Cloud SQL gets a private IP only (no public IP, which is billed even while stopped); Cloud Run reaches it
# over Direct VPC egress. With DATABASE_URL set, no Cloud SQL is created and that database is used instead.
set -euo pipefail
: "${PROJECT_ID:?set PROJECT_ID}"; : "${FIREBASE_PROJECT:=$PROJECT_ID}"; : "${REGION:=europe-west1}"
DB_PASS="${DB_PASS:-$(openssl rand -hex 16)}"
gcloud config set project "$PROJECT_ID"
cd "$(dirname "$0")/.."; source scripts/lib-net.sh
gcloud services enable run.googleapis.com sqladmin.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com

echo "== database"
if [ -n "${DATABASE_URL:-}" ]; then
  URL="$DATABASE_URL"; CSQL_RUN=(--clear-cloudsql-instances --clear-network); CSQL_JOB=(--clear-cloudsql-instances --clear-network)
else
  ensure_private_network "$PROJECT_ID"
  gcloud sql instances describe stalla-db >/dev/null 2>&1 || gcloud sql instances create stalla-db --database-version=POSTGRES_16 --edition=ENTERPRISE --tier=db-f1-micro --region="$REGION" \
    --network="projects/$PROJECT_ID/global/networks/default" --no-assign-ip
  gcloud sql databases create stalla --instance=stalla-db 2>/dev/null || true
  gcloud sql users create stalla --instance=stalla-db --password="$DB_PASS" 2>/dev/null || gcloud sql users set-password stalla --instance=stalla-db --password="$DB_PASS"
  URL="postgres://stalla:${DB_PASS}@$(private_ip "$PROJECT_ID" stalla-db):5432/stalla?sslmode=no-verify"
  CSQL_RUN=("${RUN_NET[@]}"); CSQL_JOB=("${RUN_NET[@]}")
fi
if gcloud secrets describe stalla-database-url >/dev/null 2>&1; then printf '%s' "$URL" | gcloud secrets versions add stalla-database-url --data-file=-
else printf '%s' "$URL" | gcloud secrets create stalla-database-url --data-file=-; fi
PN=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
gcloud secrets add-iam-policy-binding stalla-database-url --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor >/dev/null

echo "== api image"
gcloud artifacts repositories describe stalla --location="$REGION" >/dev/null 2>&1 || gcloud artifacts repositories create stalla --repository-format=docker --location="$REGION"
IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/stalla/api"
gcloud builds submit --config=<(printf 'steps:\n- name: gcr.io/cloud-builders/docker\n  args: ["build","-f","apps/api/Dockerfile","-t","%s","."]\nimages: ["%s"]\n' "$IMAGE" "$IMAGE") .

echo "== api service"
ENVV="CORS_ORIGINS=https://stalla.askpinda.com,DASHBOARD_ORIGINS=https://dashboard.stalla.askpinda.com,DASHBOARD_URL=https://dashboard.stalla.askpinda.com,COOKIE_DOMAIN=.askpinda.com,NODE_ENV=production,DEMO_CHECKOUT=true,SALES_EMAIL=${SALES_EMAIL:-hello@askpinda.com}"
SECRETS="DATABASE_URL=stalla-database-url:latest"
[ -n "${ANTHROPIC_API_KEY:-}" ] && { printf '%s' "$ANTHROPIC_API_KEY" | gcloud secrets create stalla-anthropic --data-file=- 2>/dev/null || printf '%s' "$ANTHROPIC_API_KEY" | gcloud secrets versions add stalla-anthropic --data-file=-; gcloud secrets add-iam-policy-binding stalla-anthropic --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor >/dev/null; SECRETS="$SECRETS,ANTHROPIC_API_KEY=stalla-anthropic:latest"; }
[ -n "${RESEND_API_KEY:-}" ] && { printf '%s' "$RESEND_API_KEY" | gcloud secrets create stalla-resend --data-file=- 2>/dev/null || printf '%s' "$RESEND_API_KEY" | gcloud secrets versions add stalla-resend --data-file=-; gcloud secrets add-iam-policy-binding stalla-resend --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor >/dev/null; SECRETS="$SECRETS,RESEND_API_KEY=stalla-resend:latest"; ENVV="$ENVV,MAIL_FROM=${MAIL_FROM:-Stalla <hello@askpinda.com>}"; }
gcloud run deploy stalla-api --image "$IMAGE" --region "$REGION" --allow-unauthenticated \
  "${CSQL_RUN[@]}" --set-secrets "$SECRETS" --set-env-vars "$ENVV" \
  --timeout 3600 --min-instances 0 --max-instances 2 --cpu-boost --concurrency 500
API=$(gcloud run services describe stalla-api --region "$REGION" --format='value(status.url)')
# Auto wake and auto sleep for Cloud SQL (also restores its env vars, which --set-env-vars above replaces).
[ -n "${DATABASE_URL:-}" ] || PROJECT_ID="$PROJECT_ID" REGION="$REGION" ./scripts/autosleep.sh

echo "== seed demo data (one-off Cloud Run job)"
gcloud run jobs deploy stalla-seed --image "$IMAGE" --region "$REGION" "${CSQL_JOB[@]}" \
  --set-secrets DATABASE_URL=stalla-database-url:latest --command node --args dist/seed.js --execute-now --wait | tee /tmp/seed.out || echo "seed job failed: check 'gcloud run jobs executions list'"
echo "Copy the pk_test key and event id printed by the seed job into apps/web/.env.production.local, then rerun the two web steps below."

echo "== firebase sites"
printf '{"projects":{"default":"%s"}}\n' "$FIREBASE_PROJECT" > .firebaserc
firebase hosting:sites:create stalla-askpinda --project "$FIREBASE_PROJECT" 2>/dev/null || true
firebase hosting:sites:create stalla-dashboard --project "$FIREBASE_PROJECT" 2>/dev/null || true
echo "VITE_API_URL=$API" > apps/dashboard/.env.production.local
pnpm install --frozen-lockfile
pnpm --filter @stalla/dashboard build
[ -f apps/web/.env.production.local ] || echo "VITE_STALLA_API=$API" > apps/web/.env.production.local
pnpm --filter @stalla/web build
firebase deploy --only hosting --project "$FIREBASE_PROJECT"
echo; echo "LIVE. API: $API"
echo "Next: add custom domains (stalla / dashboard.stalla / api.stalla .askpinda.com) and DNS records, then set VITE_API_URL to https://api.stalla.askpinda.com and redeploy."
