## VOLT — cloudsql module.
##
## Postgres 16 instance with private IP, automatic backups + PITR, and
## an application database + user. Generates the user's password and
## emits it (sensitive) so the secrets module can build DATABASE_URL.

terraform {
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.40" }
  }
}

variable "name_prefix"        { type = string }
variable "region"             { type = string }
variable "vpc_id"             { type = string }
variable "psa_dependency"     { type = string }
variable "tier"               { type = string }
variable "availability_type"  { type = string }
variable "disk_gb"            { type = number }
variable "db_name"            { type = string }
variable "db_user"            { type = string }

resource "google_sql_database_instance" "pg" {
  depends_on          = [var.psa_dependency]
  name                = "${var.name_prefix}-pg"
  region              = var.region
  database_version    = "POSTGRES_16"
  deletion_protection = true

  settings {
    tier              = var.tier
    availability_type = var.availability_type
    disk_type         = "PD_SSD"
    disk_size         = var.disk_gb
    disk_autoresize   = true

    backup_configuration {
      enabled                        = true
      start_time                     = "07:00"
      point_in_time_recovery_enabled = true
      backup_retention_settings { retained_backups = 14 }
    }

    ip_configuration {
      ipv4_enabled    = false
      private_network = var.vpc_id
    }

    insights_config {
      query_insights_enabled  = true
      record_application_tags = false
      record_client_address   = false
    }
  }
}

resource "google_sql_database" "app" {
  name     = var.db_name
  instance = google_sql_database_instance.pg.name
}

resource "random_password" "app_db_password" {
  length  = 32
  special = false
}

resource "google_sql_user" "app" {
  name     = var.db_user
  instance = google_sql_database_instance.pg.name
  password = random_password.app_db_password.result
}

output "instance_connection_name" { value = google_sql_database_instance.pg.connection_name }
output "instance_name"            { value = google_sql_database_instance.pg.name }
output "db_password"               {
  value     = random_password.app_db_password.result
  sensitive = true
}
