# Resume Supporting Documents Plan (Stage D1)

**Date:** 2026-12-18  
**Branch:** `resume`  
**Scope:** Stage D1 planning only (no code changes).

---

## 1. Existing File Storage, Endpoints, Validation & Reusable Parts

### Current Storage & Database Model
- **Table (`files`):** [file.py](file:///C:/Users/LENOVO/OneDrive/Desktop/Startup_Talent_ERP_Platform/backend/app/models/file.py) stores metadata (`id`, `owner_org_id`, `uploaded_by`, `kind`, `file_name`, `storage_key`, `mime_type`, `byte_size`, `checksum_sha256`, `scan_status`, `upload_status`, `purged_at`, `deleted_at`, timestamps).
- **Storage Backend:** [storage_service.py](file:///C:/Users/LENOVO/OneDrive/Desktop/Startup_Talent_ERP_Platform/backend/app/services/storage_service.py) uses **Cloudflare R2** (`R2Storage`) in production and **local disk** (`LocalStorage` under `backend/local_uploads/`) in dev/test, behind a single `Storage` protocol (`put`, `read`, `sign_upload`, `sign_download`, `delete`).
- **Upload Flow & Endpoints:** [files.py](file:///C:/Users/LENOVO/OneDrive/Desktop/Startup_Talent_ERP_Platform/backend/app/routers/files.py) implements a 3-step presigned upload (`POST /files/upload` -> direct `PUT` to R2/local -> `POST /files/{id}/confirm`), plus `GET /files/{id}` and `POST /files/{id}/download` (short-lived signed URLs).
- **Existing Size Limits & MIME Validation:** [schemas/file.py](file:///C:/Users/LENOVO/OneDrive/Desktop/Startup_Talent_ERP_Platform/backend/app/schemas/file.py) pairs extensions to MIME types (`FORMATS`) and limits `image`/`logo` to **5 MB** (`.png, .jpg, .jpeg, .webp`), `resume` to **10 MB** (`.pdf, .docx`), and `document` to **25 MB** (`.pdf, .docx, .txt`).
- **Existing Content Validation:** [file_processing_service.py](file:///C:/Users/LENOVO/OneDrive/Desktop/Startup_Talent_ERP_Platform/backend/app/services/file_processing_service.py) already validates image magic/format via `Pillow` (`Image.verify()`, `DecompressionBombWarning`, `width * height <= 20_000_000`, `ImageOps.exif_transpose`), checks `%PDF-` + `%%EOF` for PDFs, and enforces the scanner hook (`ConfiguredScanner`).
- **Existing Frontend Upload Component:** [FileUploadControl.tsx](file:///C:/Users/LENOVO/OneDrive/Desktop/Startup_Talent_ERP_Platform/frontend/components/files/FileUploadControl.tsx) is org-scoped (`orgId`, `api.files.uploadOrganization`), so it cannot be used directly for personal job-seeker uploads without adapting or creating a personal `ResumeDocumentUpload` component that follows the same bounded-polling UX.

### What Can Be Reused vs. What Needs Adaptation
- **Reuse directly:** `files` table, `Storage` (`get_storage()`), `ConfiguredScanner`, `file_service.file_access`, and Pillow image validation/EXIF transpose helpers.
- **Adaptation needed:** None of the existing `FileKind` presets match **PDF + JPG + PNG up to 10 MB** (`image` caps at 5 MB and excludes PDF; `document` excludes JPG/PNG; `resume` excludes JPG/PNG). We should add `resume_document` to `FileKind` (or validate in a dedicated `POST /api/v1/resumes/{resume_id}/documents/upload` endpoint that writes a `files` row + `resume_documents` link).

---

## 2. Identifying Resume Entries (Stable IDs Without Modifying `resume-engine`)

### Current State
- In `resume_engine/schema.py`, `ExperienceItem`, `EducationItem`, `ProjectItem`, and `CertificationItem` do **not** have an `id` field (they are stored as ordered JSON lists inside `resumes.content`).
- Relying on array index (`0, 1, 2`) is unsafe because reordering or deleting an entry would misalign attached documents.

### Proposed Solution (No `resume-engine` Changes)
- **Option 1 (Recommended): Store `entry_id` alongside each item in `resumes.content` JSONB + strip before `resume-engine`:**
  - In our ERP backend (`resume_service.py`) and frontend (`ResumeEditor.tsx`), each item in `experience`, `education`, `projects`, and `certifications` carries a client/server-assigned UUID string `entry_id` (e.g. `crypto.randomUUID()`, backfilled on read/save if missing).
  - Because `resume_engine.schema` uses Pydantic's default `extra="ignore"` (or we strip `entry_id` in `_build_engine_resume()`), `resume-engine` ignores `entry_id` completely without any changes to the `resume-engine` package.
  - For the `skills` section (which is attached to the Skills section as a whole), `entry_id` is `NULL` (or a fixed sentinel / `section = 'skills'` with `entry_id IS NULL`).
- This guarantees stable IDs across edits, reordering, and partial updates.

---

## 3. Proposed Table (`resume_documents`) & Delete Behavior

### Table Schema: `resume_documents`
- `id`: `UUID` PK (`default uuid4`)
- `resume_id`: `UUID` NOT NULL FK -> `resumes.id` (`ON DELETE CASCADE`)
- `user_id`: `UUID` NOT NULL FK -> `users.id` (`ON DELETE CASCADE`)
- `section`: `VARCHAR(24)` NOT NULL CHECK (`section IN ('experience','education','projects','skills','certifications')`)
- `entry_id`: `UUID` NULL (required when `section != 'skills'`; MUST be `NULL` when `section == 'skills'`, enforced via CHECK constraint)
- `file_id`: `UUID` NOT NULL FK -> `files.id` (`ON DELETE CASCADE`)
- `label`: `VARCHAR(160)` NULL (optional display title, e.g. `"Acme Offer Letter"`)
- `sort_order`: `SMALLINT` NOT NULL DEFAULT `0` CHECK (`sort_order >= 0`)
- `created_at`, `updated_at`: `TIMESTAMPTZ` NOT NULL DEFAULT `now()`
- `deleted_at`: `TIMESTAMPTZ` NULL (soft delete)
- **Indexes:**
  - `(resume_id, section, entry_id, sort_order) WHERE deleted_at IS NULL`
  - `(user_id) WHERE deleted_at IS NULL`
  - `UNIQUE (resume_id, file_id) WHERE deleted_at IS NULL`

### Delete Behavior
1. **Deleting a document:** Soft-delete `resume_documents.deleted_at = now()` (and soft-delete/purge the underlying `files` row if no other active reference exists, via existing file lifecycle).
2. **Deleting an entry (e.g., removing an Experience/Education/Project/Certification in the editor):** When `PATCH /resumes/{id}` removes an `entry_id` that previously existed in `resumes.content`, `resume_service.update_resume()` automatically soft-deletes (`deleted_at = now()`) all `resume_documents` rows for `(resume_id, section, entry_id)`.
3. **Soft-deleting a resume:** `resume_service.delete_resume()` soft-deletes all `resume_documents` rows for `resume_id` (`deleted_at = now()`), ensuring no orphaned active document links remain.

---

## 4. Allowed Types, Limits & Security Plan

### Allowed Types & Quotas
- **Formats:** PDF (`.pdf`, `application/pdf`), JPG (`.jpg`/`.jpeg`, `image/jpeg`), PNG (`.png`, `image/png`) only.
- **Limits:**
  - Max **10 MB** per file (`10 * 1024 * 1024` bytes).
  - Max **10** active documents per entry (or per `skills` section).
  - Max **50** active documents per resume.

### Security Controls
1. **Content-based type verification (not extension/Content-Type alone):**
   - Inspect magic bytes and parse the full structure:
     - **Images:** Open with `Pillow` (`Image.open`), verify `image.format in {"JPEG", "PNG"}` matches declared MIME, run `image.verify()`, reject animated/multi-frame images (`n_frames != 1`).
     - **PDFs:** Verify `%PDF-` header + `%%EOF` trailer, then parse with `pypdf.PdfReader(io.BytesIO(data), strict=False)`.
2. **Reject encrypted or corrupt PDFs:**
   - Reject if `reader.is_encrypted` is `True` or if reading `len(reader.pages)` / page objects raises `PdfReadError` / `Exception`.
3. **Image bomb & rotation protection:**
   - Enforce `warnings.simplefilter("error", Image.DecompressionBombWarning)` and `image.width * image.height <= 20_000_000` (already in `file_processing_service.py`).
   - Re-orient images using `ImageOps.exif_transpose(image)` before saving/rendering so mobile portrait photos are never sideways.
4. **Storage & filenames:**
   - Store objects under randomized UUID keys (`personal/{user_id}/resume-docs/{file_id}{ext}`), never user-supplied paths.
   - Sanitize `file_name` (strip path separators, control chars, limit length) for `Content-Disposition` headers.
5. **Private access only:**
   - All document list/upload/delete/download/combined-PDF endpoints require `require_role(UserRole.jobseeker)` + `resume.user_id == user.id` ownership checks.
   - Never expose R2 keys or unauthenticated URLs.

---

## 5. Building the Combined PDF (Libraries, Licenses, Layout & Scaling)

### Libraries & License Audit
- **`pypdf==7.4.0` (`BSD-3-Clause`)** — **Already installed.** Used to read PDFs, merge pages, and overlay A4 caption pages.
- **`Pillow==13.0.0` (`MIT-CMU`)** — **Already installed.** Used to validate/transpose JPG/PNG images, fit them onto A4 (`595 x 842 pt` at 150–200 DPI) preserving aspect ratio, and render crisp caption strips (or convert image+caption directly to a 1-page PDF).
- **Optional vector-caption alternative:** `reportlab` (`BSD-3-Clause`) for pure vector caption overlays if desired (not currently installed; `Pillow` + `pypdf` requires zero new dependencies).
- **Explicitly excluded:**
  - `PyMuPDF` (`fitz`) — **AGPL-3.0** (forbidden).
  - `fpdf2` — **LGPL-3.0** (flagged; not needed when using `Pillow` + `pypdf` or `reportlab`).

### Layout, Ordering & Captions
- **Ordering:**
  1. Section order: `experience` -> `education` -> `projects` -> `skills` -> `certifications`
  2. Entry order: order of entries in `resumes.content` for that section
  3. Document order: `resume_documents.sort_order ASC, created_at ASC`
- **Page formatting:**
  - **Images (JPG/PNG):** Fitted onto one A4 portrait page (`595 x 842 pt`) with margins, preserving aspect ratio, with the caption header/footer on the page.
  - **PDFs:** Preserve **all pages** of the uploaded PDF, scaling/centering onto A4 if needed and stamping a small top/bottom caption (`Section · Entry Title · File Name`) via `pypdf` `merge_page()`.

### Handling Large Downloads
- Cap total combined input/output size (e.g., **100 MB** max combined source bytes or **200 pages** max) to prevent memory exhaustion on a 50-document resume.
- Build the combined PDF in `asyncio.to_thread(...)` into a temporary file (`tempfile.SpooledTemporaryFile`), then stream it back via FastAPI `StreamingResponse` (`media_type="application/pdf"`, `Content-Disposition: attachment; filename="..."`) so memory stays bounded.

---

## 6. Public Share Page Confirmation

- **`GET /api/v1/public/resumes/{share_token}`** and **`frontend/app/resumes/share/[token]/page.tsx`** will **never** query, return, or render `resume_documents` or any `File` IDs/URLs. Supporting documents (offer letters, mark sheets, certificates) remain strictly private to the authenticated owner.

---

## 7. Existing Files That Will Need Edits (List Only — No Edits Made)

1. `backend/app/schemas/file.py` & `backend/app/models/file.py` — Add `resume_document` to `FileKind`, `KIND_EXTENSIONS`, and `max_bytes()` (10 MB, `.pdf/.jpg/.jpeg/.png`), or handle via dedicated upload endpoint.
2. `backend/app/services/file_processing_service.py` — Add `pypdf.PdfReader` encryption/corruption check for resume documents.
3. `backend/app/models/__init__.py` — Export `ResumeDocument` model.
4. `backend/app/main.py` — Register new `resume_documents` router (or include in `resumes.py` router).
5. `backend/app/services/resume_service.py` — Strip `entry_id` before `resume_engine` validation and soft-delete `resume_documents` when an entry or resume is deleted.
6. `frontend/components/resumes/ResumeEditor.tsx` — Assign stable `entry_id` on new entries and render per-entry / Skills-section document uploaders + "Download All Documents (PDF)" button.
7. `frontend/lib/api/resumes.ts` & `frontend/lib/api/schema.d.ts` — Add typed document upload/list/delete/combined-PDF methods and regenerate OpenAPI types.
