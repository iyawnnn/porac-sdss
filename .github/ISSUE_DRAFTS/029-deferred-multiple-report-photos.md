# [Implemented on branch, pending confirmation] Support multiple photos per report

**Labels:** `product`, `needs-adviser-confirmation`
**Status:** Implemented on branch `iyawnnn/feat-multi-photo-evidence` (CP2–CP8 of `docs/multiple-photo-evidence-spec.md`). Not merged, not deployed. Migration 0051 has run only on an isolated test database.

**Design answers** (full detail in the spec):
- *Whose EXIF is authoritative for location?* No photo's: the citizen-confirmed pin is the only location. Each photo's GPS is compared with the pin.
- *Flags across a set:* Each photo is screened on its own against the unchanged 50 m and 24 h rules; any photo's flag also flags the report, and the report's distance is the largest one.
- *Duplicate check:* Each photo is compared with recent photos from other reports.
- *Limits:* 3 photos, 8 MB each, 10 MiB total, 25 MP.
- *Schema:* a `report_attachments` table, with the primary photo copied onto `reports` (`docs/database.md`).

Fraud resistance is not weakened: a stale or distant supporting photo now flags the report instead of going unchecked.

**Still required before it counts as accepted scope:** (1) a documented MEO/MDRRMO requirement, or an adviser-approved decision to proceed as a researcher-initiated enhancement (never attributed to stakeholders without evidence; spec §12.2 U1/U2); (2) adviser acceptance of the manuscript revisions in spec §13. Existing Cloudinary assets keep their EXIF until a separate owner decision (spec D13). CP9 (orphan sweep) is not built.

**Related:** Video stays out of scope (030).
