# Resume Engine Integration Plan (Stage B1 — Clean-Slate Architecture)

**Date:** 2026-12-17  
**Branch:** `resume` (Note: `RESUME_INTEGRATION_RULES.md` specifies `feature/resume-builder`; confirm before Stage B2 whether to stay on `resume` or branch `feature/resume-builder` from `resume`)  
**`resume-engine` path:** `C:\Users\LENOVO\OneDrive\Desktop\resume-engine`  
**Backend Python version:** `3.12.6` (`backend/.venv/Scripts/python.exe`)

---

## 1. Confirmation: Old Resume Builder Removal & Leftover References

The old resume builder has been removed:
- **Deleted routes/pages/components/lib:** `frontend/app/jobseeker/resumes/**`, `frontend/app/resumes/share/**`, `frontend/components/resume-form.tsx`, `frontend/components/resume-pdf-preview-modal.tsx`, `frontend/lib/resume-pdf.ts`.
- **Deleted backend files:** `backend/app/routers/resumes.py`, `backend/app/services/resume_service.py`, `backend/app/services/ats_service.py`, `backend/app/services/tailor_service.py`, `backend/app/schemas/resume.py`, `backend/app/schemas/ats_run.py`, `backend/app/models/resume.py`, `backend/app/tests/test_resumes.py`, `backend/app/tests/test_ats.py`.
- **Removed from nav, dashboard, apply, and API client:** `jobseeker-sidebar.jsx`, `AppShell.tsx`, `dashboard/page.tsx`, `profile/page.tsx`, `readiness/page.tsx`, `jobs/[jobId]/apply/page.tsx`, `lib/api/client.ts`, `lib/api/schema.d.ts`, and `jspdf` from `frontend/package.json`.
- **Repo-wide search result:** Zero remaining imports or route references to `api.resumes`, `resume-form`, `resume-pdf`, `/jobseeker/resumes`, `/resumes/share`, `/public/resumes`, or `app.models.resume` / `app.services.*resume*`.

### Intentional / Non-Builder Leftovers
1. **`backend/alembic/versions/0048_step7n_resumes.py`, `0049_step7o_ats_runs.py`, `0087_rewrite_resumes.py`** — Historical migrations (kept untouched per Alembic rules; superseded by `0091_drop_old_resume_builder`).
2. **`backend/app/models/talent.py` (`TalentProfile.resume_id`)** — Nullable `UUID` column retained without a foreign key constraint (see Section 2).
3. **`backend/app/services/data_request_service.py`** — Returns `("resumes", "Resumes", 0)` in the DPDP data inventory until the new `resumes` table is created.
4. **`backend/app/services/ai_quality_service.py` & `backend/app/schemas/ai_quality.py`** — `AiReviewSubject.resume_ats_run` / `AiFeature.resume_tailor` enum values remain in the schema, while `ai_quality_service.py` rejects `resume_ats_run` with 422 until the new tailoring flow is wired (if desired).
5. **`backend/app/schemas/profile.py` & `backend/app/services/profile_service.py`** — `ReadinessRead.resume_score` (currently `0`).
6. **`frontend/app/admin/manual/manual-data.js` & `database/schema.sql`** — Documentation/reference text only.

---

## 2. Current State of `talent_profiles.resume_id` & Migration Head

