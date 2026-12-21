-- Run in the migration runner's transaction, including the consistency check.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE reports ADD COLUMN IF NOT EXISTS client_submission_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS reports_citizen_submission_unique
  ON reports(citizen_id, client_submission_id) WHERE client_submission_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS report_attachments (
  id serial PRIMARY KEY,
  report_id integer NOT NULL REFERENCES reports(id),
  position smallint NOT NULL CHECK (position >= 1),
  image_url text NOT NULL,
  storage_public_id text,
  image_phash text,
  exif_captured_at timestamptz,
  exif_data jsonb,
  exif_geom geometry(Point,4326),
  location_mismatch_m real,
  flags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, position)
);
CREATE INDEX IF NOT EXISTS report_attachments_recent_hash
  ON report_attachments(created_at) WHERE image_phash IS NOT NULL;

CREATE OR REPLACE FUNCTION reject_attachment_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Report attachments are immutable';
END $$;
DROP TRIGGER IF EXISTS report_attachments_immutable ON report_attachments;
CREATE TRIGGER report_attachments_immutable BEFORE UPDATE OR DELETE ON report_attachments
  FOR EACH ROW EXECUTE FUNCTION reject_attachment_change();

CREATE OR REPLACE FUNCTION guard_report_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.image_url, NEW.image_phash, NEW.exif_captured_at, NEW.exif_data, NEW.exif_geom,
         NEW.location_mismatch_m, NEW.client_submission_id)
     IS DISTINCT FROM
     ROW(OLD.image_url, OLD.image_phash, OLD.exif_captured_at, OLD.exif_data, OLD.exif_geom,
         OLD.location_mismatch_m, OLD.client_submission_id) THEN
    RAISE EXCEPTION 'Report evidence is immutable';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS reports_evidence_immutable ON reports;
CREATE TRIGGER reports_evidence_immutable BEFORE UPDATE ON reports
  FOR EACH ROW EXECUTE FUNCTION guard_report_evidence();

INSERT INTO report_attachments
  (report_id, position, image_url, storage_public_id, image_phash, exif_captured_at,
   exif_data, exif_geom, location_mismatch_m, flags, created_at)
SELECT r.id, 1, r.image_url, substring(r.image_url FROM '/upload/(?:v\d+/)?(.+)\.\w+$'),
       r.image_phash, r.exif_captured_at, r.exif_data, r.exif_geom, r.location_mismatch_m,
       ARRAY(SELECT f FROM unnest(r.flags) f WHERE NOT starts_with(f, 'BOUNDARY_FALLBACK:')),
       r.created_at
FROM reports r
WHERE NOT EXISTS (SELECT FROM report_attachments a WHERE a.report_id=r.id AND a.position=1);
