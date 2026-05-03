## VOLT — secrets module.
##
## Declares Secret Manager secret resources but writes only the
## DATABASE_URL version (built from the Cloud SQL password). All other
## secret values are uploaded out-of-band so they never end up in
## terraform state. See deploy/gcp/RUNBOOK.md phase 4.

terraform {
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.40" }
  }
}

variable "secret_names"             { type = list(string) }
variable "db_user"                  { type = string }
variable "db_password"              {
  type      = string
  sensitive = true
}
variable "db_name"                  { type = string }
variable "instance_connection_name" { type = string }

resource "google_secret_manager_secret" "secrets" {
  for_each  = toset(var.secret_names)
  secret_id = each.value
  replication { auto {} }
}

resource "google_secret_manager_secret" "database_url" {
  secret_id = "DATABASE_URL"
  replication { auto {} }
}

resource "google_secret_manager_secret_version" "database_url" {
  secret      = google_secret_manager_secret.database_url.id
  secret_data = "postgresql://${var.db_user}:${var.db_password}@/${var.db_name}?host=/cloudsql/${var.instance_connection_name}"
}

output "database_url_secret_id"      { value = google_secret_manager_secret.database_url.secret_id }
output "database_url_version_id"     { value = google_secret_manager_secret_version.database_url.id }
