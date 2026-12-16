# RESUME_INTEGRATION_RULES.md: adding the Resume Builder to the ERP

This file is for the ERP repo (Next.js frontend + FastAPI/PostgreSQL backend). Read it fully before any work. It is separate from existing agent/skill/design files: do not merge it into them and do not edit them.

## Goal
Add a Resume Builder for the **job seeker** role. The resume logic comes from the standalone `resume-engine` package (render_pdf, list_templates, check_ats, missing_fields, AIWriter). This repo only provides: API routes, a `resumes` table, and UI pages.

## Protecting finished work (most important)
- Work only on branch `feature/resume-builder`. Check it before every stage.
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
4. When I approve, switch the navigation link to the new routes (show me the diff first). Keep the old version available for rollback.
5. Delete the old builder only after I say so in a separate step. List every file and table that would be removed and wait for my confirmation.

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

## After every stage
Run the app and the tests, fix errors yourself, commit with a clear message, then give a short summary and the exact commands to run it.
