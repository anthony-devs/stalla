# Shared by launch.sh and private-db.sh. Gives Cloud SQL a private address inside the project's
# default network, so it needs no public IP (a public IP is billed even while the database is stopped).
ensure_private_network() {
  local P="$1"
  gcloud services enable compute.googleapis.com servicenetworking.googleapis.com --project "$P"
  gcloud compute networks describe default --project "$P" >/dev/null 2>&1 || gcloud compute networks create default --project "$P" --subnet-mode=auto
  gcloud compute addresses describe stalla-sql-range --global --project "$P" >/dev/null 2>&1 || \
    gcloud compute addresses create stalla-sql-range --global --project "$P" --purpose=VPC_PEERING --prefix-length=24 --network=default
  gcloud services vpc-peerings connect --project "$P" --service=servicenetworking.googleapis.com --ranges=stalla-sql-range --network=default 2>/dev/null || \
    gcloud services vpc-peerings update --project "$P" --service=servicenetworking.googleapis.com --ranges=stalla-sql-range --network=default --force
}
private_ip() { # project instance
  gcloud sql instances describe "$2" --project "$1" --flatten=ipAddresses --format='value(ipAddresses.type,ipAddresses.ipAddress)' | awk '$1=="PRIVATE"{print $2}'
}
public_ip() {
  gcloud sql instances describe "$2" --project "$1" --flatten=ipAddresses --format='value(ipAddresses.type,ipAddresses.ipAddress)' | awk '$1=="PRIMARY"{print $2}'
}
# Cloud Run reaches the private address over Direct VPC egress (no connector to pay for).
# The URL uses sslmode=no-verify: encrypted, and works whether or not the instance requires SSL.
RUN_NET=(--network default --subnet default --vpc-egress private-ranges-only --clear-cloudsql-instances)
