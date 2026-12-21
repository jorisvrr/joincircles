<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Circles project rules

- Limit the public surface to early membership and privacy. Keep the SwiftUI project separate. Never imply that prototype concierge services are available.
- Read docs/DESIGN_SYSTEM.md before editing UI. Preserve Orbit geometry, tab order, native input semantics, safe areas and reduced motion. Check real renders on WebKit and Chromium.
- Keep shared validation in lib/application.ts. Update the version, migration, preview fixtures and privacy notice together as needed. Never edit a deployed migration in place.
- Keep privileged code under lib/server. All admin commands require verified Supabase identity with a one-time code (aal2) and database authorisation, and are recorded in intake.audit. The review room address (REVIEW_PATH) is never written in the repository, logs, emails or pull requests. Use parameterised SQL, private schema privileges and RLS. Keep approval separate from activation. A migration that adds records also adds them to the backup (docs/BACKEND.md).
- No applicant answers, screen captures of real records, CSVs, keys, auth tokens or private iOS assets in Git, logs or pull requests. Only use fabricated data in isolated tests. Never run the test harness on a hosted or shared database.
- Use npm ci, npm test, npm run build, npm run typecheck and the disposable browser suite in README.md. Review failure states as well as success.
- Keep production deployment and real collection gated on explicit founder approval. Do not create paid infrastructure without approval.
