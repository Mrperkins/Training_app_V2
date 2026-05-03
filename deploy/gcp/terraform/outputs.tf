output "cloud_run_url" {
  description = "Public URL of the Cloud Run service."
  value       = module.cloudrun.service_uri
}

output "cloud_sql_connection_name" {
  description = "Cloud SQL instance connection name (project:region:instance) used by the unix socket path."
  value       = module.cloudsql.instance_connection_name
}

output "artifact_registry_repo" {
  description = "Fully-qualified Artifact Registry repo path."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.images.repository_id}"
}

output "uploads_bucket" {
  description = "GCS bucket name for user uploads."
  value       = module.storage.bucket_name
}

output "run_service_account" {
  description = "Email of the Cloud Run runtime service account."
  value       = module.iam.run_sa_email
}

output "build_service_account" {
  description = "Email of the Cloud Build deployer service account. Grant this to the Cloud Build trigger."
  value       = module.iam.build_sa_email
}

output "vpc_connector" {
  description = "Serverless VPC Access connector resource path."
  value       = module.network.connector_id
}
