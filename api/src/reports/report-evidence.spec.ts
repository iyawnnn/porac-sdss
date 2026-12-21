import { deriveReportEvidence } from './reports.service';

describe('deriveReportEvidence', () => {
  const primary = {
    url: 'one',
    flags: ['MISSING_METADATA'],
    locationMismatchM: null,
  };
  it('2,11 preserves a single photo and separates report-only flags', () => {
    expect(deriveReportEvidence([primary], ['BOUNDARY_FALLBACK:A:1'])).toEqual({
      primary,
      flags: ['BOUNDARY_FALLBACK:A:1', 'MISSING_METADATA'],
      locationMismatchM: null,
    });
  });
  it('3,10,12,15 deduplicates flags and keeps the first photo even when another has the largest distance', () => {
    expect(
      deriveReportEvidence(
        [
          primary,
          { url: 'two', flags: ['LOCATION_MISMATCH'], locationMismatchM: 81 },
          { url: 'three', flags: ['MISSING_METADATA'], locationMismatchM: 0 },
        ],
        [],
      ),
    ).toEqual({
      primary,
      flags: ['MISSING_METADATA', 'LOCATION_MISMATCH'],
      locationMismatchM: 81,
    });
  });
});
