import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { sql } from '../db';
import { extractExif } from '../lib/exif';

async function main() {
  const rows = await sql<
    {
      image_url: string;
      lat: number | null;
      lng: number | null;
    }[]
  >`
    SELECT image_url, ST_Y(exif_geom) AS lat, ST_X(exif_geom) AS lng
    FROM reports WHERE image_url LIKE '/uploads/reports/%'
    UNION
    SELECT image_url, ST_Y(exif_geom), ST_X(exif_geom)
    FROM report_attachments WHERE image_url LIKE '/uploads/reports/%'
  `;
  if (!rows.length) throw new Error('No local seed photos found');
  for (const row of rows) {
    const file = resolve(__dirname, '../../../public', row.image_url.slice(1));
    if (!existsSync(file)) throw new Error(`Missing ${row.image_url}`);
    const exif = await extractExif(readFileSync(file));
    if (row.lat === null || row.lng === null) {
      if (exif.lat === null && exif.lng === null) continue;
    } else if (
      exif.lat !== null &&
      exif.lng !== null &&
      Math.abs(exif.lat - row.lat) <= 0.0001 &&
      Math.abs(exif.lng - row.lng) <= 0.0001
    )
      continue;
    throw new Error(`Invalid GPS EXIF in ${row.image_url}`);
  }
  console.log(
    `Verified ${rows.length} local image references against GPS EXIF.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
