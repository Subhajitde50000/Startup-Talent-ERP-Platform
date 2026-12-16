# Resume Engine Integration Plan (Stage B1 Audit & Architecture)

**Date:** 2026-12-16  
**Branch checked:** `resume` (Note: `RESUME_INTEGRATION_RULES.md` specifies working on `feature/resume-builder` — confirm before Stage B2 whether to create/switch to `feature/resume-builder` from `resume`)  
**Backend Python version:** `3.12.6` (`backend/.venv/Scripts/python.exe` — meets the Python 3.12+ requirement for `resume-engine` / RenderCV)  
**`resume-engine` package path/version:** Pending — prompt passed `[path]` placeholder; confirm exact local path or wheel/version before Stage B2.

---

## 1. Audit of Existing Resume Builder

### 1.1 Every File of the Existing Builder

#### Frontend Routes & Pages (`frontend/app/`)
- `frontend/app/jobseeker/resumes/page.tsx` (+ `loading.tsx`) — Resume hub: list, search (`search`), filter by status (`all` / `draft` / `generated`), preview modal, delete confirmation modal.
- `frontend/app/jobseeker/resumes/new/page.tsx` (+ `loading.tsx`) — Create resume page: opens a modal asking "Use Profile Information" (`GET /api/v1/resumes/profile-prefill`) vs "Manual Information", then renders `<ResumeForm mode="create" />`.
- `frontend/app/jobseeker/resumes/[resumeId]/page.tsx` (+ `loading.tsx`) — Edit resume page: loads `GET /api/v1/resumes/{resumeId}` and renders `<ResumeForm mode="edit" />`.
- `frontend/app/jobseeker/resumes/[resumeId]/ats/page.tsx` (+ `loading.tsx`) — ATS Breakdown page: general scan or job-targeted scan (select open job or paste description), displays score ring, matched/missing keywords, and suggestions.
- `frontend/app/jobseeker/resumes/[resumeId]/tailor/page.tsx` (+ `loading.tsx`) — Tailor Resume page: select open job or paste description, calls `POST /api/v1/resumes/{resumeId}/tailor`, allows applying missing keywords to `skills` via `PATCH /api/v1/resumes/{resumeId}`.
- `frontend/app/resumes/share/[token]/page.tsx` — Public read-only view of a shared resume (`GET /api/v1/public/resumes/{share_token}`), with Print and client-side PDF Download.

#### Frontend Components, Lib & Navigation
- `frontend/components/resume-form.tsx` — Full multi-section form (title, target role, contact info, links, summary, experiences with bullets, education, skills, Save Draft / Generate Resume, and preview trigger).
- `frontend/components/resume-pdf-preview-modal.tsx` — Exports `ResumeDocumentSheet` (HTML print sheet) and `ResumePdfPreviewModal` (Share link generator, Print, client-side PDF Download).
- `frontend/lib/resume-pdf.ts` — Client-side PDF generator using `jsPDF` (single hardcoded A4 Helvetica layout; no template picker).
- `frontend/lib/api/client.ts` & `frontend/lib/api/schema.d.ts` — Typed `api.resumes.*` methods and OpenAPI-generated types.
- Navigation links (existing): `frontend/components/jobseeker-sidebar.jsx` (line 37) and `frontend/components/ui/AppShell.tsx` (line 81) both point `Resumes` -> `/jobseeker/resumes`.

