## VOLT — cloudrun module.
##
## Cloud Run v2 service with the bootstrap image (CI replaces it on
## first real deploy). Mounts DATABASE_URL from Secret Manager, points
## at the Cloud SQL unix socket, and uses a TCP startup probe so the
## bootstrap hello image starts cleanly. Public access is granted via
## the allUsers run.invoker binding below — the app handles auth in
## userland (Replit OIDC, Google OAuth, magic links).

terraform {
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.40" }
  }
}

variable "service_name"             { type = string }
variable "region"                   { type = string }
variable "run_sa_email"             { type = string }
variable "min_instances"            { type = number }
variable "max_instances"            { type = number }
variable "connector_id"             { type = string }
variable "instance_connection_name" { type = string }
variable "bucket_name"              { type = string }
variable "database_url_secret_id"   { type = string }
variable "database_url_version_id"  { type = string }
variable "bootstrap_image"          { type = string }
variable "secret_dependency"        {
  description = "Pass any secret-manager IAM resource id to force ordering."
  type        = string
  default     = ""
}

resource "google_cloud_run_v2_service" "app" {
  name     = var.service_name
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = var.run_sa_email

    scaling {
      min_instance_count = var.min_instances
      max_instance_count = var.max_instances
    }

    vpc_access {
      connector = var.connector_id
      egress    = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = var.bootstrap_image
      ports { container_port = 8080 }

      resources {
        limits = {
          cpu    = "2"
          memory = "2Gi"
        }
        # Request billing while prelaunch timers may sleep.
        cpu_idle = var.min_instances == 0
      }

      startup_probe {
        tcp_socket { port = 8080 }
        initial_delay_seconds = 0
        period_seconds        = 5
        failure_threshold     = 30
        timeout_seconds       = 3
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "CLOUD_SQL_INSTANCE_CONNECTION_NAME"
        value = var.instance_connection_name
      }
      env {
        name  = "GCS_BUCKET"
        value = var.bucket_name
      }
      env {
        name  = "OBJECT_STORAGE_DRIVER"
        value = "gcs"
      }
      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = var.database_url_secret_id
            version = "latest"
          }
        }
      }
    }

    annotations = {
      "run.googleapis.com/cloudsql-instances" = var.instance_connection_name
    }
  }

  traffic {
    percent = 100
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      template[0].containers[0].env,
      template[0].containers[0].startup_probe,
      template[0].containers[0].liveness_probe,
      client,
      client_version,
    ]
  }

  depends_on = [var.database_url_version_id]
}

resource "google_cloud_run_v2_service_iam_member" "public_invoker" {
  project  = google_cloud_run_v2_service.app.project
  location = google_cloud_run_v2_service.app.location
  name     = google_cloud_run_v2_service.app.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "service_uri"  { value = google_cloud_run_v2_service.app.uri }
output "service_name" { value = google_cloud_run_v2_service.app.name }
