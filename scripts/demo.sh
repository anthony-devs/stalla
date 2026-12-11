#!/usr/bin/env bash
# Manual control of the demo database. You don't need this day to day: the API starts Cloud SQL
# when someone opens the demo and stops it after 30 idle minutes (see autosleep.sh).
# Use it to have the demo warm before a client call.
#   ./scripts/demo.sh up        start the database and wait until the app answers (1 to 3 minutes)
#   ./scripts/demo.sh down      stop it now. Every row is kept. Only storage is billed (~$1.70 a month)
#   ./scripts/demo.sh status
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; DB="${SQL_INSTANCE:-stalla-db}"; SVC="${RUN_SERVICE:-stalla-api}"
api() { gcloud run services describe "$SVC" --project "$P" --region "$R" --format='value(status.url)'; }
case "${1:-}" in
  up)
    echo "Starting $DB (1 to 3 minutes)..."
    gcloud sql instances patch "$DB" --project "$P" --activation-policy=ALWAYS --quiet
    URL=$(api); echo "Waking the app at $URL ..."
    for i in $(seq 1 45); do
      code=$(curl -s -o /dev/null -w '%{http_code}' "$URL/ready" || true)
      if [ "$code" = "200" ]; then echo "Ready. Open https://stalla-dashboard.web.app"; echo "It stops by itself after 30 idle minutes."; exit 0; fi
      echo "  not ready yet (HTTP $code), waiting..."; sleep 5
    done
    echo "Still not ready after about 4 minutes. Run ./scripts/demo.sh status, then check the Cloud Run logs."; exit 1;;
  down)
    gcloud sql instances patch "$DB" --project "$P" --activation-policy=NEVER --quiet
    echo "Stopped. Data is kept.";;
  status)
    echo "Database (policy, state): $(gcloud sql instances describe "$DB" --project "$P" --format='value(settings.activationPolicy,state)')"
    echo "App: $(curl -s "$(api)/ready" || echo unreachable)";;
  *) echo "Usage: ./scripts/demo.sh up | down | status"; exit 2;;
esac
