#!/usr/bin/env bash
# Takes a full backup of the Stalla database to a Cloud Storage bucket. Read-only for the database, deletes nothing.
# Run this BEFORE any migration or any deletion. Needs the database running (./scripts/demo.sh up).
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; DB="${SQL_INSTANCE:-stalla-db}"; NAME="${DB_NAME:-stalla}"
BUCKET="gs://${P}-db-backups"
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="$BUCKET/stalla-$STAMP.sql.gz"

gcloud storage buckets describe "$BUCKET" --project "$P" >/dev/null 2>&1 || gcloud storage buckets create "$BUCKET" --project "$P" --location "$R" --uniform-bucket-level-access
SA=$(gcloud sql instances describe "$DB" --project "$P" --format='value(serviceAccountEmailAddress)')
gcloud storage buckets add-iam-policy-binding "$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectAdmin >/dev/null
echo "Exporting $NAME from $DB to $FILE (a minute or two)..."
gcloud sql export sql "$DB" "$FILE" --project "$P" --database="$NAME"
echo "Backup done: $FILE"
gcloud storage ls -l "$BUCKET"
