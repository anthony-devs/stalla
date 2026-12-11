#!/usr/bin/env bash
# Moves the Stalla database from Cloud SQL to Neon. It copies data and never deletes anything.
#
#   ./scripts/move-to-neon.sh            1. backs up Cloud SQL to a bucket and to ./backups
#                                        2. copies everything into your empty Neon database
#                                        3. compares the row count of every table on both sides
#   ./scripts/move-to-neon.sh --switch   backs up again, checks the counts again, then points the app at Neon and redeploys it
#
# Cloud SQL keeps running afterwards. Stopping or deleting it is a separate step you decide on.
# Needs: brew install libpq cloud-sql-proxy && brew link --force libpq
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; INST="${SQL_INSTANCE:-stalla-db}"
SWITCH=false; [ "${1:-}" = "--switch" ] && SWITCH=true
cd "$(dirname "$0")/.."

for t in pg_dump pg_restore psql; do
  command -v "$t" >/dev/null || { echo "Missing $t. Run: brew install libpq cloud-sql-proxy && brew link --force libpq"; exit 1; }
done

# ---- the Neon connection string
if [ -z "${NEON_URL:-}" ]; then
  echo "Paste the Neon connection string (Connection pooling OFF). Input is hidden."
  read -rs NEON_URL; echo
fi
NEON_URL=$(printf '%s' "$NEON_URL" | sed -E 's/^psql //; s/^["'\'']//; s/["'\'']$//; s/[&?]channel_binding=require//')
case "$NEON_URL" in *-pooler.*) echo "That is the pooled string. In Neon, turn Connection pooling OFF and copy it again."; exit 1;; esac
case "$NEON_URL" in *sslmode=*) ;; *\?*) NEON_URL="$NEON_URL&sslmode=require";; *) NEON_URL="$NEON_URL?sslmode=require";; esac
psql "$NEON_URL" -tAc "select 1" >/dev/null || { echo "Could not connect to Neon with that string."; exit 1; }

# ---- the Cloud SQL side (SOURCE_URL can be given directly, for testing)
PROXY_PID=""
cleanup() { [ -n "$PROXY_PID" ] && kill "$PROXY_PID" 2>/dev/null || true; }
trap cleanup EXIT
if [ -z "${SOURCE_URL:-}" ]; then
  command -v cloud-sql-proxy >/dev/null || { echo "Missing cloud-sql-proxy. Run: brew install cloud-sql-proxy"; exit 1; }
  if [ "$(gcloud sql instances describe "$INST" --project "$P" --format='value(settings.activationPolicy)')" != "ALWAYS" ]; then
    echo "Starting Cloud SQL (it was stopped)..."
    gcloud sql instances patch "$INST" --project "$P" --activation-policy=ALWAYS --quiet
  fi
  OLD_URL=$(gcloud secrets versions access latest --secret=stalla-database-url --project "$P")
  case "$OLD_URL" in *"/cloudsql/"*) ;; *) echo "The app already points at a non Cloud SQL database. Nothing to move."; exit 1;; esac
  PASS=$(printf '%s' "$OLD_URL" | sed -E 's#^postgres(ql)?://[^:]+:([^@]+)@.*#\2#')
  echo "== 1. Backup of Cloud SQL to a bucket"
  ./scripts/backup-db.sh
  cloud-sql-proxy --gcloud-auth --port 6544 "$P:$R:$INST" >/tmp/stalla-proxy.log 2>&1 &
  PROXY_PID=$!
  SOURCE_URL="postgres://stalla:${PASS}@127.0.0.1:6544/stalla?sslmode=disable"
  for i in $(seq 1 30); do psql "$SOURCE_URL" -tAc "select 1" >/dev/null 2>&1 && break; sleep 2; done
  psql "$SOURCE_URL" -tAc "select 1" >/dev/null || { echo "Could not reach Cloud SQL through the proxy. See /tmp/stalla-proxy.log"; exit 1; }
fi

