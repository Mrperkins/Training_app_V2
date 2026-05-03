## VOLT — iam module.
##
## Two service accounts:
##   - run SA   → Cloud Run runtime. Read secrets, talk to Cloud SQL,
##                read/write the uploads bucket.
##   - build SA → Cloud Build deployer. Push images, deploy Cloud Run,
##                act as the run SA, read secrets (for migrations).

terraform {
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.40" }
  }
}

variable "name_prefix"  { type = string }
variable "project_id"   { type = string }
variable "bucket_name"  { type = string }

resource "google_service_account" "run" {
  account_id   = "${var.name_prefix}-run"
  display_name = "Cloud Run runtime SA for ${var.name_prefix}"
}

resource "google_service_account" "build" {
  account_id   = "${var.name_prefix}-build"
  display_name = "Cloud Build deployer SA for ${var.name_prefix}"
}

resource "google_project_iam_member" "run_secret_accessor" {
  project = var.project_id
  role    = "roles/secretmanager.secretAccessor"
  member  = "serviceAccount:${google_service_account.run.email}"
}

resource "google_project_iam_member" "run_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.run.email}"
}

resource "google_storage_bucket_iam_member" "run_bucket_object_admin" {
  bucket = var.bucket_name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.run.email}"
}

resource "google_project_iam_member" "build_run_admin" {
  project = var.project_id
  role    = "roles/run.admin"
  member  = "serviceAccount:${google_service_account.build.email}"
}

resource "google_project_iam_member" "build_ar_writer" {
  project = var.project_id
  role    = "roles/artifactregistry.writer"
  member  = "serviceAccount:${google_service_account.build.email}"
}

resource "google_project_iam_member" "build_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.build.email}"
}

resource "google_project_iam_member" "build_secret_accessor" {
  project = var.project_id
  role    = "roles/secretmanager.secretAccessor"
  member  = "serviceAccount:${google_service_account.build.email}"
}

resource "google_service_account_iam_member" "build_act_as_run" {
  service_account_id = google_service_account.run.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.build.email}"
}

output "run_sa_email"   { value = google_service_account.run.email }
output "run_sa_name"    { value = google_service_account.run.name }
output "build_sa_email" { value = google_service_account.build.email }
