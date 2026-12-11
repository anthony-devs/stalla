#!/usr/bin/env bash
# Start and stop the Cloud SQL database so you only pay for it while you demo.
#   ./scripts/demo.sh up        start the database and wait until the app answers
#   ./scripts/demo.sh down      stop the database (storage is still billed, about $1.50 a month)
#   ./scripts/demo.sh status
# Stopping keeps every row of data. It does not delete anything.
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; DB="${SQL_INSTANCE:-stalla-db}"; SVC="${RUN_SERVICE:-stalla-api}"
api() { gcloud run services describe "$SVC" --project "$P" --region "$R" --format='value(status.url)'; }
state() { gcloud sql instances describe "$DB" --project "$P" --format='value(settings.activationPolicy,state)'; }

case "${1:-}" in
  up)
    echo "Starting $DB (about 1 to 3 minutes)..."
    gcloud sql instances patch "$DB" --project "$P" --activation-policy=ALWAYS --quiet
    URL=$(api)
    echo "Waking the app at $URL ..."
    for i in $(seq 1 40); do
      code=$(curl -s -o /dev/null -w '%{http_code}' "$URL/ready" || true)
      if [ "$code" = "200" ]; then
        echo "Ready. Open the dashboard and demo away."
        echo "When you are done, run: ./scripts/demo.sh down"
        exit 0
      fi
      echo "  not ready yet (HTTP $code), waiting..."; sleep 5
    done
    echo "Still not ready after about 3 minutes. Run ./scripts/demo.sh status, then check the Cloud Run logs."
    exit 1;;
  down)
    gcloud sql instances patch "$DB" --project "$P" --activation-policy=NEVER --quiet
    echo "Stopped. Data is kept. Cost is now storage only.";;
  status)
    echo "Database (policy, state): $(state)"
    echo "App health: $(curl -s "$(api)/health" || echo unreachable)";;
  *)
    echo "Usage: ./scripts/demo.sh up | down | status"; exit 2;;
esac