#### Backend API Endpoints (`backend/app/routers/resumes.py`)
Registered in `backend/app/main.py` under `/api/v1`:
- `GET /api/v1/resumes/profile-prefill` — Prefill from `User`, `TalentProfile`, and `TalentProfileSkill`.
- `GET /api/v1/resumes` — Paginated list with `search`, `status`, `sort`.
- `POST /api/v1/resumes` — Create resume with nested `experiences`, `education`, `skills`.
- `GET /api/v1/resumes/{resume_id}` — Get owned resume with nested sections.
- `PATCH /api/v1/resumes/{resume_id}` — Update resume and optionally replace nested sections.
- `DELETE /api/v1/resumes/{resume_id}` — Soft-delete (`deleted_at`), clears `is_default` and `share_token`.
- `POST /api/v1/resumes/{resume_id}/share` — Generate/return `share_token` and `share_path`.
- `POST /api/v1/resumes/{resume_id}/ats-runs` — Run rule-based ATS scan (`general` or `job` mode).
- `GET /api/v1/resumes/{resume_id}/ats-runs` — List ATS & tailoring runs for a resume.
- `POST /api/v1/resumes/{resume_id}/tailor` — Generate tailoring suggestions (Groq LLM via `langchain_groq` if `GROQ_API_KEY` is set, otherwise rule-based fallback).
- `GET /api/v1/public/resumes/{share_token}` — Public read-only shared resume.

#### Backend Services, Schemas, Models & Tests
- `backend/app/services/resume_service.py` — CRUD, ownership checks, profile prefill, public share.
- `backend/app/services/ats_service.py` — Rule-based keyword extraction and scoring.
- `backend/app/services/tailor_service.py` — `ChatGroq` (`langchain_groq`) tailoring + deterministic `_fallback_suggestions()`.
- `backend/app/schemas/resume.py` & `backend/app/schemas/ats_run.py` — Pydantic v2 schemas.
- `backend/app/models/resume.py` — SQLAlchemy models (`Resume`, `ResumeExperience`, `ResumeEducation`, `ResumeSkill`, `ResumeAtsRun`).
- `backend/app/tests/test_resumes.py` & `backend/app/tests/test_ats.py` — Pytest suites.

#### Database Tables & Migrations
- Migrations: `0048_step7n_resumes.py`, `0049_step7o_ats_runs.py`, and `0087_rewrite_resumes.py` (current schema).
- Tables:
  - `resumes` (UUID PK, `user_id` FK, `title`, `target_role`, `status`, `source`, `is_default`, `share_token`, `full_name`, `email`, `phone`, `location`, `linkedin_url`, `github_url`, `website_url`, `summary`, timestamps, `deleted_at`)
  - `resume_experiences` (UUID PK, `resume_id` FK, `job_title`, `company`, `location`, `start_date`, `end_date`, `is_current`, `bullets` JSONB, `sort_order`)
  - `resume_education` (UUID PK, `resume_id` FK, `degree`, `institution`, `field_of_study`, `start_year`, `end_year`, `grade`, `sort_order`)
  - `resume_skills` (UUID PK, `resume_id` FK, `skill_id` nullable FK to `skills`, `name`, `sort_order`)
  - `resume_ats_runs` (UUID PK, `resume_id` FK, `user_id` FK, `job_id` FK, `run_type` `ats|tailor`, `mode` `general|job`, `job_description`, `score`, `matched_keywords`, `missing_keywords`, `suggestions`)
- External FK references to `resumes.id`:
  - `talent_profiles.resume_id` (`talent_profiles_resume_fk`, `ON DELETE SET NULL`)
  - Note: `job_applications` uses `resume_file_id` -> `files.id` (verified in `backend/app/models/job_application.py`), though `0087_rewrite_resumes.py` conditionally checks for a legacy `resume_id` column.

---

### 1.2 What Works for Real vs. Mock/Broken/Missing, and DB Persistence

- **Saves to database? YES.** All CRUD operations (`POST`, `PATCH`, `DELETE`, `share`, `ats-runs`, `tailor`) persist to PostgreSQL/SQLite via SQLAlchemy async sessions.
- **What works for real:**
  - Full CRUD for resumes and nested `experiences`, `education`, `skills`.
  - Profile prefill from `users`, `talent_profiles`, and `talent_profile_skills`.
  - Public share token generation and unauthenticated read view.
  - Rule-based ATS scan (`ats_service.py`) and persisted `resume_ats_runs`.
  - Client-side PDF export (`jsPDF` in `resume-pdf.ts`) and browser print (`ResumeDocumentSheet`).
