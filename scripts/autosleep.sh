#!/usr/bin/env bash
# Turns on auto wake and auto sleep for the demo database. Safe to run again.
#  - the API may start and stop Cloud SQL (Cloud SQL Editor role on its service account)
#  - the API knows which instance it is, and the idle limit (30 minutes)
#  - a Cloud Scheduler job asks the API every 15 minutes whether to stop the database
# Nothing here deletes data. Stopping keeps every row.
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; INST="${SQL_INSTANCE:-stalla-db}"; IDLE="${IDLE_MINUTES:-30}"
SECRET=$(openssl rand -hex 24)

SA=$(gcloud run services describe stalla-api --project "$P" --region "$R" --format='value(spec.template.spec.serviceAccountName)')
[ -n "$SA" ] || SA="$(gcloud projects describe "$P" --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
echo "== Letting $SA start and stop Cloud SQL"
gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:$SA" --role=roles/cloudsql.editor --condition=None >/dev/null

echo "== Telling the API about the database"
gcloud run services update stalla-api --project "$P" --region "$R" \
  --update-env-vars "GCP_PROJECT=$P,SQL_INSTANCE=$INST,IDLE_MINUTES=$IDLE,CRON_SECRET=$SECRET"

echo "== Idle check every 15 minutes"
gcloud services enable cloudscheduler.googleapis.com --project "$P"
API=$(gcloud run services describe stalla-api --project "$P" --region "$R" --format='value(status.url)')
if gcloud scheduler jobs describe stalla-idle-check --project "$P" --location "$R" >/dev/null 2>&1; then
  gcloud scheduler jobs update http stalla-idle-check --project "$P" --location "$R" --schedule "*/15 * * * *" \
    --uri "$API/internal/idle-check" --http-method POST --update-headers "x-stalla-cron=$SECRET"
else
  gcloud scheduler jobs create http stalla-idle-check --project "$P" --location "$R" --schedule "*/15 * * * *" \
    --uri "$API/internal/idle-check" --http-method POST --headers "x-stalla-cron=$SECRET" --attempt-deadline 60s
fi
echo
echo "Done. The database now starts when someone opens the demo and stops after $IDLE idle minutes."
echo "Test the idle check now: gcloud scheduler jobs run stalla-idle-check --project $P --location $R"
