## VOLT — root terraform composition (task #439).
##
## This file just composes the per-concern modules under ./modules/.
## Module breakdown:
##   - modules/network   — VPC, subnet, PSA range, serverless connector
##   - modules/cloudsql  — Postgres 16 instance, app db + user
##   - modules/storage   — private GCS bucket for user uploads
##   - modules/secrets   — Secret Manager refs + DATABASE_URL version
##   - modules/iam       — run + build service accounts and bindings
##   - modules/cloudrun  — Cloud Run v2 service + public invoker IAM
##
## Project-level concerns (API enablement, Artifact Registry repo) live
## in this root file because they don't fit cleanly in any single concern.
##
## Apply per environment:
##   terraform apply -var-file=staging.tfvars
##   terraform apply -var-file=prod.tfvars

terraform {
  required_version = ">= 1.6.0"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.40" }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# ---- API enablement ----------------------------------------------------------
locals {
  required_apis = [
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "secretmanager.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudbuild.googleapis.com",
    "vpcaccess.googleapis.com",
    "compute.googleapis.com",
    "servicenetworking.googleapis.com",
    "storage.googleapis.com",
    "cloudscheduler.googleapis.com",
  ]
}

resource "google_project_service" "apis" {
  for_each           = toset(local.required_apis)
  service            = each.value
  disable_on_destroy = false
}

# ---- Artifact Registry -------------------------------------------------------
resource "google_artifact_registry_repository" "images" {
  depends_on    = [google_project_service.apis]
  location      = var.region
  repository_id = var.ar_repo_name
  format        = "DOCKER"
  description   = "VOLT app container images"
}

# ---- Modules ----------------------------------------------------------------
module "network" {
  source      = "./modules/network"
  name_prefix = var.name_prefix
  region      = var.region
  depends_on  = [google_project_service.apis]
}

module "cloudsql" {
  source                  = "./modules/cloudsql"
  name_prefix             = var.name_prefix
  region                  = var.region
  vpc_id                  = module.network.vpc_id
  psa_dependency          = module.network.psa_dependency
  tier                    = var.db_tier
  availability_type       = var.db_availability_type
  disk_gb                 = var.db_disk_gb
  db_name                 = var.db_name
  db_user                 = var.db_user
}

module "storage" {
  source      = "./modules/storage"
  bucket_name = var.uploads_bucket_name
  region      = var.region
  depends_on  = [google_project_service.apis]
}

module "iam" {
  source      = "./modules/iam"
  name_prefix = var.name_prefix
  project_id  = var.project_id
  bucket_name = module.storage.bucket_name
}

module "secrets" {
  source                   = "./modules/secrets"
  secret_names             = var.secret_names
  db_user                  = var.db_user
  db_password              = module.cloudsql.db_password
  db_name                  = var.db_name
  instance_connection_name = module.cloudsql.instance_connection_name
  depends_on               = [google_project_service.apis]
}

module "cloudrun" {
  source                   = "./modules/cloudrun"
  service_name             = var.service_name
  region                   = var.region
  run_sa_email             = module.iam.run_sa_email
  min_instances            = var.run_min_instances
  max_instances            = var.run_max_instances
  connector_id             = module.network.connector_id
  instance_connection_name = module.cloudsql.instance_connection_name
  bucket_name              = module.storage.bucket_name
  database_url_secret_id   = module.secrets.database_url_secret_id
  database_url_version_id  = module.secrets.database_url_version_id
  bootstrap_image          = var.bootstrap_image
}
