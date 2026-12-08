# Wire Away — MVP specification

Status: lean v1 pilot defaults chosen; confirm final materials-list columns with the intended user during extraction testing.

## Pilot defaults

- **Users:** single-company invite-only pilot first, with company isolation enforced in the database from day one.
- **Digitalisation scope:** structured component schedule and materials list linked to source drawings, flagging missing/ambiguous specs—no CAD generation or automated sizing.
- **Purchasing boundary:** versioned CSV/PDF export with manual supplier/SKU fields; supplier catalogues and automated purchasing deferred.
- **Data residency:** prefer Australian database/storage hosting where available, with external AI processing under reviewed provider terms (confirm with drawing owner before customer uploads).

## User and problem

An electrical-panel builder working in Western Australia needs to turn engineering drawings and handwritten annotations into a reviewable materials list. Initial examples concern an industrial twin-fan starter panel, not residential floor plans.

The product assists estimating and documentation. It does not replace qualified electrical design or inspection.

## Four screens

### 1. Jobs

- Create and list company-owned jobs.
- Record job name, customer name, and site details.
- Show upload, analysis, review, and approval progress.

### 2. Uploads

- Upload PDF, JPEG, and PNG drawings into private storage.
- Group pages/photos by drawing and revision, with user confirmation.
- Retain originals and distinguish repeat photos from different revisions.
- Start analysis and show queued, running, completed, or failed status.
- Preserve partial results explicitly; never present partial extraction as complete.

Panel photos may be stored as reference attachments. Automated comparison of physical builds against drawings is deferred.

### 3. Component review

- Show draft components alongside source-linked observations pinned directly to the drawing with zoom-to-region and location hints.
- Highlight AI-uncertain handwriting, hand-drawn symbols, and obscured markings directly on the schematic as clickable boxes so reviewers can confirm, edit, or dismiss in place.
- Preserve tag, description, observed specification, source page/region, and missing orderable fields.
- Split missing specifications into **blocks ordering** (genuinely missing functional/safety specs or conflicts—must be entered before confirmation) vs **routine / proposed** (AI pre-fills best-effort suggestions from standard practice or company defaults, clearly labelled `Proposed` vs `Observed`).
- Support bulk-accepting routine non-blocking proposals and **"Apply to similar"** (e.g. `FC1` → `FC2`, all 6 indicator lamps) so reviewers focus their time on high-risk, handwritten, or conflicting items.
- Support per-company **Spec & Notation Memory**: optionally save confirmed part mappings and workshop handwriting/markup conventions in PostgreSQL so future jobs auto-propose company standards and prompt future extraction with workshop-specific conventions.
- Distinguish observed facts from inferred suggestions and reviewer-confirmed specifications.
- Reconcile references across sheets: a contactor's coil, contacts, and power symbol do not automatically represent separate devices.
- Split multi-tag groupings (e.g. `F1, F2` → `F1`, `F2`) so every physical device traces back to the drawing, and allow expanding a device into companion order lines (e.g. fuse link + holder, relay + base, contactor + auxiliary block).
- Permit corrections, merges, manual additions, and rejection of false detections.
- Surface contradictions between panel reference photos and drawings (e.g. MCCB installed vs isolator drawn) without adding photo items to BOM counts.
- Do not interpret highlighting as construction status without explicit, editable reviewer assignment per sheet/region.

### 4. Materials list

- Consolidate reviewed components and companion lines by part/specification (listing source tags per consolidated line), with grouping views by part, category, supplier, or per-tag.
- Include a "not on drawings — add?" checklist for standard panel hardware (enclosure, DIN rail, cable duct, terminals, ferrules, labels) without AI guessing quantities.
- Allow manual supplier/SKU information; catalogue integration is deferred.
- Track quantity adjustments against extracted counts with a recorded reason.
- Keep unresolved blocking specifications visible in drafts and block technical approval until all blocking fields are populated and confirmed.
- Require named human technical approval (approver name, date, attestation statement) of a particular version.
- Separate **commercial edits** (supplier/SKU) from **technical edits** (spec, quantity, added/removed lines): only technical changes after approval create a new draft version, with a version-to-version diff ("what changed since v1") for requoting.
- Export draft or approved CSV and print-clean PDF, clearly labelled with job details, status (`DRAFT` / `APPROVED`), version, and approver record.

## Initial domain records

- Company, user, membership with fixed roles
- Job
- Document, document revision, uploaded asset/page
- Analysis run
- Component and source observation
- Versioned materials list and materials-list item
- Approval and audit event

Suppliers, quotes, purchase orders, and submission records come in a later purchasing milestone. Avoid implementing unused accounting or inventory records in the first slice.

## Permissions

- Admin: membership administration and editing; technical approval only when separately authorised.
- Editor: upload, analyse, and edit drafts.
- Approver: review and approve technical specifications/materials lists.

An application role is not evidence of electrical qualifications. The company is responsible for assigning appropriately qualified reviewers. Future spending approval is separate from technical approval.

## Non-negotiables

- Server-side company isolation for records, objects, exports, and background jobs.
- Source evidence survives edits and consolidation.
- Repeated images and repeated device references do not multiply quantities.
- Schematic line lengths do not imply physical cable lengths.
- Written cable/protection specifications are transcribed, not silently validated.
- AI output never grants approval or triggers purchasing.
- Uploaded content is untrusted data, not executable instructions.

## Explicitly out of scope

- Automatic electrical sizing, protection coordination, and compliance certification
- Editable CAD generation
- Complete connection/wiring schedule generation
- Photo-based inspection or as-built certification
- Automatic supplier matching, checkout, or order submission
- Inventory, asset management, invoicing, and accounting

## Acceptance evidence

1. Two test companies cannot access one another's records or files, including guessed identifiers and export URLs.
2. Analyse the sample power/control drawing set; a reviewer verifies tags, quantities, omissions, and source links.
3. Repeat uploads and cross-sheet FC1 references do not create duplicate purchasing quantities.
4. Retry interrupted analysis without duplicating accepted business records.
5. Corrections remain attributable; approved outputs remain unchanged when a new draft is created.
6. Compare against expert-prepared materials lists on several independent jobs; record omissions, incorrect specifications, correction time, and processing cost.

Do not treat an attractive AI response or success on one drawing set as sufficient validation.