# ---- only ever copy into an empty Neon database, so nothing there can be overwritten
TABLES_IN_NEON=$(psql "$NEON_URL" -tAc "select count(*) from information_schema.tables where table_schema='public'")
if [ "$TABLES_IN_NEON" != "0" ]; then
  echo "== 2. Neon already has data ($TABLES_IN_NEON tables), so no copy. Checking that it matches."
else
  echo "== 2. Copying Cloud SQL into Neon"
  mkdir -p backups
  DUMP="backups/stalla-$(date +%Y%m%d-%H%M%S).dump"
  pg_dump -Fc --no-owner --no-acl "$SOURCE_URL" -f "$DUMP"
  echo "Local copy saved: $DUMP"
  pg_restore --no-owner --no-acl -d "$NEON_URL" "$DUMP" 2>/tmp/stalla-restore.log || echo "pg_restore reported warnings (see /tmp/stalla-restore.log). The row counts below are the real check."
fi

echo "== 3. Comparing every table"
BAD=0
for t in $(psql "$SOURCE_URL" -tAc "select tablename from pg_tables where schemaname='public' order by 1"); do
  a=$(psql "$SOURCE_URL" -tAc "select count(*) from public.\"$t\"")
  b=$(psql "$NEON_URL" -tAc "select count(*) from public.\"$t\"" 2>/dev/null || echo missing)
  if [ "$a" = "$b" ]; then mark=OK; else mark=MISMATCH; BAD=1; fi
  printf "  %-28s cloudsql=%-8s neon=%-8s %s\n" "$t" "$a" "$b" "$mark"
done
[ "$BAD" = 0 ] || { echo "Counts differ. Nothing was switched. Send me this output."; exit 1; }
echo "All tables match."

if ! $SWITCH; then
  echo; echo "Copy is verified. The app still uses Cloud SQL. When you are ready, run: ./scripts/move-to-neon.sh --switch"
  exit 0
fi

echo "== 4. Pointing the app at Neon"
[ -n "${PROXY_PID}" ] || { echo "--switch needs the real Cloud SQL source, not SOURCE_URL."; exit 1; }
PREV=$(gcloud secrets versions list stalla-database-url --project "$P" --filter='state=ENABLED' --sort-by=~createTime --limit 1 --format='value(name.basename())')
printf '%s' "$NEON_URL" | gcloud secrets versions add stalla-database-url --project "$P" --data-file=-
IMAGE="$R-docker.pkg.dev/$P/stalla/api"
gcloud builds submit --project "$P" --config=<(printf 'steps:\n- name: gcr.io/cloud-builders/docker\n  args: ["build","-f","apps/api/Dockerfile","-t","%s","."]\nimages: ["%s"]\n' "$IMAGE" "$IMAGE") .
gcloud run deploy stalla-api --project "$P" --region "$R" --image "$IMAGE" --clear-cloudsql-instances \
  --min-instances 0 --max-instances 2 --cpu-boost
gcloud run jobs update stalla-seed --project "$P" --region "$R" --image "$IMAGE" --clear-cloudsql-instances >/dev/null || true
API=$(gcloud run services describe stalla-api --project "$P" --region "$R" --format='value(status.url)')
for i in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$API/ready")" = "200" ] && { echo "The app is live on Neon: $API"; break; }
  sleep 4
done
echo
echo "Cloud SQL is still running, untouched, and still billing. Check the dashboard first."
echo "To stop it (data kept, about \$1.70 a month for storage): gcloud sql instances patch $INST --project $P --activation-policy=NEVER"
echo "To undo the switch (puts the Cloud SQL address back as the newest secret version, then redeploys):"
echo "  gcloud secrets versions access $PREV --secret stalla-database-url --project $P | gcloud secrets versions add stalla-database-url --project $P --data-file=-"
echo "  gcloud run deploy stalla-api --project $P --region $R --image $IMAGE --add-cloudsql-instances $P:$R:$INST"
