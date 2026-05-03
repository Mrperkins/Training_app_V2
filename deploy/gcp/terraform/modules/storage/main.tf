## VOLT — storage module.
##
## Private GCS bucket for user uploads. Public access prevention is
## enforced; the app mints signed URLs at read time. Versioning is on
## so accidental overwrites are recoverable; objects auto-transition to
## NEARLINE after 365 days to save cost.

terraform {
  required_providers {
    google = { source = "hashicorp/google", version = "~> 5.40" }
  }
}

variable "bucket_name" { type = string }
variable "region"      { type = string }

resource "google_storage_bucket" "uploads" {
  name                        = var.bucket_name
  location                    = var.region
  force_destroy               = false
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning { enabled = true }

  lifecycle_rule {
    condition { age = 365 }
    action {
      type          = "SetStorageClass"
      storage_class = "NEARLINE"
    }
  }
}

output "bucket_name" { value = google_storage_bucket.uploads.name }
