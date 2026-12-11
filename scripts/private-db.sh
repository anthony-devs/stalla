#!/usr/bin/env bash
# One-time change: move Cloud SQL from a public IP to a private one, so a stopped database only costs storage.
# Order is chosen so the app never loses its database:
#   1 backup   2 private network   3 add a private IP (public one stays)   4 rebuild and point the app at it
#   5 check the app answers        6 only then remove the public IP
# Deletes no data. Run from the repo root: ./scripts/private-db.sh
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; INST="${SQL_INSTANCE:-stalla-db}"
cd "$(dirname "$0")/.."; source scripts/lib-net.sh

if [ "$(gcloud sql instances describe "$INST" --project "$P" --format='value(settings.activationPolicy)')" != "ALWAYS" ]; then
  echo "Starting Cloud SQL first (1 to 3 minutes)..."; gcloud sql instances patch "$INST" --project "$P" --activation-policy=ALWAYS --quiet
fi

echo "== 1. Backup"; ./scripts/backup-db.sh

echo "== 2. Private network"; ensure_private_network "$P"

echo "== 3. Private IP for $INST (the database restarts once, about a minute)"
[ -n "$(private_ip "$P" "$INST")" ] || gcloud sql instances patch "$INST" --project "$P" --network="projects/$P/global/networks/default" --quiet
PRIV=$(private_ip "$P" "$INST"); [ -n "$PRIV" ] || { echo "No private IP came back. Nothing else was changed. Send me this output."; exit 1; }
echo "Private IP: $PRIV"

echo "== 4. Point the app at the private IP and deploy the latest code"
OLD=$(gcloud secrets versions access latest --secret=stalla-database-url --project "$P")
PREV=$(gcloud secrets versions list stalla-database-url --project "$P" --filter='state=ENABLED' --sort-by=~createTime --limit 1 --format='value(name.basename())')
case "$OLD" in
  *"@$PRIV:"*) echo "Secret already uses the private IP.";;
  *) PASS=$(printf '%s' "$OLD" | sed -E 's#^postgres(ql)?://[^:]+:([^@]+)@.*#\2#')
     printf '%s' "postgres://stalla:${PASS}@${PRIV}:5432/stalla?sslmode=no-verify" | gcloud secrets versions add stalla-database-url --project "$P" --data-file=-;;
esac
IMAGE="$R-docker.pkg.dev/$P/stalla/api"
gcloud builds submit --project "$P" --config=<(printf 'steps:\n- name: gcr.io/cloud-builders/docker\n  args: ["build","-f","apps/api/Dockerfile","-t","%s","."]\nimages: ["%s"]\n' "$IMAGE" "$IMAGE") .
gcloud run deploy stalla-api --project "$P" --region "$R" --image "$IMAGE" "${RUN_NET[@]}" --min-instances 0 --max-instances 2 --cpu-boost
gcloud run jobs update stalla-seed --project "$P" --region "$R" --image "$IMAGE" "${RUN_NET[@]}" >/dev/null

echo "== 5. Checking the app"
API=$(gcloud run services describe stalla-api --project "$P" --region "$R" --format='value(status.url)')
OK=no
for i in $(seq 1 45); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$API/ready")" = "200" ] && { OK=yes; break; }
  echo "  waiting for the app ($i)..."; sleep 4
done
if [ "$OK" != yes ]; then
  echo "The app did not come up on the private IP. The public IP is still there, so you can undo with:"
  echo "  gcloud secrets versions access $PREV --secret stalla-database-url --project $P | gcloud secrets versions add stalla-database-url --project $P --data-file=-"
  echo "  gcloud run deploy stalla-api --project $P --region $R --image $IMAGE --clear-network --add-cloudsql-instances $P:$R:$INST"
  exit 1
fi
echo "App is up on the private IP."

echo "== 6. Removing the public IP"
[ -z "$(public_ip "$P" "$INST")" ] || gcloud sql instances patch "$INST" --project "$P" --no-assign-ip --quiet
echo
echo "Done. Stop the database now with: ./scripts/demo.sh down"
