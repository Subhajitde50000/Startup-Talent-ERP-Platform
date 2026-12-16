# RESUME_INTEGRATION_RULES.md: adding the Resume Builder to the ERP

This file is for the ERP repo (Next.js frontend + FastAPI/PostgreSQL backend). Read it fully before any work. It is separate from existing agent/skill/design files: do not merge it into them and do not edit them.

## Goal
Add a Resume Builder for the **job seeker** role. The resume logic comes from the standalone `resume-engine` package (render_pdf, list_templates, check_ats, missing_fields, AIWriter). This repo only provides: API routes, a `resumes` table, and UI pages.

## Protecting finished work (most important)
- Work only on the `resume` branch (the feature branch for this work). Check it before every stage.
- Create NEW files only. Never edit, overwrite, move, rename or delete an existing file, page or component.
- If an existing file must change (router registration, navigation link, DB models import, requirements), STOP, show me the exact diff, and wait for my approval.
- Exceptions that need no approval but must be append-only: add this feature to `BUILD_PLAN.md` and `PROGRESS.md`.
- Never touch finished pages, the design skill files, or redesign anything. Do not build "example pages" for other features.
- No demo or sample data anywhere in the app code.

## An existing resume builder is already in this ERP
Do not edit or delete it at first. Replace it with the side-by-side method:
1. Audit it in B1 (see the B1 prompt): its routes, components, API calls, database tables, stored data, AI calls and any demo/sample data. Say what is working, what is mock/non-functional, and what is worth reusing (for example form sections or UI components).
2. Build the new version on NEW routes (for example `/resume-v2`) and a NEW table. Leave the old routes, components and tables untouched.
3. If the old builder stores real user data, write a migration/mapper from the old format to the new schema. Keep the old data until I confirm the new version has it.
4. The owner has decided the old builder will be fully removed and replaced by the new one. This happens only in Stage B7 (final cleanup), after the new version is tested and I approve. Until then the old builder stays untouched and available for rollback.
5. In B7, never delete old Alembic migration files. Add a NEW migration that drops the old tables and fixes foreign keys (for example `talent_profiles.resume_id`). Follow the B7 stage steps exactly.

## Reuse, do not rebuild
- Use the existing authentication, user and profile models and the existing role checks (job seeker role only).
- Use the existing Forma design system (tokens, components, CSS utilities). Do not introduce a new design direction or UI library. Find them first and list what you will reuse.
- Use the existing database setup and migration tool. Add one migration for the new table(s).
- Use the existing LangChain setup/config for AI. Do not add a second AI client.
- Install `resume-engine` as a pinned dependency (path or version I give you). Never copy its code into this repo. Check the backend Python version is 3.12+ (RenderCV needs it); if not, report it and stop.

## Behavior requirements
- Pre-fill from the job seeker's profile; ask only for fields `missing_fields()` reports.
- Resume page: template picker (including India formats), live preview (debounced PDF render), download PDF, ATS score panel, AI buttons (rewrite bullet, summary, tailor to job description).
- Support `mode: "tailored"` (resume shaped around a target company/job) in addition to the normal mode.
- Users can only access their own resumes.
- Clear loading, error and empty states. Mobile-friendly.

## Stages (one at a time; stop and report after each)
B1 Read the ERP repo. Write `docs/RESUME_INTEGRATION_PLAN.md`: folder structure, auth and role checks, profile model fields, design system components to reuse, where routes and pages should go, the existing-file changes you would need (list only). No code changes.
B2 Backend: new `resume` module (router, schemas, service), `resumes` table and migration, endpoints (create/list/get/update/delete, render PDF, ATS check, missing fields, AI actions), profile-to-resume mapper. Tests. Existing-file edits only after my approval.
B3 Frontend: new job seeker routes and components for resume list, editor, preview, template picker. Use the design system. New files only.
B4 Frontend: ATS panel, AI buttons, tailored mode, missing-details prompts.
B5 Update `BUILD_PLAN.md` and `PROGRESS.md` (append only). Run all tests, lint, type check, and a full manual walkthrough as a job seeker.
B6 License and dependency check (flag non-MIT/Apache/BSD), final report listing every file created and every existing file changed.
B7 Remove the old resume builder. Start this stage ONLY when I explicitly say "start B7". Before starting, confirm with me that: the new builder is tested as a job seeker, any real old resumes are migrated and checked (or there are none), and the new version covers share links, the default-resume link on talent profiles, and how a resume attaches to a job application. Then:
  1. List every old file, route, API endpoint and table that would be removed, plus every existing file that must be edited (navigation links, `main.py`, `models/__init__.py`, imports). Wait for my "yes".
  2. Before dropping anything, export the old tables (`resumes`, `resume_experiences`, `resume_education`, `resume_skills`, `resume_ats_runs`) to a backup file and tell me where it is.
  3. Keep old public share links working (migrate the tokens or redirect them to the new public page).
  4. Move or redirect so the old paths (`/jobseeker/resumes`, `/api/v1/resumes`) serve the new builder, and update the navigation links (show each diff first).
  5. Remove the old frontend pages, components, `resume-pdf.ts`, old router, services, schemas, models and tests. Show me each existing-file edit as a diff before applying it.
  6. Add a NEW Alembic migration that drops the old tables and fixes or repoints `talent_profiles.resume_id`. Never delete old migration files.
  7. Run all tests, lint and type check, then do all of this in a separate commit so it can be reverted.

## After every stage
Run the app and the tests, fix errors yourself, commit with a clear message, then give a short summary and the exact commands to run it.
