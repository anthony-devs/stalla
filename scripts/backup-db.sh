#!/usr/bin/env bash
# Full backup of the Stalla database to ./backups and to a Cloud Storage bucket. Deletes nothing.
# Works for Cloud SQL (needs it running) and for Neon (needs: brew install libpq && brew link --force libpq).
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; DB="${SQL_INSTANCE:-stalla-db}"; NAME="${DB_NAME:-stalla}"
BUCKET="gs://${P}-db-backups"; STAMP=$(date +%Y%m%d-%H%M%S)
cd "$(dirname "$0")/.."
gcloud storage buckets describe "$BUCKET" --project "$P" >/dev/null 2>&1 || gcloud storage buckets create "$BUCKET" --project "$P" --location "$R" --uniform-bucket-level-access
URL=$(gcloud secrets versions access latest --secret=stalla-database-url --project "$P")
case "$URL" in
  *"/cloudsql/"*)
    SA=$(gcloud sql instances describe "$DB" --project "$P" --format='value(serviceAccountEmailAddress)')
    gcloud storage buckets add-iam-policy-binding "$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectAdmin >/dev/null
    echo "Exporting Cloud SQL $DB to $BUCKET (a minute or two)..."
    gcloud sql export sql "$DB" "$BUCKET/stalla-$STAMP.sql.gz" --project "$P" --database="$NAME";;
  *)
    mkdir -p backups; FILE="backups/stalla-$STAMP.dump"
    echo "Dumping the Neon database to $FILE ..."
    pg_dump -Fc --no-owner --no-acl "$URL" -f "$FILE"
    gcloud storage cp "$FILE" "$BUCKET/";;
esac
echo "Backup done."; gcloud storage ls -l "$BUCKET" | tail -5
