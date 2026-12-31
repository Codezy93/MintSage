variable "project_ref" {
  type = string

  validation {
    condition     = can(regex("^[a-z0-9]{20}$", var.project_ref))
    error_message = "Provide the 20-character reference of the dedicated Supabase project."
  }
}

variable "origin" {
  type = string

  validation {
    condition     = can(regex("^https://[a-z0-9.-]+[.][a-z]{2,}$", var.origin))
    error_message = "MINTSAGE_ORIGIN must be the production HTTPS origin with no path or trailing slash."
  }
}

resource "supabase_settings" "mint" {
  project_ref     = var.project_ref
  ssl_enforcement = true
  auth = jsonencode({
    site_url                         = var.origin
    disable_signup                   = true
    external_anonymous_users_enabled = false
    external_phone_enabled           = false
    external_email_enabled           = true
  })

  lifecycle {
    prevent_destroy = true
  }
}

output "project_ref" {
  value = var.project_ref
}

output "supabase_url" {
  value = "https://${var.project_ref}.supabase.co"
}
