mock_provider "supabase" {}

variables {
  origin      = "https://mint.example.com"
  project_ref = "abcdefghijklmnopqrst"
}

run "existing_project" {
  command = plan
  assert {
    condition     = output.supabase_url == "https://abcdefghijklmnopqrst.supabase.co"
    error_message = "An existing project must not be created or have its password managed."
  }
  assert {
    condition     = supabase_settings.mint.ssl_enforcement && jsondecode(supabase_settings.mint.auth).disable_signup && jsondecode(supabase_settings.mint.auth).site_url == var.origin
    error_message = "The owner-only Auth policy and database TLS are required."
  }
}

run "missing_project" {
  command = plan
  variables {
    project_ref = ""
  }
  expect_failures = [var.project_ref]
}

run "reject_url_as_reference" {
  command = plan
  variables {
    project_ref = "https://example.supabase.co"
  }
  expect_failures = [var.project_ref]
}

run "reject_http" {
  command = plan
  variables {
    origin = "http://mint.example.com"
  }
  expect_failures = [var.origin]
}
