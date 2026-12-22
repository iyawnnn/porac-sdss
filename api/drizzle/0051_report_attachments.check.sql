-- Zero rows after backfill. Uniqueness and positive positions make max = count sufficient.
SELECT r.id
FROM reports r
LEFT JOIN report_attachments p ON p.report_id=r.id AND p.position=1
LEFT JOIN (
  SELECT report_id, count(*) AS photos, max(position) AS last_position,
         max(location_mismatch_m) AS max_distance
  FROM report_attachments GROUP BY report_id
) a ON a.report_id=r.id
WHERE p.id IS NULL OR a.last_position <> a.photos
   OR ROW(r.image_url,r.image_phash,r.exif_captured_at,r.exif_data,r.exif_geom,r.location_mismatch_m)
      IS DISTINCT FROM
      ROW(p.image_url,p.image_phash,p.exif_captured_at,p.exif_data,p.exif_geom,a.max_distance)
   OR EXISTS (SELECT FROM report_attachments f
              WHERE f.report_id=r.id AND NOT (f.flags <@ COALESCE(r.flags,'{}')));
