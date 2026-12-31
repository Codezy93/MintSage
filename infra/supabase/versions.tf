terraform {
  required_version = ">= 1.14.8, < 2.0.0"

  required_providers {
    supabase = {
      source  = "supabase/supabase"
      version = "1.13.0"
    }
  }
}

provider "supabase" {}
