#!/usr/bin/env bash
# Read-only. Lists everything in the Stalla project that can cost money, with a rough monthly figure.
# Usage: ./scripts/cost-audit.sh        (PROJECT_ID and REGION can be overridden)
set -uo pipefail
P="${PROJECT_ID:-stalla-55cdc}"; R="${REGION:-europe-west1}"
HOURS=730; SECS=2628000
total=0
add() { total=$(awk -v a="$total" -v b="$1" 'BEGIN{printf "%.2f", a+b}'); }
row() { printf "  %-34s %-44s %s\n" "$1" "$2" "$3"; }
echo "Project $P, region $R. Figures are rough estimates (Europe, on-demand prices), not your bill."
echo

echo "Cloud Run services"
while IFS='|' read -r name minscale maxscale cpu mem; do
  [ -z "$name" ] && continue
  minscale=${minscale:-0}; cpu=${cpu:-1}; mem=${mem:-512Mi}
  vcpu=$(awk -v c="$cpu" 'BEGIN{ if (c ~ /m$/) {sub(/m$/,"",c); print c/1000} else print c }')
  gib=$(awk -v m="$mem" 'BEGIN{ if (m ~ /Gi$/) {sub(/Gi$/,"",m); print m} else if (m ~ /Mi$/) {sub(/Mi$/,"",m); print m/1024} else print 0.5 }')
  # Idle instances kept warm are billed at the lower "idle" rate, roughly $0.0000025 per vCPU-second and GiB-second.
  cost=$(awk -v n="$minscale" -v v="$vcpu" -v g="$gib" -v s="$SECS" 'BEGIN{printf "%.2f", n*(v+g)*0.0000025*s}')
  row "$name" "min=$minscale max=${maxscale:-default} cpu=$vcpu mem=${gib}GiB" "~\$$cost/mo (when idle; request time is extra, usually cents)"
  add "$cost"
done < <(gcloud run services list --project "$P" --region "$R" --format='csv[no-heading,separator="|"](metadata.name,spec.template.metadata.annotations["autoscaling.knative.dev/minScale"],spec.template.metadata.annotations["autoscaling.knative.dev/maxScale"],spec.template.spec.containers[0].resources.limits.cpu,spec.template.spec.containers[0].resources.limits.memory)' 2>/dev/null)
echo "Cloud Run jobs (cost only while running)"
gcloud run jobs list --project "$P" --region "$R" --format='value(metadata.name)' 2>/dev/null | sed 's/^/  /'

echo; echo "Cloud SQL instances"
while IFS='|' read -r name tier policy disk state; do
  [ -z "$name" ] && continue
  case "$tier" in db-f1-micro) base=7.80;; db-g1-small) base=25.50;; *) base=0;; esac
  [ "$policy" = "NEVER" ] && base=0
  store=$(awk -v d="${disk:-10}" 'BEGIN{printf "%.2f", d*0.17}')
  row "$name" "$tier, policy=$policy, state=$state, disk=${disk}GB" "~\$$base compute + ~\$$store storage"
  [ "$base" = "0" ] && [ "$policy" != "NEVER" ] && echo "    (tier price unknown to this script: check the console)"
  add "$base"; add "$store"
done < <(gcloud sql instances list --project "$P" --format='csv[no-heading,separator="|"](name,settings.tier,settings.activationPolicy,settings.dataDiskSizeGb,state)' 2>/dev/null)

echo; echo "Artifact Registry"
while IFS='|' read -r name bytes; do
  [ -z "$name" ] && continue
  gb=$(awk -v b="${bytes:-0}" 'BEGIN{printf "%.2f", b/1073741824}')
  cost=$(awk -v g="$gb" 'BEGIN{c=(g-0.5)*0.10; if (c<0) c=0; printf "%.2f", c}')
  row "${name##*/}" "${gb} GB" "~\$$cost/mo (first 0.5 GB free)"
  add "$cost"
done < <(gcloud artifacts repositories list --project "$P" --format='csv[no-heading,separator="|"](name,sizeBytes)' 2>/dev/null)

echo; echo "Cloud Scheduler jobs (3 per account are free; others about \$0.10 each)"
gcloud scheduler jobs list --project "$P" --location "$R" --format='value(name.basename(),schedule,state)' 2>/dev/null | sed 's/^/  /'

echo; echo "Storage buckets"
for b in $(gcloud storage buckets list --project "$P" --format='value(name)' 2>/dev/null); do
  bytes=$(gcloud storage du -s "gs://$b" 2>/dev/null | awk '{print $1}')
  gb=$(awk -v b="${bytes:-0}" 'BEGIN{printf "%.3f", b/1073741824}')
  cost=$(awk -v g="$gb" 'BEGIN{printf "%.2f", g*0.026}')
  row "$b" "${gb} GB" "~\$$cost/mo"
  add "$cost"
done

echo; echo "Virtual machines"
gcloud compute instances list --project "$P" --format='value(name,zone.basename(),machineType.basename(),status)' 2>/dev/null | sed 's/^/  /'
echo "  (none listed means none found, or the Compute API is off)"

echo; echo "Secrets (6 active versions free, then about \$0.06 each)"
gcloud secrets list --project "$P" --format='value(name.basename())' 2>/dev/null | sed 's/^/  /'

echo; echo "Rough total of the items above: ~\$$total per month"
