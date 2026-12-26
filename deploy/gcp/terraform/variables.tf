variable "project_id" {
  description = "GCP project ID."
  type        = string
}

variable "region" {
  description = "GCP region for Cloud Run, Cloud SQL, Artifact Registry, GCS bucket."
  type        = string
  default     = "us-central1"
}

variable "name_prefix" {
  description = "Short prefix for naming derived resources (vpc, sa, sql instance, etc)."
  type        = string
  default     = "volt"
}

variable "service_name" {
  description = "Cloud Run service name."
  type        = string
  default     = "strength-metrics"
}

variable "ar_repo_name" {
  description = "Artifact Registry Docker repo name."
  type        = string
  default     = "volt-images"
}

variable "uploads_bucket_name" {
  description = "Globally unique GCS bucket name for user uploads. Must be globally unique."
  type        = string
}

# ---- Cloud SQL --------------------------------------------------------------
variable "db_tier" {
  description = "Cloud SQL machine tier. db-custom-2-7680 ≈ 2 vCPU / 7.5 GB RAM. Bump for prod."
  type        = string
  default     = "db-custom-2-7680"
}

variable "db_availability_type" {
  description = "REGIONAL = HA failover, ZONAL = single zone (cheaper). Use REGIONAL for prod."
  type        = string
  default     = "ZONAL"
}

variable "db_disk_gb" {
  description = "Cloud SQL data disk size (GB). Auto-resizes upward but never down."
  type        = number
  default     = 20
}

variable "db_name" {
  description = "Application database name inside the Cloud SQL instance."
  type        = string
  default     = "volt"
}

variable "db_user" {
  description = "Application database user name (terraform creates and rotates the password)."
  type        = string
  default     = "volt_app"
}

# ---- Cloud Run --------------------------------------------------------------
variable "run_min_instances" {
  description = "Minimum instances. Zero uses request billing. A positive floor enables background CPU."
  type        = number
  default     = 0
}

variable "run_max_instances" {
  description = "Revision scaling limit, not a dollar cap."
  type        = number
  default     = 2
}

variable "bootstrap_image" {
  description = "Image used for the initial terraform-managed Cloud Run revision before CI takes over."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

# ---- Secret Manager ---------------------------------------------------------
variable "secret_names" {
  description = "Secret IDs to create in Secret Manager. Values are uploaded by the operator out-of-band."
  type        = list(string)
  default = [
    "SESSION_SECRET",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "RESEND_API_KEY",
    "MAGIC_LINK_SECRET",
    "AFFILIATE_TAX_ENCRYPTION_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "WHOOP_CLIENT_ID",
    "WHOOP_CLIENT_SECRET",
    "GARMIN_CLIENT_ID",
    "GARMIN_CLIENT_SECRET",
    "OURA_CLIENT_ID",
    "OURA_CLIENT_SECRET",
    # Task #454 — Withings, Strava, Fitbit. Each provider's OAuth is
    # only marked "configured" by server/wearables-service.ts when both
    # the ID and the SECRET are present in the running container, so
    # creating one without the other silently disables the integration.
    "WITHINGS_CLIENT_ID",
    "WITHINGS_CLIENT_SECRET",
    "STRAVA_CLIENT_ID",
    "STRAVA_CLIENT_SECRET",
    "FITBIT_CLIENT_ID",
    "FITBIT_CLIENT_SECRET",
    "RAPIDAPI_KEY",
    "WGER_API_KEY",
  ]
}
