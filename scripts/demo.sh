#!/usr/bin/env bash
# Get the demo ready before you show a client.
#   ./scripts/demo.sh up        wakes the app (and starts Cloud SQL first, if the app still uses it)
#   ./scripts/demo.sh down      stops Cloud SQL if the app uses it. On Neon there is nothing to stop.
#   ./scripts/demo.sh status
# Nothing here deletes data.
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; DB="${SQL_INSTANCE:-stalla-db}"; SVC="${RUN_SERVICE:-stalla-api}"
api() { gcloud run services describe "$SVC" --project "$P" --region "$R" --format='value(status.url)'; }
on_cloudsql() { gcloud secrets versions access latest --secret=stalla-database-url --project "$P" | grep -q "/cloudsql/"; }

case "${1:-}" in
  up)
    if on_cloudsql; then
      echo "Starting Cloud SQL $DB (about 1 to 3 minutes)..."
      gcloud sql instances patch "$DB" --project "$P" --activation-policy=ALWAYS --quiet
    fi
    URL=$(api); echo "Waking the app at $URL ..."
    for i in $(seq 1 40); do
      code=$(curl -s -o /dev/null -w '%{http_code}' "$URL/ready" || true)
      if [ "$code" = "200" ]; then echo "Ready. Open https://stalla-dashboard.web.app and demo away."; exit 0; fi
      echo "  not ready yet (HTTP $code), waiting..."; sleep 5
    done
    echo "Still not ready after about 3 minutes. Run ./scripts/demo.sh status, then check the Cloud Run logs."; exit 1;;
  down)
    if on_cloudsql; then
      gcloud sql instances patch "$DB" --project "$P" --activation-policy=NEVER --quiet
      echo "Cloud SQL stopped. Data is kept. Cost is now storage only."
    else
      echo "The app is on Neon. It sleeps by itself after 5 idle minutes, nothing to stop."
    fi;;
  status)
    if on_cloudsql; then echo "Database: Cloud SQL ($(gcloud sql instances describe "$DB" --project "$P" --format='value(settings.activationPolicy,state)'))"
    else echo "Database: Neon (wakes on demand)"; fi
    echo "App: $(curl -s "$(api)/ready" || echo unreachable)";;
  *) echo "Usage: ./scripts/demo.sh up | down | status"; exit 2;;
esac
