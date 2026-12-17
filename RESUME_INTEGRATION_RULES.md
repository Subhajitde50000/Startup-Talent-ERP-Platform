# RESUME_INTEGRATION_RULES.md: building the new Resume Builder in the ERP

This file is for the ERP repo (Next.js frontend + FastAPI/PostgreSQL backend). Read it fully before any work. It is separate from existing agent/skill/design files: do not merge it into them and do not edit them.

## Goal
Build the Resume Builder for the **job seeker** role. The resume logic comes from the standalone `resume-engine` package (render_pdf, list_templates, check_ats, missing_fields, AIWriter). This repo only provides: API routes, database tables, and UI pages.

## Current state
The old resume builder has already been removed (commit "Remove old resume builder" on the `resume` branch). A backup of its data exists outside the repo; do not use it unless I ask. Build the new builder fresh with clean names:
- Table: `resumes` (plus any child tables you need)
- API: `/api/v1/resumes`, public share: `/api/v1/public/resumes/{share_token}`
- Pages: `/jobseeker/resumes`, `/jobseeker/resumes/new`, `/jobseeker/resumes/[id]`, public page `/resumes/share/[token]`
You may read the old code in git history (`git show <commit>:<path>`) for UX patterns, but never restore it wholesale.

## Protecting finished work (most important)
- Work only on the `resume` branch. Check it before every stage.
- Create NEW files for the resume feature. Never edit, overwrite, move, rename or delete any other existing file, page or component.
- If an existing file must change (router registration, navigation link, DB models import, requirements, generated API types), STOP, show me the exact diff, and wait for my approval.
- Exceptions that need no approval but must be append-only: add this feature to `BUILD_PLAN.md` and `PROGRESS.md`.
- Never touch finished pages, the design skill files, or redesign anything. Do not build "example pages" for other features.
- No demo or sample data anywhere in the app code.
- Never run a migration against production.

## Reuse, do not rebuild
- Use the existing authentication, user and profile models, and `require_role(UserRole.jobseeker)` on every resume endpoint (public share is the only unauthenticated endpoint).
- Use the existing Forma design system (tokens, components, CSS utilities). Do not introduce a new design direction or UI library. Find them first and list what you will reuse.
- Use the existing database setup and Alembic. Check the latest migration head before numbering a new one. Add one migration for the new tables.
- Use the existing LangChain/Groq setup from config. Pass the app's own chat model into the engine: `AIWriter(llm=...)`. Do not add a second AI client. If AI is not configured, return a clear "AI not configured" error. Never generate fake fallback text.
- Install `resume-engine` as a pinned dependency (path or version I give you). Never copy its code into this repo. Check the backend Python version is 3.12+ (RenderCV needs it); if not, report it and stop.

## Features the new builder must cover
- Create, list (search, filter, sort), get, update, soft-delete, own resumes only.
- Pre-fill from the job seeker's profile; ask only for fields `missing_fields()` reports.
- Template picker (including India formats), live preview (debounced PDF render), download PDF.
- ATS score panel (`check_ats`, with or without a job description).
- AI buttons: rewrite bullet, write summary, tailor to job description.
- `mode: "tailored"` (resume shaped around a target company/job) in addition to the normal mode.
- Share link with a public read-only page, and revoke.
- Default resume, linked through `talent_profiles.resume_id` (the old foreign key was dropped and the column kept; re-add the foreign key to the new `resumes` table in the new migration).
- Attach a resume to a job application. Job applications store `resume_file_id` pointing to the `files` table, so the likely design is: render the PDF and save it as a file. Propose the design in B1 and wait for my approval before coding it.
- Clear loading, error and empty states. Mobile-friendly.

## Stages (one at a time; stop and report after each)
B1 Re-check the ERP repo in its current state (old builder removed). Rewrite `docs/RESUME_INTEGRATION_PLAN.md` for the clean-name plan: folder structure, auth and role checks, profile fields for pre-fill, design system components to reuse, the engine install path, how to save a rendered PDF as a file for job applications (propose options, recommend one), existing-file changes needed (list only). No code changes except that plan file.
B2 Backend: new `resume` module (router, schemas, service, models), migration, endpoints (CRUD, search/filter, render PDF, ATS check, missing fields, AI actions, share, default resume, attach to application after my approval), profile-to-resume mapper, tests. Existing-file edits only after my approval.
B3 Frontend: resume list, create flow, editor, preview, template picker, public share page, default-resume control, API client wrapper. Use the design system. New files only; navigation edits after my approval.
B4 Frontend: ATS panel, AI buttons, tailored mode, missing-details prompts, job application attach flow.
B5 Update `BUILD_PLAN.md` and `PROGRESS.md` (append only). Run all tests, lint, type check, and give me a manual walkthrough checklist as a job seeker.
B6 License and dependency check (flag non-MIT/Apache/BSD), final report listing every file created and every existing file changed.

## After every stage
Run the app and the tests, fix errors yourself, commit with a clear message, then give a short summary and the exact commands to run it.
