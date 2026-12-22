import piexif from "piexifjs";
import sharp from "sharp";

// Synthetic evidence photos for the multi-photo specs, generated in memory (no personal photos and
// no binary files in the repo). Each call draws a different random block pattern, so a photo is
// never byte-identical to, or a perceptual near-match of, an earlier run's.

// Inside Porac, near Poblacion.
export const PORAC_LAT = 15.0711;
export const PORAC_LNG = 120.5401;
// Far outside Porac (Manila), for the far-photo and outside-Porac cases.
export const FAR_LAT = 14.5995;
export const FAR_LNG = 120.9842;

function exifStamp(date: Date): string {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${local.getUTCFullYear()}:${pad(local.getUTCMonth() + 1)}:${pad(local.getUTCDate())} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`;
}

function dms(value: number): [[number, number], [number, number], [number, number]] {
  const absolute = Math.abs(value);
  const degrees = Math.floor(absolute);
  const minutesFloat = (absolute - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = Math.round((minutesFloat - minutes) * 60 * 10_000);
  return [[degrees, 1], [minutes, 1], [seconds, 10_000]];
}

async function randomJpeg(): Promise<Buffer> {
  const blocks = Array.from({ length: 24 }, (_, i) => {
    const shade = Math.floor(Math.random() * 256);
    return `<rect x="${(i % 6) * 100}" y="${Math.floor(i / 6) * 100}" width="100" height="100" fill="rgb(${shade},${255 - shade},${Math.floor(Math.random() * 256)})"/>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400">${blocks}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

// A JPEG with a fresh capture time and, unless gps is null, GPS at the given point.
export async function evidenceJpeg(gps: { lat: number; lng: number } | null, date = new Date()): Promise<Buffer> {
  const jpeg = await randomJpeg();
  const exif = {
    "0th": { [piexif.ImageIFD.Make]: "PORAC-E2E", [piexif.ImageIFD.Model]: "Multi Photo Fixture" },
    Exif: { [piexif.ExifIFD.DateTimeOriginal]: exifStamp(date) },
    GPS: gps
      ? {
          [piexif.GPSIFD.GPSLatitudeRef]: gps.lat >= 0 ? "N" : "S",
          [piexif.GPSIFD.GPSLatitude]: dms(gps.lat),
          [piexif.GPSIFD.GPSLongitudeRef]: gps.lng >= 0 ? "E" : "W",
          [piexif.GPSIFD.GPSLongitude]: dms(gps.lng),
        }
      : {},
    "1st": {},
    thumbnail: null,
  };
  const dataUrl = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  return Buffer.from(piexif.insert(piexif.dump(exif), dataUrl).split(",")[1], "base64");
}

// A JPEG with no EXIF at all (no GPS and no capture time).
export function plainJpeg(): Promise<Buffer> {
  return randomJpeg();
}
