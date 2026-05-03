## VOLT — network module.
##
## Creates the VPC, a regional subnet, the private services access
## peering range Cloud SQL needs for private IP, and the Serverless VPC
## Access connector that Cloud Run uses to reach private resources.

terraform {
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.40" }
  }
}

variable "name_prefix" { type = string }
variable "region"      { type = string }

resource "google_compute_network" "vpc" {
  name                    = "${var.name_prefix}-vpc"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "subnet" {
  name          = "${var.name_prefix}-subnet"
  ip_cidr_range = "10.10.0.0/20"
  region        = var.region
  network       = google_compute_network.vpc.id
}

resource "google_compute_global_address" "private_services_range" {
  name          = "${var.name_prefix}-psa"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = 16
  network       = google_compute_network.vpc.id
}

resource "google_service_networking_connection" "psa" {
  network                 = google_compute_network.vpc.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_services_range.name]
}

resource "google_vpc_access_connector" "connector" {
  name          = "${var.name_prefix}-vpcconn"
  region        = var.region
  network       = google_compute_network.vpc.name
  ip_cidr_range = "10.20.0.0/28"
  min_instances = 2
  max_instances = 4
}

output "vpc_id"          { value = google_compute_network.vpc.id }
output "vpc_name"        { value = google_compute_network.vpc.name }
output "psa_dependency"  { value = google_service_networking_connection.psa.id }
output "connector_id"    { value = google_vpc_access_connector.connector.id }