- **Alembic head:** `0091_drop_old_resume_builder` (verified via `alembic heads`).
- **`talent_profiles.resume_id`:**
  - Column exists as `UUID | None` (`nullable=True`) in [talent.py](file:///C:/Users/LENOVO/OneDrive/Desktop/Startup_Talent_ERP_Platform/backend/app/models/talent.py#L87-L90).
  - The foreign key constraint (`talent_profiles_resume_fk`) was dropped in `0091_drop_old_resume_builder` and all values were set to `NULL`.
  - Ready for Stage B2's new `resumes` migration to re-attach `ForeignKey("resumes.id", ondelete="SET NULL")` if primary-resume linking is desired.

---

## 3. `resume-engine` Package Audit & Compatibility

### Package Metadata & Installability
- **Location:** `C:\Users\LENOVO\OneDrive\Desktop\resume-engine` (`resume-engine==0.1.0`)
- **Python requirement:** `>=3.12` — **Compatible** with `backend/.venv` (`Python 3.12.6`).
- **Dependencies in `resume-engine/pyproject.toml`:**
  - `langchain>=0.3` (will be installed into `backend/.venv`; `langchain-core 1.8.5` & `langchain-groq 1.2.1` are already installed)
  - `pydantic[email]>=2.12.5` (currently `2.10.1` in `backend/.venv`; `pip install` will upgrade `pydantic` cleanly within `backend/pyproject.toml`'s `>=2.7` constraint)
  - `pypdf>=5.0`
  - `rendercv[full]==2.8` (includes `typst` and `rendercv-fonts`)
  - `ruamel.yaml>=0.19.1`

### Public API (`resume_engine/__init__.py`)
- **Models:** `Resume`, `ContactInfo`, `ExperienceItem`, `EducationItem`, `ProjectItem`, `SkillGroup`, `CertificationItem`, `LanguageItem`, `IndiaFields`, `TemplateInfo`, `AtsReport`, `AtsIssue`, `TailorResult`.
- **Functions & Classes:**
  - `render_pdf(resume: Resume, template: str = "classic") -> bytes` (synchronous — runs RenderCV + Typst in a temp dir)
  - `list_templates() -> list[TemplateInfo]` — Built-in templates: `classic` (`us-letter`, `global`), `india_fresher` (`a4`, `india`), `india_corporate` (`a4`, `india`).
  - `check_ats(resume: Resume, job_description: str | None = None, template: str = "classic") -> AtsReport`
  - `missing_fields(resume: Resume) -> list[str]` (or structured gaps — verify exact return type in `ats/checker.py` during B2)
  - `AIWriter(model: BaseChatModel | None = None, *, provider: str | None = None, model_name: str | None = None)` with synchronous methods:
    - `rewrite_bullet(bullet: str, context: str | None = None) -> str`
    - `write_summary(resume: Resume, target_role: str | None = None) -> str`
    - `tailor(resume: Resume, job_description: str | None = None, *, target_role: str | None = None, target_company: str | None = None) -> TailorResult`

### Mismatches / Notes vs. `RESUME_INTEGRATION_RULES.md`
1. **Mode literal (`"candidate"` vs `"normal"`):** `RESUME_INTEGRATION_RULES.md` mentions *"normal mode"* in prose, whereas `resume_engine.schema.Resume.mode` is `Literal["candidate", "tailored"] = "candidate"`. Our ERP schemas/DB should use `"candidate" | "tailored"` (or map `"normal"` -> `"candidate"` if needed).
2. **AI client integration:** `AIWriter()` without arguments requires `AI_PROVIDER` and `AI_MODEL` env vars via `langchain.chat_models.init_chat_model`. However, `AIWriter(model=...)` accepts any LangChain `BaseChatModel`. We should pass the ERP's existing `ChatGroq(api_key=settings.GROQ_API_KEY, model=settings.GROQ_MODEL)` into `AIWriter(model=...)` so we reuse the existing LangChain/Groq config without adding a second AI client.
3. **Sync vs. Async:** `render_pdf`, `check_ats`, and `AIWriter.*` are synchronous/CPU-bound or blocking I/O. In FastAPI `async def` routes/services, we must wrap them with `await asyncio.to_thread(...)` so the event loop is never blocked.

---

## 4. Auth, Role Checks & Profile Pre-Fill Fields

### Auth & Role Checks to Reuse (`backend/app/core/dependencies.py`)
- Use `require_role(UserRole.jobseeker)` on all `/api/v1/resumes/*` endpoints (previously the old builder only used `get_current_user`, which allowed non-jobseeker roles).
- Enforce object-level ownership (`resume.user_id == user.id`) on every read/update/delete/render/ATS/AI call (403 on wrong owner, 404 on missing/soft-deleted).

### Profile Fields Available for Pre-Fill
From `User` (`backend/app/models/user.py`), `TalentProfile` (`backend/app/models/talent.py`), and `TalentProfileSkill` + `Skill` (`backend/app/models/profile.py`):
- **ContactInfo:**
  - `full_name` <- `User.display_name`
  - `headline` <- `TalentProfile.headline` or `User.headline`
  - `email` <- `User.primary_email`
  - `phone` <- `User.phone`
  - `location` <- `TalentProfile.current_location` or `User.region`
  - `website` <- `User.website_url`
  - `linkedin` <- `User.linkedin_url`
  - `github` <- `User.github_url`
- **Summary:** `TalentProfile.summary` or `User.bio`
- **Skills:** `TalentProfileSkill` joined with `Skill.name` -> grouped into `SkillGroup(category="Skills", items=[...])`
- **Experience / Education / Projects / Certifications / Languages / IndiaFields:** Not structured in `User`/`TalentProfile` (except `User.education` plain text), so `missing_fields(resume)` will naturally prompt the job seeker only for what is missing.

---

## 5. Design System & Folder Structure (Clean Names)

### Forma Design System Components to Reuse (`frontend/components/ui/index.ts`)
- **Layout & Navigation:** `AppShell` (`role="jobseeker"`), `PageHeader`, `Card`, `Tabs`, `Modal`, `Drawer`
- **Feedback & States:** `Banner`, `ToastProvider`, `useToast`, `EmptyState`, `Skeleton`, `SkeletonCard`, `SkeletonRow`, `Spinner`
- **Data & Controls:** `Button`, `Badge`, `Icon`, `SearchPill`, `FilterChips`, `ProgressBar`, `ProgressRing`, `Switch`, `Accordion`, `Tooltip`

### New Backend Module Structure (`backend/app/`)
- `models/resume.py` — `Resume` SQLAlchemy model (`resumes` table: `id`, `user_id`, `title`, `mode` `candidate|tailored`, `template`, `target_role`, `target_company`, `job_description`, `content` JSONB matching `resume_engine.Resume`, `ats_score`, `ats_report` JSONB, `created_at`, `updated_at`, `deleted_at`).
- `schemas/resume.py` — Pydantic v2 schemas for CRUD, `ProfilePrefillResponse`, `MissingFieldsResponse`, `TemplateInfoRead`, `RenderPdfRequest`, `AtsCheckRequest`, `AiRewriteBulletRequest`, `AiWriteSummaryRequest`, `AiTailorRequest`.
- `services/resume_service.py` — CRUD, ownership checks, profile-to-`resume_engine.Resume` mapper, `asyncio.to_thread` wrappers for `render_pdf`, `list_templates`, `check_ats`, `missing_fields`, and `AIWriter(model=ChatGroq(...))`.
- `routers/resumes.py` — Thin router at `/api/v1/resumes` guarded by `require_role(UserRole.jobseeker)`.
- `alembic/versions/0092_resumes.py` — Creates `resumes` table, indexes, and (optionally) re-attaches `talent_profiles.resume_id` FK.
- `tests/test_resumes.py` — Happy path, validation errors, 401 auth failure, 403 wrong-role, 403 wrong-owner, PDF render, ATS check, missing fields, and mocked AI actions.

### New Frontend Structure (`frontend/`)
- `app/jobseeker/resumes/page.tsx` (+ `loading.tsx`) — Resume list, create trigger, delete, quick ATS/PDF actions.
- `app/jobseeker/resumes/new/page.tsx` (+ `loading.tsx`) — Create flow: profile pre-fill, `missing_fields()` prompts, normal (`candidate`) vs `tailored` mode.
- `app/jobseeker/resumes/[resumeId]/page.tsx` (+ `loading.tsx`) — Split-pane editor: structured sections, template picker (including `india_fresher`, `india_corporate`), debounced live PDF preview, download PDF, ATS score panel, and AI buttons (rewrite bullet, write summary, tailor to JD).
- `components/resumes/` — Modular UI components (`ResumeEditor.tsx`, `ResumePreview.tsx`, `TemplatePicker.tsx`, `AtsPanel.tsx`, `MissingFieldsBanner.tsx`, `AiWriterButtons.tsx`).

---

## 6. Job Applications & Resume Storage (`resume_file_id -> files`)

### How Files Are Currently Saved and Stored
- `JobApplication.resume_file_id` is a nullable FK to `files.id` (`ON DELETE SET NULL`).
- Personal resume files in `files` have `owner_org_id = NULL`, `uploaded_by = user.id`, `kind = "resume"`, `upload_status = "ready"`, `scan_status = "clean"`, and object bytes stored privately in **Cloudflare R2** (`storage_service.Storage`).
- Normal browser uploads use a 3-step presigned flow: `POST /files/upload` (creates pending `File` row + presigned PUT URL) -> client PUTs bytes to R2 -> `POST /files/{id}/confirm` (marks `ready` / `clean`).

### Two Options for Attaching a Rendered Resume to a Job Application

- **Option A — Backend "Save Rendered PDF to Files" Endpoint (`POST /api/v1/resumes/{id}/export-file`):**
  - Backend calls `render_pdf(resume, template)`, computes SHA-256 & byte size, uploads the PDF bytes directly to R2 via `Storage`, inserts a `File` row (`kind="resume"`, `upload_status="ready"`, `scan_status="clean"`), and returns `FileRead` (`id`, `file_name`, etc.).
  - The `/jobseeker/jobs/[jobId]/apply` page can list built resumes alongside uploaded files, and on submit simply calls `export-file` to get a `resume_file_id` and passes it to `POST /careers/jobs/{id}/apply`.
  - **Pros:** 100% server-side, single click for the user, zero extra round-trips to R2 from the browser, guarantees the exact RenderCV PDF is stored and immutable per application.
  - **Cons:** Needs one small backend endpoint (`export-file`) using `Storage`.

- **Option B — Client-Side Fetch + Presigned Upload:**
  - Frontend fetches `POST /api/v1/resumes/{id}/pdf` (bytes), wraps it in a `File` object, then runs the 3-step `POST /files/upload` -> PUT to R2 -> `POST /files/{id}/confirm` flow in the browser.
  - **Pros:** No backend `Storage` integration needed in the resume service.
  - **Cons:** Slower (downloads PDF to browser, then re-uploads same bytes to R2), more failure points (CORS/network mid-apply), and duplicates upload orchestration.

**Recommendation:** **Option A** (`POST /api/v1/resumes/{id}/export-file`). It is faster, cleaner, avoids downloading and re-uploading the same PDF bytes, and keeps `JobApplication.resume_file_id -> files.id` untouched. **Awaiting your approval on Option A vs. Option B before Stage B2.**

---

## 7. Existing Files That Will Need Edits (Requires Approval Before Editing)

No existing files have been edited in Stage B1. In Stages B2–B4, only the following existing files will need small, targeted edits (exact diffs will be shown for approval before each edit):
1. `backend/pyproject.toml` — Add `"resume-engine @ file:///C:/Users/LENOVO/OneDrive/Desktop/resume-engine"` (or pinned local path/version).
2. `backend/app/models/__init__.py` — Export the new `Resume` model.
3. `backend/app/main.py` — Register `resumes.router` under `settings.API_V1_PREFIX`.
4. *(Stage B3/B4, when UI is ready)* `frontend/components/jobseeker-sidebar.jsx` & `frontend/components/ui/AppShell.tsx` — Re-add `Resumes` -> `/jobseeker/resumes` navigation link.
5. *(Stage B3/B4)* `frontend/lib/api/client.ts` & `frontend/lib/api/schema.d.ts` — Add typed `api.resumes.*` methods and regenerate OpenAPI types.
6. *(Optional, if approved)* `frontend/app/jobseeker/jobs/[jobId]/apply/page.tsx` — Allow selecting a built resume to attach via Option A/B.
7. *(Stage B5, append-only)* `BUILD_PLAN.md` & `PROGRESS.md`.
