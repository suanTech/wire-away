# Wire Away — MVP specification

Status: lean v1 pilot defaults chosen; confirm final materials-list columns with the intended user during extraction testing.

Clickable prototype: `prototype/` (v4, mobile-first; local design reference, not in git). Where this spec and the prototype differ, the prototype reflects the later decision.

## Pilot defaults

- **Users:** single-company invite-only pilot first, with company isolation enforced in the database from day one. Sign-in with Google; reviewers and approvers are separate roles (see [Roles and approval](#roles-and-approval)).
- **Devices:** phone and desktop are both first-class. Design mobile-first; desktop gets a two-pane review.
- **Digitalisation scope:** structured component schedule and materials list linked to source drawings, flagging missing/ambiguous specs—no CAD generation or automated sizing.
- **Purchasing boundary:** versioned CSV/PDF export with manual supplier/SKU fields; supplier catalogues and automated purchasing deferred.
- **Data residency:** database, files, and backups are hosted in Australia (AWS Sydney; see [INFRASTRUCTURE.md](INFRASTRUCTURE.md)), with external AI processing under reviewed provider terms (confirm with drawing owner before customer uploads). Customer drawings never go in the repository.

## User and problem

An electrical-panel builder working in Western Australia needs to turn engineering drawings and handwritten annotations into a reviewable materials list. Initial examples concern an industrial twin-fan starter panel, not residential floor plans.

The product assists estimating and documentation. It does not replace qualified electrical design or inspection.

## Four screens

### 1. Jobs

- Create and list company-owned jobs.
- Record job name, customer name, and site details.
- Show upload, analysis, review, and approval progress, plus the job stage for the person looking: e.g. "6 need you", "With Sam to approve", "Waiting for you" (approvers), "Sent back", "Approved · v2".

### 2. Uploads

- Upload PDF, JPEG, and PNG drawings into private storage.
- Group pages/photos by drawing and revision, with user confirmation.
- Retain originals and distinguish repeat photos from different revisions.
- Start analysis and show queued, running, completed, or failed status.
- Preserve partial results explicitly; never present partial extraction as complete.

Panel photos may be stored as reference attachments. Automated comparison of physical builds against drawings is deferred.

### 3. Component review

- Three filters only: **Needs you** (blocking), **To check** (routine), **Done** (confirmed or not needed).
- Every part opens with a crop of the drawing zoomed to where it was found, so the source is visible on a phone without side-by-side panes. Tapping the crop opens the full sheet.
- The full sheet shows every part as a box coloured by status. Tapping a box opens an inline card to fill in, confirm, or dismiss right on the drawing, then moves to the next open box on that sheet ("Needs you" first).
- Confirming a part opens the next one automatically, carrying on from "Needs you" into "To check" until nothing is left.
- Highlight AI-uncertain handwriting, hand-drawn symbols, and obscured markings as reviewable notes (confirm the reading, correct it, or ignore). Notes are kept with the job and do not add materials.
- Preserve tag, description, observed specification, source page/region, and missing orderable fields.
- Split missing specifications into **blocks ordering** (genuinely missing functional/safety specs or conflicts—must be entered before confirmation) vs **routine / proposed** (AI pre-fills best-effort suggestions from standard practice or company defaults, clearly labelled `Proposed` vs `Observed`).
- Blocking fields never show a suggested value or example size. The only shortcut offered is a value actually read from the drawing (e.g. handwritten "650VA").
- Group similar devices into one review decision (e.g. `FC1` + `FC2`, all 6 indicator lamps); values that are the same are entered once, values that differ (e.g. lens colour) are shown per device. Support bulk-confirming routine items after showing what will be confirmed, so reviewers spend their time on high-risk, handwritten, or conflicting items.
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
- Require named human technical approval (approver name, date, attestation statement) of a particular version, by a member with the approver role. Reviewers send the list for approval instead (see [Roles and approval](#roles-and-approval)).
- Separate **commercial edits** (supplier/SKU) from **technical edits** (spec, quantity, added/removed lines): only technical changes after approval create a new draft version, with a version-to-version diff ("what changed since v1") for requoting.
- Export draft or approved CSV and print-clean PDF, clearly labelled with job details, status (`DRAFT` / `APPROVED`), version, and approver record.

## Initial domain records

- Company, user, membership with a fixed role (`reviewer` or `approver`)
- Job, with a stage (`draft`, `waiting_for_approval`, `sent_back`, `approved`)
- Approval request (sent by, note), send-back (by, note, flagged components)
- Document, document revision, uploaded asset/page
- Analysis run
- Component and source observation
- Versioned materials list and materials-list item
- Approval and audit event

Suppliers, quotes, purchase orders, and submission records come in a later purchasing milestone. Avoid implementing unused accounting or inventory records in the first slice.

## Roles and approval

Two roles per workshop membership:

| Role | Can |
|---|---|
| **Reviewer** | Create jobs, upload drawings, review parts, edit quantities and supplier details, send a list for approval |
| **Approver** | Everything a reviewer can, plus approve a list, send it back, and invite or remove people |

- A workshop can have more than one approver, so jobs don't stall when one is away. Every workshop needs at least one.
- An application role is not evidence of electrical qualifications. The company is responsible for giving the approver role only to appropriately qualified people. Future spending approval is separate from technical approval.

### Job stages

```text
                    send for approval                     approve
 draft / sent back ───────────────────▶ waiting for approval ─────────▶ approved
        ▲   ◀──── send back (approver), or a reviewer edits ────┘         │
        └──────────── any technical change: new draft version ◀───────────┘
```

- **Send for approval** (reviewer): allowed once nothing needs you and every part is checked. Optional note. The job shows as "Waiting for you" to every approver.
- **What the approver sees first:** the decisions people made, not the whole list: values entered by hand, drawing-vs-photo choices, changed proposals, removed companion parts, quantity changes with reasons, and items added by hand. Each shows who made it. The full list follows.
- **Send back** (approver): a note is required. Ticked parts return to "Needs you" with the note shown on the part, and confirming a part clears its flag.
- **Changes while waiting:** a reviewer's change takes the job back to draft (it must be sent again). An approver can fix things and approve in one go.
- **Approving without a request:** an approver may approve a draft directly, including one they reviewed themselves. The history records whether it was sent, and who checked the parts.
- **After approval:** commercial edits (supplier, part number) keep the version; technical edits create a new draft version that goes through the same stages.
- **Notifications:** the in-app queue is enough for the pilot; email notifications come later.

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
6. A reviewer cannot approve, including through the API; sending back reopens exactly the flagged parts; a reviewer's edit while waiting returns the job to draft.
7. Compare against expert-prepared materials lists on several independent jobs; record omissions, incorrect specifications, correction time, and processing cost.

Do not treat an attractive AI response or success on one drawing set as sufficient validation.
