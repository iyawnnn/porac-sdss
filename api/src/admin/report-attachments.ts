import type { Sql } from 'postgres';

export interface StaffAttachment {
  id: number | null;
  position: number;
  image_url: string;
  exif_captured_at: string | null;
  exif_data: Record<string, unknown> | null;
  location_mismatch_m: number | null;
  flags: string[];
}

// Correlated with the office-scoped outer report. Rollout rows have no attachment ID.
export function staffAttachments(sql: Sql) {
  return sql`COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', a.id, 'position', a.position, 'image_url', a.image_url,
      'exif_captured_at', a.exif_captured_at, 'exif_data', a.exif_data,
      'location_mismatch_m', a.location_mismatch_m, 'flags', a.flags
    ) ORDER BY a.position) FROM report_attachments a WHERE a.report_id = r.id
  ), jsonb_build_array(jsonb_build_object(
    'id', NULL, 'position', 1, 'image_url', r.image_url,
    'exif_captured_at', r.exif_captured_at, 'exif_data', r.exif_data,
    'location_mismatch_m', r.location_mismatch_m,
    'flags', ARRAY(SELECT f FROM unnest(r.flags) f WHERE NOT starts_with(f, 'BOUNDARY_FALLBACK:'))
  )))`;
}
