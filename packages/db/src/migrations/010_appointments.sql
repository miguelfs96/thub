-- Generic multi-tenant appointments table (meetings, barbershop, restaurant reservations, clinics).
-- Apply ONLY to tenant databases, never to CONTROL_DATABASE_URL.

CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) >= 2),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'rescheduled', 'cancelled', 'completed')),
  notes TEXT,
  cancel_reason TEXT,
  created_by TEXT NOT NULL DEFAULT 'ai' CHECK (created_by IN ('ai', 'human', 'api')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_appointments_active_window
  ON appointments(starts_at, ends_at)
  WHERE status IN ('scheduled', 'rescheduled');

CREATE INDEX IF NOT EXISTS idx_appointments_contact
  ON appointments(contact_id, starts_at DESC);