- **What is mock, fallback, or missing relative to `resume-engine`:**
  - **AI Tailoring (`tailor_service.py`):** Uses `ChatGroq` only when `GROQ_API_KEY` is configured; otherwise silently falls back to `_fallback_suggestions()` (string concatenation like appending `"Focused on delivering measurable outcomes with..."`). No bullet-rewrite endpoint or summary-generator endpoint exists.
  - **No server-side PDF rendering or templates:** No `render_pdf()`, no `list_templates()` (including India formats), no live debounced PDF preview.
  - **No `missing_fields()` check:** `profile-prefill` blindly copies fields; it does not compute missing fields required by a template/engine.
  - **Role guard gap:** `backend/app/routers/resumes.py` uses `Depends(get_current_user)` instead of `Depends(require_role(UserRole.jobseeker))`, meaning non-jobseeker roles (e.g. mentor, investor, employer) can currently call resume endpoints.
  - **No `mode: "tailored"` on the resume entity itself:** Tailoring only creates a `resume_ats_runs` suggestion record; there is no tailored resume mode tied to a target company/job.

---

### 1.3 Real User Data Stored & Format

- **Local workspace check:** No local SQLite `*.db` file exists in `backend/`.
- **Production/dev database format (if deployed):** Data is stored normalized across `resumes`, `resume_experiences` (with `bullets` as JSON array of strings), `resume_education` (string years `start_year`/`end_year`, `grade`), and `resume_skills` (ordered `name` strings + optional `skill_id`).
- **Impact:** Any existing rows in `resumes` + child tables can be cleanly mapped 1:1 into a new `resume_v2` JSON/structured payload or migrated via a read-only backfill script if needed.

---

### 1.4 Demo or Sample Data

- **None in the resume builder.** Both the frontend pages and backend services use real API calls and database queries with empty states when no resumes exist. (Note: `resume-form.tsx` has standard UI `placeholder` attributes like `"8.9 CGPA"`, which are form hints, not mock data.)

---

### 1.5 Parts Worth Reusing in the New Version

1. **Forma Design System (`frontend/components/ui/index.ts`):**
   - `AppShell`, `PageHeader`, `Card`, `Badge`, `Banner`, `Button`, `EmptyState`, `FilterChips`, `Modal`, `ProgressRing`, `SearchPill`, `Skeleton*`, `Switch`, `Tabs`, `ToastProvider`, `useToast`, `Icon`.
2. **Auth & Role Guards (`backend/app/core/dependencies.py`):**
   - `get_current_user` and `require_role(UserRole.jobseeker)` (note: enum value in `app/models/user.py` is `UserRole.jobseeker = "jobseeker"`).
3. **Profile Data Sources for Pre-fill (`backend/app/models/user.py`, `backend/app/models/talent.py`):**
   - `User`: `display_name`, `primary_email`, `phone`, `region`, `linkedin_url`, `github_url`, `website_url`, `headline`, `bio`, `education`.
   - `TalentProfile`: `headline`, `summary`, `current_location`, `total_experience_yrs`.
   - `TalentProfileSkill` + `Skill`: `skill_id`, `Skill.name`.
4. **LangChain / Groq Configuration (`backend/app/core/config.py`, `backend/app/services/tailor_service.py`):**
   - `GROQ_API_KEY`, `GROQ_MODEL` (`llama-3.3-70b-versatile`), and `langchain_groq.ChatGroq` pattern.
5. **Frontend Form & UX Patterns:**
   - The section structure in `resume-form.tsx` (experiences with bullet-per-line textarea, education, skill chips) and the job selector / paste-JD toggle pattern from `ats/page.tsx` and `tailor/page.tsx` can inform the new `/resume-v2` components without modifying the old files.

---

### 1.6 Recommendation

**Replace side-by-side (keep old builder untouched during B2–B4, migrate any existing user data if present, then switch navigation & deprecate old builder on approval).**

