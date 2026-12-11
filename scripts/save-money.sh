#!/usr/bin/env bash
# Cuts the idle cost of the Stalla demo. Safe to run more than once. It never touches the database.
#   1. Cloud Run: scale to zero, startup CPU boost, at most 2 instances
#   2. Artifact Registry: keep only the 3 newest image versions (images only, no data)
#   3. Cloud Build source bucket: delete uploaded source archives after 7 days
#   4. A $5 per month budget alert for this project
set -euo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"; BUDGET="${BUDGET:-5}"

echo "== 1. Cloud Run: min 0, max 2, startup CPU boost"
gcloud run services update stalla-api --project "$P" --region "$R" --min-instances 0 --max-instances 2 --cpu-boost

echo "== 2. Artifact Registry: keep the 3 newest versions"
tmp=$(mktemp)
cat > "$tmp" <<'JSON'
[
  {"name": "keep-newest-3", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 3}},
  {"name": "delete-the-rest", "action": {"type": "Delete"}, "condition": {"tagState": "any"}}
]
JSON
gcloud artifacts repositories set-cleanup-policies stalla --project "$P" --location "$R" --policy="$tmp"
rm -f "$tmp"

echo "== 3. Cloud Build source bucket: delete archives older than 7 days"
if gcloud storage buckets describe "gs://${P}_cloudbuild" --project "$P" >/dev/null 2>&1; then
  lc=$(mktemp)
  echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":7}}]}' > "$lc"
  gcloud storage buckets update "gs://${P}_cloudbuild" --project "$P" --lifecycle-file="$lc"
  rm -f "$lc"
else
  echo "no build bucket found, skipping"
fi

echo "== 4. Budget alert: ${BUDGET} per month"
gcloud services enable billingbudgets.googleapis.com --project "$P"
ACCT=$(gcloud billing projects describe "$P" --format='value(billingAccountName)' | sed 's#billingAccounts/##')
NUM=$(gcloud projects describe "$P" --format='value(projectNumber)')
if gcloud billing budgets list --billing-account="$ACCT" --format='value(displayName)' 2>/dev/null | grep -qx "stalla-monthly-${BUDGET}"; then
  echo "budget already exists, skipping"
else
  gcloud billing budgets create --billing-account="$ACCT" --display-name="stalla-monthly-${BUDGET}" \
    --budget-amount="${BUDGET}" --calendar-period=month --filter-projects="projects/${NUM}" \
    --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 \
    || echo "Could not create the budget (needs Billing Account Administrator). Create it in the console under Billing, Budgets and alerts."
fi
echo
echo "Done. The database is unchanged. See ./scripts/demo.sh for starting and stopping it."
