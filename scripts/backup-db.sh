#!/usr/bin/env bash
# Full backup of the Stalla database to a Cloud Storage bucket. Deletes nothing. Needs the database running.
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; DB="${SQL_INSTANCE:-stalla-db}"; NAME="${DB_NAME:-stalla}"
BUCKET="gs://${P}-db-backups"; FILE="$BUCKET/stalla-$(date +%Y%m%d-%H%M%S).sql.gz"
gcloud storage buckets describe "$BUCKET" --project "$P" >/dev/null 2>&1 || gcloud storage buckets create "$BUCKET" --project "$P" --location "$R" --uniform-bucket-level-access
SA=$(gcloud sql instances describe "$DB" --project "$P" --format='value(serviceAccountEmailAddress)')
gcloud storage buckets add-iam-policy-binding "$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectAdmin >/dev/null
echo "Exporting $NAME from $DB to $FILE (a minute or two)..."
gcloud sql export sql "$DB" "$FILE" --project "$P" --database="$NAME"
echo "Backup done."; gcloud storage ls -l "$BUCKET" | tail -5