- **Why:** The existing builder's client-side `jsPDF` rendering, single hardcoded layout, and rule-based ATS/fallback-tailor are fundamentally incompatible with `resume-engine` (`render_pdf`, `list_templates`, `check_ats`, `missing_fields`, `AIWriter`).
- **Migration:** Because the existing schema (`resumes`, `resume_experiences`, `resume_education`, `resume_skills`) is clean and normalized, we can provide a one-way mapper/import from existing `resumes` rows into the new `resumes_v2` table (or JSONB document) if the target database contains real user data.
- **Safety:** Following `RESUME_INTEGRATION_RULES.md`, all new backend and frontend work will live on new routes (`/api/v1/resumes-v2`, `/jobseeker/resume-v2`) and a new table (`resumes_v2`), leaving the existing builder intact until verified and approved.

---

## 2. Target Architecture for Stage B2–B4

### 2.1 Folder Structure (New Files Only)

#### Backend (`backend/app/`)
- `models/resume_v2.py` — `ResumeV2` SQLAlchemy model (`resumes_v2` table: `id`, `user_id`, `title`, `mode` `normal|tailored`, `template_id`, `target_company`, `target_job_title`, `job_description`, `data` JSONB matching `resume-engine` schema, `ats_score`, `ats_report` JSONB, `created_at`, `updated_at`, `deleted_at`).
- `schemas/resume_v2.py` — Pydantic v2 schemas for CRUD, `RenderPdfRequest`, `AtsCheckRequest`, `MissingFieldsResponse`, `AiRewriteRequest`, `AiSummaryRequest`, `AiTailorRequest`, `TemplateInfo`.
- `services/resume_v2_service.py` — CRUD, ownership checks, profile-to-resume mapper, `resume-engine` integration (`render_pdf`, `list_templates`, `check_ats`, `missing_fields`, `AIWriter` backed by existing `GROQ_API_KEY`/`ChatGroq` config), and optional migration helper from legacy `resumes`.
- `routers/resumes_v2.py` — Thin FastAPI router under `/api/v1/resumes-v2` guarded by `require_role(UserRole.jobseeker)`.
- `alembic/versions/0091_resumes_v2.py` — Migration creating `resumes_v2` table and indexes.
- `tests/test_resumes_v2.py` — Happy path, validation, auth, wrong-role (`403`), wrong-owner (`403`), PDF render, ATS check, missing fields, AI actions.

#### Frontend (`frontend/`)
- `app/jobseeker/resume-v2/page.tsx` (+ `loading.tsx`) — Resume list & quick actions.
- `app/jobseeker/resume-v2/new/page.tsx` (+ `loading.tsx`) — Create flow (profile pre-fill + `missing_fields()` prompt + normal/tailored mode).
- `app/jobseeker/resume-v2/[id]/page.tsx` (+ `loading.tsx`) — Split-pane editor: form sections, template picker (with India formats), debounced live PDF preview, download PDF, ATS score panel, and AI buttons (rewrite bullet, summary, tailor to JD).
- `components/resume-v2/` — Modular components (`ResumeV2Editor.tsx`, `ResumeV2Preview.tsx`, `TemplatePicker.tsx`, `AtsPanel.tsx`, `MissingFieldsBanner.tsx`, `AiActionButtons.tsx`).
- `lib/api/resumes-v2.ts` — Typed API wrapper for `/api/v1/resumes-v2` (using the shared auth/refresh client).

### 2.2 Existing-File Changes Required (Requires Explicit Approval Before Editing)

Per `RESUME_INTEGRATION_RULES.md`, **no existing files will be edited without showing the exact diff and receiving approval**:
1. `backend/pyproject.toml` — Add pinned `resume-engine` dependency (exact path/version TBD).
2. `backend/app/models/__init__.py` — Import `ResumeV2` so Alembic autogenerate and SQLAlchemy metadata register it.
3. `backend/app/main.py` — Register `resumes_v2.router` under `settings.API_V1_PREFIX`.
4. *(Later, Stage B4/Cutover upon approval)* `frontend/components/jobseeker-sidebar.jsx` & `frontend/components/ui/AppShell.tsx` — Switch `Resumes` nav link from `/jobseeker/resumes` to `/jobseeker/resume-v2`.
5. *(Stage B5, append-only)* `BUILD_PLAN.md` & `PROGRESS.md`.
