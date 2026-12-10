-- VERITECH Forensic Platform Schema (Cases, Evidence, Entities + Storage RLS)
-- Apply via: npx -y @insforge/cli db migrations up --all

-- 1. Cases Table
CREATE TABLE IF NOT EXISTS public.cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  case_name TEXT NOT NULL,
  case_number TEXT,
  investigator TEXT NOT NULL,
  case_type TEXT NOT NULL DEFAULT 'Other',
  status TEXT NOT NULL DEFAULT 'Open',
  priority TEXT NOT NULL DEFAULT 'medium',
  classification TEXT DEFAULT 'Restricted - Level 2',
  description TEXT,
  date_opened DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Evidence Table
CREATE TABLE IF NOT EXISTS public.evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  file_type TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  storage_url TEXT NOT NULL,
  sha256_hash TEXT,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Processing', 'Analyzed', 'Failed')),
  parsed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Entities Table (prepared for Phase 4-5)
CREATE TABLE IF NOT EXISTS public.entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  evidence_id UUID REFERENCES public.evidence(id) ON DELETE SET NULL,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  value TEXT NOT NULL,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cases_user_id ON public.cases(user_id);
CREATE INDEX IF NOT EXISTS idx_evidence_case_id ON public.evidence(case_id);
CREATE INDEX IF NOT EXISTS idx_evidence_user_id ON public.evidence(user_id);
CREATE INDEX IF NOT EXISTS idx_entities_case_id ON public.entities(case_id);
CREATE INDEX IF NOT EXISTS idx_entities_evidence_id ON public.entities(evidence_id);

-- Updated-at Triggers
DROP TRIGGER IF EXISTS cases_updated_at ON public.cases;
CREATE TRIGGER cases_updated_at
  BEFORE UPDATE ON public.cases
  FOR EACH ROW
  EXECUTE FUNCTION system.update_updated_at();

DROP TRIGGER IF EXISTS evidence_updated_at ON public.evidence;
CREATE TRIGGER evidence_updated_at
  BEFORE UPDATE ON public.evidence
  FOR EACH ROW
  EXECUTE FUNCTION system.update_updated_at();

-- Grants & Row Level Security
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entities ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cases TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.evidence TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entities TO authenticated;

-- Cases RLS
DROP POLICY IF EXISTS cases_owner_select ON public.cases;
CREATE POLICY cases_owner_select ON public.cases
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS cases_owner_insert ON public.cases;
CREATE POLICY cases_owner_insert ON public.cases
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS cases_owner_update ON public.cases;
CREATE POLICY cases_owner_update ON public.cases
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS cases_owner_delete ON public.cases;
CREATE POLICY cases_owner_delete ON public.cases
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Evidence RLS
DROP POLICY IF EXISTS evidence_owner_select ON public.evidence;
CREATE POLICY evidence_owner_select ON public.evidence
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS evidence_owner_insert ON public.evidence;
CREATE POLICY evidence_owner_insert ON public.evidence
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS evidence_owner_update ON public.evidence;
CREATE POLICY evidence_owner_update ON public.evidence
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS evidence_owner_delete ON public.evidence;
CREATE POLICY evidence_owner_delete ON public.evidence
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Entities RLS
DROP POLICY IF EXISTS entities_owner_select ON public.entities;
CREATE POLICY entities_owner_select ON public.entities
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS entities_owner_insert ON public.entities;
CREATE POLICY entities_owner_insert ON public.entities
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS entities_owner_delete ON public.entities;
CREATE POLICY entities_owner_delete ON public.entities
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Storage RLS for evidence uploads (bucket: evidence)
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;

DROP POLICY IF EXISTS storage_objects_owner_select ON storage.objects;
CREATE POLICY storage_objects_owner_select ON storage.objects
  FOR SELECT TO authenticated
  USING (uploaded_by = (SELECT auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS storage_objects_owner_insert ON storage.objects;
CREATE POLICY storage_objects_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = (SELECT auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS storage_objects_owner_update ON storage.objects;
CREATE POLICY storage_objects_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (uploaded_by = (SELECT auth.jwt() ->> 'sub'))
  WITH CHECK (uploaded_by = (SELECT auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS storage_objects_owner_delete ON storage.objects;
CREATE POLICY storage_objects_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (uploaded_by = (SELECT auth.jwt() ->> 'sub'));
