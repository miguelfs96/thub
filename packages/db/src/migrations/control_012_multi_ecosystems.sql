-- ============================================================================
-- OmniHub Platform - Control Migration 012: Multi-Ecosystem Segment Profiles
-- Apply ONLY to CONTROL_DATABASE_URL, never to a tenant database.
-- ============================================================================

ALTER TABLE tenants
  DROP CONSTRAINT IF EXISTS tenants_segment_profile_check;

ALTER TABLE tenants
  ADD CONSTRAINT tenants_segment_profile_check
  CHECK (
    segment_profile IN (
      'generic',
      'laboratory',
      'clinic',
      'barbershop',
      'restaurant',
      'tech_services',
      'retail'
    )
  );
