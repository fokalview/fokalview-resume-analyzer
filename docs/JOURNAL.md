# SagittaIQ Project Journal

This journal records the product's accumulated reasoning and operating history.
Entries are newest first. It is not a changelog: it explains why the work matters,
what was learned, and what still needs attention.

<!-- NEW_ENTRIES_BELOW -->

## 2026-12-29 14:13 ET - Three writing levels for writer codes

### Objective

Give the resume writer three levels, each unlocked by its own kind of code:
Writer AI, Pro (Claude Haiku) and Premium (Claude Sonnet). Codes stay random, but
each one starts with its level.

### What Changed

- **Levels:** each writer code has a level, stored in a new `tier` column
  (migration 0023, additive, default `writer`).
  - Writer AI: free Cloudflare Workers AI
    (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`).
  - Pro: Claude Haiku (`claude-haiku-5-5`).
  - Premium: Claude Sonnet (`claude-sonnet-5-5`).
  - `WRITER_MODEL_WRITER`, `WRITER_MODEL_PRO` and `WRITER_MODEL_PREMIUM` change
    one level's model. `WRITER_AI_PROVIDER` and `WRITER_AI_MODEL` are no longer
    read. The writer's OpenAI request paths were removed because no level uses
    them.
- **Codes:** `WRITER-`, `PRO-` or `PREMIUM-` plus 12 random characters. The
  prefix is only a label; the stored level decides which AI writes. Codes from
  the first version (`SIQ-`) still work, as Writer AI codes. People can type a
  code with or without its prefix.
- **No silent downgrade:** without the Claude key, a Pro or Premium code is
  refused with `WRITER_LEVEL_UNAVAILABLE` and isn't used up. It never falls back
  to the free model. Updating a draft uses the level of the code that wrote it.
- **Admin:** **Writer codes** has a level picker and shows each code's level and
  AI. It warns when Pro and Premium can't run because `ANTHROPIC_API_KEY` is
  missing (`claudeReady` in the list response).
- **Writer page:** the result says which level wrote it, and the code hint
  explains the prefixes.
- **Radio buttons:** the template and level pickers now undo the global 48px,
  full-width input size, so each radio button lines up with its label.
- **Production database:** migration 0023 was applied to the production D1
  database at about 14:27 ET from the Cloudflare D1 console, before this code
  deployed. A Time Travel bookmark was recorded first:
  `000002db-00000000-00005150-5bf49f6715bad56b25e26d3919e616dd`. The `tier`
  column was confirmed (TEXT, NOT NULL, default `'writer'`). There were no writer
  codes yet, so no old `SIQ-` codes exist in production.

### Why

Levels let the owner hand out free codes widely and keep the paid Claude models
for people who need the strongest writing, with the cost of each code bounded by
its uses. Refusing instead of downgrading keeps the promise a Premium code makes.

### Verification

- `npm run test:coverage`: 188 tests pass, with 93.0% line coverage. New tests
  cover:
  - the code format for each level, and typed codes with or without a prefix,
    including old `SIQ-` codes
  - the right model for each level, for first drafts and for updates
  - model overrides per level
  - Pro and Premium refused without the key, with no use counted
  - level validation in the admin endpoint, and the `claudeReady` flag
  - a code stored before migration 0023 becoming a Writer AI code
- Mutation checks confirmed that the tests catch:
  - the level ignored when writing or when updating
  - Pro writing with Sonnet
  - Pro falling back to the free model
  - Premium codes labeled `PRO-`
  - Claude always reported as ready
  - an unknown level accepted
- `npx playwright test`: 130 browser tests pass, including the admin making a
  Premium code and the writer page naming the level.
- `npm run build`, `npm run pages:check` and `npm run extension:package` pass.

### Risks And Open Questions

- Any new database setup must run migration 0023 before this code deploys.
  Without the `tier` column, the writer says it isn't set up.
- Pro and Premium haven't run against the live Claude API yet. Check one real
  draft of each after release.
- Writer AI shares the free daily Workers AI allowance with the review.

## 2026-12-29 11:44 ET - Resume writer with writer codes and Word download

### Objective

Let SagittaIQ write an updated resume from a saved review, with the recommended
changes applied. Unlock it with secret codes that are random, tied to an
account and logged. Deliver the result as a Word file plus an on-screen preview,
in ATS-friendly templates. Ask short questions about missing information and
write the person's answers back into the resume.

### Completed

- **Writer:** the report has a new **Resume writer** tab, backed by
  `POST /api/resume-writer`. It rewrites the resume behind a saved review, using
  the review's improvements and keyword gaps.
- **No invented facts:** the instructions forbid new employers, titles, dates,
  skills or numbers. What the resume can't support goes to a "gaps" list as a
  question for the person.
- **Check against the original:** a code check then compares the draft with the
  original resume. It flags:
  - numbers that aren't in the original
  - job keywords the review said were missing
  - job titles and employers that aren't in the original
  - skills-list items that aren't in the original

  Flagged details are highlighted in the preview.
- **Questions and answers:** a **Fill in what's missing** area.
  - Before the first draft, it asks about the review's high-priority
    improvements and the job keywords the resume doesn't show.
  - After a draft, it asks about whatever the writer still couldn't back up.
  - The writer uses answers as facts. **Add my answers to the resume** rewrites
    the draft with every answer so far.
  - That update doesn't use the code, and each draft can be updated 3 times
    within a day. A one-statement reservation keeps parallel requests within
    that limit.
  - Blank answers and a plain "no" are dropped. Answers are never stored.
- **Templates:** three original templates (Classic, Modern, Compact). They are
  SagittaIQ's own designs, with no copied university templates or names.
  - One column, real Word headings and bullet lists, dates on a right tab stop.
  - No tables, text boxes, images, headers or footers.
  - The Word file is built in the browser from the draft. The template can be
    changed without writing again.
  - The file's author is the person, not SagittaIQ.
- **Writer codes:** made in `/admin` → **Writer codes**.
  - Each code is random: `SIQ-` plus 12 characters, with no look-alike
    characters.
  - Only its SHA-256 hash is stored, and the code is shown once.
  - A code made for an email works only for that verified email. A code made
    without one is claimed by the first account that uses it.
  - Uses and expiry are limited, and a code can be turned off.
  - Every attempt is logged in `resume_writer_events`.
- **Counting uses:** one conditional update counts a use before writing, so two
  requests can't share the last use. Failures give the use back. Ten wrong codes
  in a day pause attempts for that account. A used-up code can still finish the
  drafts it made; a turned-off or expired code can't.
- **The writer's AI:** chosen separately from the review's AI. The writer uses
  Claude when `ANTHROPIC_API_KEY` is set (`claude-haiku-5-5` by default, with
  structured JSON output). Otherwise it uses Workers AI's free allowance
  (`@cf/meta/llama-3.3-70b-instruct-fp8-fast` in JSON mode).
  `WRITER_AI_PROVIDER` and `WRITER_AI_MODEL` override the choice.
- **Production database:** migration 0022 was applied to the production D1
  database at 12:53 ET from the Cloudflare D1 console. A Time Travel bookmark
  was recorded first: `000002d9-00000000-00005150-244da5e26bdead9ab107aec056d28220`.
  Both tables and all four indexes were confirmed, and no existing table
  changed.
- **Other changes:**
  - `readAiConfig` moved to `functions/lib/ai-config.js`, shared by the review
    and the writer.
  - The writer and code endpoints reject cross-site writes like the other
    candidate and admin endpoints.

### Why

The review already tells people what to change. Writing the change for them is
the step most likely to save them time. It is also the step most likely to go
wrong if an AI pads a resume. So the safeguards come from the code itself:
- the AI is told to use only facts from the person's resume
- a separate code check compares the draft with that resume
- the person sees what was flagged, and what couldn't be added, before sending

Codes keep AI cost bounded and let the owner choose who gets the writer during
the beta.

### Verification

- `npm run test:coverage`: 180 tests pass, with 92.7% line coverage. New tests
  cover:
  - code format and how typed codes are read
  - admin access, and that codes and emails are stored only as hashes
  - email binding and first-account claiming
  - turned-off, expired and used-up codes
  - the race for the last use, and use refunds
  - the daily limit on wrong codes
  - the Claude, Workers AI and OpenAI request formats
  - the original-resume check
  - Word package structure, reading order, escaping, page size and margins
- Mutation checks confirmed that the tests catch:
  - a removed use limit
  - a missing refund or email check
  - storing a code or email in plain text
  - an ignored Claude stop reason
  - a provider setting that is ignored
- `npx playwright test`: 128 browser tests pass. New ones cover the writer flow
  and Word download (each XML part parsed by the browser), template switching
  without a second request, a refused code, 320px and 390px layouts, the
  scroll position after writing, and the admin code flow against the local D1.
- The sample Word files passed Office Open XML schema validation and rendered
  correctly in LibreOffice for all three templates.
- `npm run build` and `npm run pages:check` pass.

### Risks And Open Questions

- The free Workers AI model writes less well than Claude. Cloudflare says its
  JSON mode can fail; when it does, the person's use is given back.
- The Claude structured-output request matches Anthropic's documented format
  but has not yet run against the live API. Check one real draft after the key
  is added.
- The original-resume check matches words, so it can flag a fair rewording (for
  example "MS Excel" for "Microsoft Excel"). It flags these and never removes
  them.

### Next Steps

- After the deploy, make a code for the owner's account and write a test
  resume from a saved review.
- Decide between free Workers AI and Claude for the writer. To use Claude, add
  `ANTHROPIC_API_KEY` as a production secret.

## 2026-12-29 06:25 ET - Send signup notices to more than one address

### Objective

Send the new-signup notice to both sagittaiq@gmail.com and mikal@fokalview.com.

### Completed

- `OWNER_NOTIFY_EMAIL` accepts several addresses separated by commas or
  semicolons. Each gets the notice; repeats and blank entries are dropped.
- `sendEmail` accepts a list of recipients (Resend allows up to 50).

### Why

A single setting with a comma list keeps the owner notice configurable from
the dashboard without a new variable per inbox. Before this change, a comma list
was sent to Resend as one invalid address.

### Verification

- `npm run test:coverage`: 148 tests pass, including a new test that the notice
  goes to every listed address once.
- `npm run build` and `npm run pages:check` pass.

### Risks And Open Questions

- The setting only takes effect on the next deployment after it changes.

### Next Steps

- Set `OWNER_NOTIFY_EMAIL` to `sagittaiq@gmail.com, mikal@fokalview.com` in
  production, deploy, and confirm both inboxes get the next signup notice.

### References

- Commit: pending review
- Migration: none
- Relevant files: `functions/lib/email.js`, `functions/api/waitlist.js`,
  `tests/invite-email.test.mjs`

## 2026-12-14 23:45 ET - Invite waitlist contacts, send automatic emails, steady sign-in

### Objective

Give the owner one step to move an approved waitlist contact into SagittaIQ,
email people automatically when they join and when they are invited, and fix
the WorkOS sign-in problems that made login feel unreliable.

### Completed

- The admin contact drawer has **Invite to SagittaIQ**. It creates or reuses a
  WorkOS invitation, emails a SagittaIQ welcome with the sign-up link through
  Resend, and records Contacted with a dated note. If the email fails, the admin
  still gets the link to copy. Existing account holders are not emailed.
- Joining the waitlist sends a thank-you and, when configured, an owner notice.
  Email is optional and never blocks a signup.
- Sign-in no longer requires the beta code, so returning users can sign in on any
  device. `/api/access` answers 410 unless `LEGACY_BETA_ACCESS=on`.
- Sign-in fixes: a callback without our state (sign-in started from a WorkOS
  invitation page) restarts sign-in once instead of failing; sign-in on another
  host moves to the main origin first; the API middleware renews an expired
  access token for every route, not only `/api/auth/session`; logout ends the
  WorkOS session even with an expired token; failures return readable messages
  on the home page; refresh retries once when WorkOS reports contention; the
  WorkOS client and its key cache are reused within a worker isolate.
- The app keeps the current session through a transient check failure and
  re-checks when the tab becomes visible or the device comes back online.
- The browser-test helper `unlockWorkspace` waits until the admin code is stored.
  A test could reload before the summary request finished and land on the
  sign-in screen; it failed about 1 run in 10 on a large local database.

### Why

Invitations keep SagittaIQ invite-only while WorkOS owns accounts, passwords and
verification. The owner chose Resend: Cloudflare Email Service needs the Workers
Paid plan to send to arbitrary recipients, while Resend's free plan covers
current volume and WorkOS can later use it as a custom email provider. No
`Invited` outreach status was added, because the `waitlist_outreach` CHECK
constraint would need a migration; Contacted plus a dated note records the same
fact without one.

### Verification

- `npm run test:coverage`: 147 tests pass with 92% line coverage, including
  `tests/auth-flow.test.mjs` (11) and `tests/invite-email.test.mjs` (7), which
  mock WorkOS and Resend.
- `npm run build`, `npm run pages:check` and `npm run extension:package` pass.
- The full Playwright suite against local Pages and D1 passed (120 tests),
  including a new admin invite test. The reload test passed 20 of 20 repeats
  after the helper change.
- Not yet verified in production: real WorkOS invitations and Resend delivery
  need the production keys and a verified sending domain.

### Risks And Open Questions

- Until the WorkOS sign-in endpoint is set to `/api/auth/login`, a person who
  signs up from an invitation link is sent through sign-in once more.
- If the WorkOS invitation email is turned off, invitees who choose a password
  may be asked to confirm their email with a code.
- Resend's free plan allows 100 emails a day (December 2026).
- `TERMS_AND_PRIVACY.md`, `AI_API_SETUP.md` and `edge-extension/README.md`
  still mention entering a beta access code. The in-app consent line now reads
  "By signing in"; the terms wording needs the owner's review.

### Next Steps

- Verify `sagittaiq.com` in Resend, add the email settings and the WorkOS
  sign-in endpoint, deploy, and run the test in `DEPLOY_CLOUDFLARE.md`.

### References

- Commit: pending review
- Migration: none
- Relevant files: `functions/api/admin/invite.js`, `functions/lib/email.js`,
  `functions/lib/email-templates.js`, `functions/api/auth/`,
  `functions/api/_middleware.js`, `functions/lib/workos.js`,
  `src/components/InviteButton.tsx`, `src/screens/WelcomeScreen.tsx`

## 2026-11-04 07:47 ET - Make waitlist contacts usable for follow-up

### Objective

Make saved waitlist information explicit and usable for contacting people. The
old intake discarded email addresses after hashing, and administrative views
omitted useful answers and displayed some missing numeric values as zero.

### Completed

- Added nullable readable email, phone, and selected answer snapshots to both
  waitlist tables in migration `0019_waitlist_contact_details.sql`.
- New submissions retain normalized email and supplied phone, preserve full
  supported answers, and reject writes if contact storage has not been migrated.
- Protected admin views show contact links, contact preference, complete labeled
  answers, notes, and explicit missing-value labels. JSON and formula-safe CSV
  exports include all returned records, with the latest-1,000-record limit shown.
- Follow-up matching uses exact contact IDs or email, never shared domains, and
  remains correct when a search hides the matching follow-up response.
- Public forms explain contact retention, collect a number when Phone is chosen,
  and acknowledge requests as received rather than already approved.
- Applied only the six additive 0019 statements to the inspected production D1
  schema after recording a Time Travel bookmark. Verified three new columns per
  table and unchanged counts: two signups and two follow-up records. No migration
  ledger existed, so no historical migration entries were fabricated.

### Verification

Real SQLite regressions cover all supported INSERT variants, old-row preservation,
schema guards, contact validation, protected admin access, exact matching, missing
versus zero values, full exports, and spreadsheet formula handling. The coverage
gate, TypeScript/Vite build, Pages Functions compilation, local D1 migration and
safe migration rerun passed. Two real local browser checks passed: signup through
protected admin detail and CSV download, and the follow-up retention notice. The
full GitHub quality workflow also passed, including its browser suite. The final
deployment commit is tracked with the release pull request.

### Risks And Next Steps

Existing hashes do not reveal the original address. Historical records retain
their other data and show an explicit missing-email label; recovery needs a
separate verified source or resubmission. Internal hashes and identity salts are
unchanged. Contact information remains behind the existing admin access control.
Deploy the matching code after the schema update and verify the production commit.

### References

- [Contact handling and deployment](WAITLIST_CONTACTS.md)
- [Database reference](DATABASE.md)
- Migration: `0019_waitlist_contact_details.sql`
- Regression tests: `tests/waitlist-contact.test.mjs`

## 2026-09-24 - Add Chrome job capture and reviewed website import

Added a separate Manifest V3 Chrome extension with on-demand extraction from
JobPosting JSON-LD and visible posting text. It captures the complete opportunity
context, separates required/preferred qualifications, and leaves unknown fields
blank. Users review/edit before sending; one local draft can also be exported.

A bounded, versioned URL-fragment handoff imports into the website without placing
job text in server request URLs. The app removes the fragment, preserves the draft
through verified sign-in in per-tab session storage, and requires an explicit save.
No extension credentials or direct cloud write are introduced. Job-context limits
are aligned at 30,000 characters so longer captured descriptions reach evaluation;
this can increase AI input usage per analysis.

Added extraction fixtures, malformed/ambiguous input checks, Unicode payload tests,
website handoff tests, an installed-extension browser test, package tooling, privacy
notices, and store listing/image tooling. See [CHROME_EXTENSION.md](CHROME_EXTENSION.md)
for verification scope, installation, and publication prerequisites. No store
submission or production deployment was performed.


## 2026-09-24 - Repair candidate isolation and reproducible development

Candidate APIs now require verified WorkOS sessions; shared invitation codes and
claimed email/device headers cannot access candidate records. New opportunity IDs
are owner-scoped while existing owned IDs and verified email-linked user records
remain compatible. Keep the existing identity salt unchanged.

Fixed optional upload fields that broke TypeScript, short technology matching
(Go, R, C#, AI), and duplicate-column migration startup. Historical SQL remains
unchanged; preparation adapts only the known duplicate additions to the inspected
schema. Local APIs now run the production Pages Functions. Added a pinned lockfile,
CI, security/SQLite/scoring regression tests, and browser checks.

Extension direct cloud sync is disabled pending verified extension auth; local
jobs/export and website handoff remain available. Verification and residual limits
are recorded in [REPAIR_VALIDATION.md](REPAIR_VALIDATION.md). No production database,
deployment, real invitation, or paid AI service was used for this repair.


## 2026-06-08 - Added Guided Beta Process Carousel

### Objective

Explain the complete beta experience before a new user submits the access form,
so the WorkOS invitation and return-to-sign-in steps do not feel unexpected.

### Completed

- Added a seven-step onboarding carousel to the public beta entry page.
- Explained beta-code verification, WorkOS invitation acceptance, verified
  sign-in, resume upload, target-job analysis, opportunity tracking, and report
  download.
- Added manual previous, next, direct-step, and final start controls.
- Connected the final start action directly to the beta access form.
- Added keyboard-focus states, screen-reader labels, live step announcements,
  dark-mode styling, and responsive mobile controls.
- Kept the carousel manually controlled instead of auto-rotating so users can
  read it at their own pace.

### Why

The authentication and product workflow is technically sound but includes
multiple systems and actions. Explaining the journey before entry reduces
confusion, makes the invitation step feel intentional, and sets expectations for
the value users receive after verification.

## 2026-06-08 - Completed Post-Authentication Level 7 Website Review

### Objective

Evaluate SagittaIQ as a senior product, UX, security, and enterprise-platform
reviewer after implementing the beta admission gate and WorkOS authentication.

### Assessment

- SagittaIQ is now a serious workforce intelligence MVP rather than only a resume
  scoring tool.
- The strongest product advantage is the connected data loop across resume
  readiness, opportunity tracking, candidate activity, follow-ups, outcomes, and
  institutional reporting.
- The product is suitable for a controlled student beta, mentor demonstrations,
  and early institutional pilot conversations.
- The product is not yet ready to be represented as a fully mature enterprise
  platform or sold through a high-value institutional procurement process without
  additional security, governance, authorization, and UX work.

### Ratings

- Enterprise SaaS product maturity: approximately `6.8 / 10`.
- Solo-built MVP quality: approximately `8.0 / 10`.
- Proof that the product concept and data model are real: approximately `8.5 / 10`.

### What Is Working

- The candidate workflow produces useful resume and opportunity intelligence.
- Candidate actions feed an increasingly valuable institutional analytics layer.
- The beta gate, disabled public registration, WorkOS verified identity, and
  controlled sessions materially improved the authentication posture.
- D1 persistence, relational identifiers, opportunity history, deterministic
  readiness scoring, and the admin dashboard provide a strong MVP foundation.

### Highest-Priority Gaps

- Simplify and clearly explain the beta gate, invitation, verified sign-in, resume
  analysis, and opportunity tracking journey.
- Store recoverable email only through protected encryption while retaining hashes
  and domains for matching and analytics.
- Add tenant-scoped role-based authorization, admin audit logs, and institution
  boundaries before onboarding multiple schools.
- Add rate limiting, per-cohort admission controls, and an invitation ledger.
- Reorganize the admin experience around decisions and workflows instead of a
  long collection of metrics.
- Add automated build, test, accessibility, and deployment quality gates.

### Product Positioning Decision

SagittaIQ should not lead with "AI resume scoring." Resume scoring is a candidate
feature and an acquisition wedge. The stronger positioning is:

> A workforce intelligence platform that helps institutions understand candidate
> readiness, job-search behavior, and career outcomes using real resume,
> opportunity, and follow-up data.

### Next Milestone

Move from a strong controlled-beta product toward an institution-ready pilot by
finishing protected email storage, tenant and role authorization, onboarding
clarity, admin information architecture, and a polished seeded-data demonstration.

## 2026-06-08 - Made The Beta Gate Required Before WorkOS Login

### Decision

The legacy SagittaIQ beta form is now the required admission gate before WorkOS
authentication. WorkOS remains the system that verifies identity and creates the
authenticated session.

### Final Beta Entry Flow

1. The user enters the SagittaIQ beta access code, email address, and PIN.
2. SagittaIQ validates the submission and issues a signed, HTTP-only, seven-day
   beta-admission cookie.
3. SagittaIQ creates or reuses the user's WorkOS invitation.
4. New users accept the emailed invitation and create their verified account.
5. Returning verified users are redirected from the beta gate to WorkOS sign-in.
6. Direct visits to `/api/auth/login` without a valid beta-admission cookie are
   redirected back to the SagittaIQ beta gate.

### Why

This prevents users from reaching the WorkOS login flow unless they possess the
beta code and valid PIN, while still avoiding manual WorkOS invitations. It also
removes immediate temporary access from new beta submissions so verified identity
becomes the normal application entry path.

### Security Notes

- The beta-admission cookie is signed with HMAC and cannot be safely forged by
  simply editing browser cookie values.
- Public WorkOS sign-up remains disabled.
- The admission cookie does not replace the WorkOS session; it only permits the
  user to begin verified authentication.

## 2026-06-08 - Automated Beta-Code WorkOS Invitations

### Objective

Remove the need to manually approve every beta user in the WorkOS dashboard while
keeping public account registration disabled.

### Implemented Flow

1. A user enters the valid SagittaIQ beta access code, email address, and PIN.
2. SagittaIQ validates the existing beta access rules and stores the temporary
   email-linked profile.
3. SagittaIQ checks WorkOS for an existing account or pending invitation.
4. If no account or pending invitation exists, SagittaIQ automatically sends a
   seven-day WorkOS invitation to the submitted email.
5. The user can continue into the temporary beta immediately and use the emailed
   invitation to create a verified account.
6. Existing WorkOS users are sent directly to verified sign-in.

### Security And Operating Decision

- Public WorkOS sign-up remains disabled.
- The shared beta code authorizes the invitation.
- The emailed invitation verifies control of the submitted email address.
- Pending invitations are reused rather than duplicated, preventing repeat beta
  submissions from sending invitation spam to the same address.
- The current beta flow remains available if WorkOS invitation delivery fails.

### Remaining Hardening

- Add rate limiting before sharing the beta code broadly.
- Replace the shared beta code with per-pilot or per-cohort invitation codes.
- Add invitation status and revoke controls to the SagittaIQ admin interface.

## 2026-06-08 - Deployed And Verified Initial WorkOS Authentication

### Deployment

- Applied D1 migration `0016_workos_verified_identity.sql` and verified the
  `workos_user_id`, `auth_provider`, and `verified_at` columns.
- Disabled public WorkOS sign-up for the controlled beta.
- Committed and pushed the initial verified-account implementation in commit
  `26e8254`.
- Cloudflare automatically deployed the commit to `https://sagittaiq.com`.

### Production Verification

- `/api/health` returned HTTP 200.
- `/api/auth/session` returned the expected HTTP 401 without a session cookie.
- `/api/auth/login` returned HTTP 302 to WorkOS AuthKit.
- The production login redirect used
  `https://sagittaiq.com/api/auth/callback`.
- The login endpoint issued a secure, HTTP-only, SameSite=Lax CSRF state cookie.

### Remaining Human Verification

- Complete one hosted AuthKit sign-in.
- Confirm callback creates or links the expected D1 user.
- Confirm the UI displays **Verified account** and the existing candidate ID.
- Confirm session refresh and logout complete successfully.

## 2026-06-08 - Implemented Initial WorkOS Verified-Account Path

### Completed

- Confirmed the Cloudflare production environment contains correctly named
  encrypted `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, and `WORKOS_COOKIE_PASSWORD`
  secrets.
- Added the WorkOS Node SDK and Cloudflare `nodejs_compat` configuration.
- Implemented server-side login, callback, session-refresh, and logout endpoints.
- Added CSRF state validation to the hosted authentication redirect flow.
- Added secure HTTP-only, SameSite=Lax sealed-session cookies.
- Added background session refresh before the five-minute access token expires.
- Added D1 migration `0016_workos_verified_identity.sql`.
- Added account linking that reuses an existing email-linked SagittaIQ user and
  candidate ID when possible.
- Added verified-account sign-in and sign-out controls while preserving the
  temporary beta code and PIN flow during migration.
- Allowed verified sessions to access the core analysis, opportunity, resume
  history, and current-user endpoints.

### Rollout Decision

Verified WorkOS authentication is being introduced as an additional access path
before removing the existing beta gate. This makes the rollout reversible and
protects existing candidate records while identity linkage is tested.

### Verification

- New JavaScript endpoint files passed Node syntax checks.
- `git diff --check` passed with only expected Windows line-ending warnings.
- A complete local TypeScript/Vite build could not be run because npm is not
  installed in the local execution environment. Cloudflare's deployment build
  must be reviewed before production testing.

### Required Before Production Login Test

- Apply `migrations/0016_workos_verified_identity.sql` to the production D1
  database.
- Confirm public WorkOS sign-up is disabled for the controlled beta.
- Deploy and verify the Cloudflare build.
- Test existing beta access, verified sign-in, callback, session refresh, linked
  candidate identity, and logout.

## 2026-06-08 - Stored WorkOS API Key In Cloudflare

### Completed

- Created the first WorkOS API key for the SagittaIQ web application.
- Stored the key in Cloudflare as the encrypted `WORKOS_API_KEY` secret.
- Kept the key out of chat, screenshots, source control, and frontend code.

### Next Steps

- Add `WORKOS_CLIENT_ID` using the SagittaIQ WorkOS application client ID.
- Generate and add `WORKOS_COOKIE_PASSWORD` as an encrypted Cloudflare secret.
- Implement and test the server-side authentication endpoints.

## 2026-06-08 - Completed WorkOS Application Redirect And Session Configuration

### Completed

- Configured the production AuthKit callback as
  `https://sagittaiq.com/api/auth/callback`.
- Configured the local development callback as
  `http://localhost:5173/api/auth/callback`.
- Configured the production sign-out destination as `https://sagittaiq.com/`.
- Configured the local sign-out destination as `http://localhost:5173/`.
- Configured the application homepage as `https://sagittaiq.com/`.
- Configured the sign-in endpoint as `https://sagittaiq.com/api/auth/login`.
- Set the maximum session length to 7 days.
- Kept the access-token duration at 5 minutes.
- Set the inactivity timeout to 12 hours.

### Decisions

- Keep WorkOS CORS allowed web origins empty because SagittaIQ will authenticate
  through server-side Cloudflare Pages Functions rather than calling WorkOS
  directly from the browser.
- Leave the application-level Sign-up URL, User invitation URL, and Password reset
  URL unset while hosted AuthKit manages those experiences.
- Use the SagittaIQ waitlist and future **Approve and invite** action to determine
  who receives beta access.

### Next Steps

- Create the first application API key and store it only as an encrypted
  Cloudflare secret. No active application API key existed at the time this
  configuration was completed, so no key rotation was required.
- Add `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, and `WORKOS_COOKIE_PASSWORD` as
  encrypted Cloudflare production secrets.
- Implement and test the server-side authentication endpoints.

## 2026-06-08 - Prioritized Low-Touch Waitlist Approval And Invitations

### Objective

Make the controlled beta easier to operate by turning waitlist approval into a
single administrative action that creates a verified SagittaIQ account invitation.

### Decision

The next development milestone after completing the WorkOS AuthKit configuration
is an **Approve and invite** workflow in the waitlist administration area.

The waitlist remains SagittaIQ's source for deciding who receives beta access.
WorkOS AuthKit will provide the verified identity, invitation email, hosted
acceptance flow, and secure authentication lifecycle.

The WorkOS application-level Sign-up URL, User invitation URL, and Password reset
URL will remain unset while hosted AuthKit manages those experiences. These fields
do not determine who is approved from the SagittaIQ waitlist.

### Required Behavior

- An administrator can approve and invite a waitlist lead with one action.
- SagittaIQ sends the approved email address to the WorkOS Invitation API.
- Invitation state is visible as pending, accepted, expired, revoked, or failed.
- The accepted WorkOS user is linked to the existing `lead_id` and `candidate_id`.
- The operation is idempotent and does not create duplicate invitations or users.
- Public sign-up remains disabled during the controlled beta.
- WorkOS handles the invitation email and account-acceptance experience so routine
  approvals do not require separate outreach or manual account creation.

### Why

This preserves the value of the existing waitlist while replacing self-claimed
identity with verified accounts. It also reduces the amount of repetitive
coordination required to admit beta users and creates a clean foundation for
future institutional invitations and role assignments.

### Next Steps

- Finish WorkOS application and session configuration.
- Rotate the exposed staging API key and add encrypted Cloudflare secrets.
- Implement server-side AuthKit endpoints.
- Add invitation-linkage fields and status history to D1.
- Add the **Approve and invite** action to the waitlist admin interface.
- Test approval, acceptance, duplicate prevention, expiry, and revocation.

## 2026-06-08 - Selected Server-Side WorkOS AuthKit Integration

### Objective

Replace SagittaIQ's temporary shared beta-code and email/PIN identity model with
verified authentication that can support candidates, named administrators,
institutional memberships, and future role-based authorization.

### Process

1. WorkOS was selected as the preferred managed identity provider because AuthKit
   supports verified identity, hosted authentication, sessions, MFA, organizations,
   and a future path to institutional SSO.
2. A WorkOS staging environment was created and its branding flow was configured.
3. SagittaIQ platform-brand assets were exported for the WorkOS full-logo and
   square-logo fields.
4. The recommended button colors were set to SagittaIQ teal `#0F766E` with white
   text `#FFFFFF`.
5. The initial WorkOS onboarding flow surfaced the standalone SSO setup. That flow
   was rejected because standalone SSO does not provide the complete AuthKit
   identity and session foundation SagittaIQ needs.
6. After finding AuthKit's framework guides, the React client-only guide was
   initially recommended because SagittaIQ's visible frontend uses React/Vite.
7. The user challenged that recommendation because the earlier architecture
   discussion had selected a server-side authentication model.
8. The architecture was re-evaluated using the complete system rather than only
   the frontend framework: React/Vite frontend, Cloudflare Pages Functions backend,
   D1 data, sensitive resume records, planned multi-tenant roles, and administrative
   access requirements.
9. The React recommendation was explicitly withdrawn. The Node.js/server-side
   AuthKit guide was selected for implementation through Cloudflare Pages Functions.

### Final Decision

SagittaIQ will keep React/Vite for the interface and integrate WorkOS AuthKit
server-side through Cloudflare Pages Functions using the Node.js integration
pattern.

The intended authentication boundary is:

```text
Browser -> SagittaIQ Cloudflare Function -> WorkOS AuthKit
```

The browser should receive a secure HTTP-only session cookie. It should not receive
the WorkOS API key or long-lived refresh token. Proposed application endpoints are:

- `/api/auth/login`
- `/api/auth/callback`
- `/api/auth/session`
- `/api/auth/logout`

Expected encrypted Cloudflare configuration includes:

- `WORKOS_API_KEY`
- `WORKOS_CLIENT_ID`
- `WORKOS_COOKIE_PASSWORD`

### Why

Client-only React authentication would be faster to integrate, but it is a weaker
foundation for SagittaIQ's planned institutional permissions and sensitive data.
Server-side authentication makes it easier to protect every API route consistently,
use secure HTTP-only cookies, keep secrets and refresh tokens off the browser,
support named staff accounts, and enforce future organization roles.

Rewriting the application into Next.js or Remix solely for authentication would
create unnecessary cost and migration risk. Ruby and Python would add a second
backend stack without solving a current need. The Node.js pattern fits the existing
JavaScript Cloudflare Functions architecture.

### Correction And Lesson

The initial React recommendation was incorrect because it matched WorkOS to the
visible frontend technology instead of evaluating the complete security
architecture. Authentication, authorization, migrations, and data governance must
be treated as system-level architecture decisions. Framework-name matching is not
enough.

The user correctly identified the inconsistency before implementation began. No
React client-only AuthKit integration was installed.

### Security Notes

- WorkOS API keys must never be sent in chat, committed to Git, or placed in
  frontend code.
- The WorkOS application had no active application API keys when its initial
  redirect and session configuration was completed.
- AuthKit does not by itself complete institutional authorization. SagittaIQ still
  needs tenant-scoped memberships, role assignments, API authorization, migration
  of existing users, and security audit events.

### Risks And Open Questions

- Confirm WorkOS SDK compatibility with the Cloudflare Pages Functions runtime.
- Define secure cookie, session refresh, logout, and CSRF behavior.
- Decide how existing device-linked and email/PIN-linked records will attach to
  verified WorkOS users.
- Define the initial beta roles and which endpoints each role may access.
- Create staging and production redirect URIs before deployment.

### Next Steps

- Complete WorkOS AuthKit staging configuration using the Node.js guide.
- Create and securely store the first application API key when implementation
  begins.
- Design the account-linking and D1 identity migration.
- Implement authentication endpoints and protect one low-risk API route first.
- Add tests before replacing the existing beta gate.

### References

- Decision record: `docs/DECISIONS/0004-server-side-workos-authkit.md`
- Brand assets: `brand-assets/workos/`

## 2026-06-06 23:30 ET - Exported WorkOS Authentication Brand Assets

### Objective

Prepare SagittaIQ branding for the future WorkOS AuthKit authentication experience.

### Completed

- Exported a transparent full SagittaIQ platform wordmark for the WorkOS logo field.
- Exported a transparent square platform mark for the WorkOS logo-icon field.
- Added a repeatable export script and asset usage instructions.

### Verification

- Confirmed both PNG files exceed WorkOS's 160x160 minimum dimensions.
- Confirmed both PNG files remain below WorkOS's 100 KB upload limit.
- Visually inspected both exports at their original resolution.

### References

- Relevant files: `brand-assets/workos/`, `scripts/export-workos-brand-assets.py`

## 2026-06-06 23:00 ET - Reconstructed The Full SagittaIQ Build History

### Objective

Preserve how SagittaIQ was built from the first verified commit through its
evolution into a workforce-intelligence platform.

### Completed

- Reconstructed the dated implementation history from 56 Git commits.
- Connected all 15 database migrations to their product phases.
- Documented deployment failures, database setup lessons, workflow corrections,
  product-thesis changes, and institutional architecture decisions.
- Added `docs/BUILD_HISTORY.md` as the long-form historical narrative.

### Why

The feature list alone did not explain how or why the product changed. Preserving
the process protects the founder's accumulated reasoning and makes future technical
or commercial decisions easier to understand.

### Verification

- Compared the narrative against the full reverse Git log, commit statistics,
  migration timestamps, current architecture, and existing journal.

### Risks And Open Questions

- Exact timestamps for some strategic conversations were not independently
  available, so those decisions are attached to their nearest verified build period.

### Next Steps

- Continue adding dated entries as meaningful work and decisions occur.

### References

- Relevant file: `docs/BUILD_HISTORY.md`

## 2026-06-06 22:00 ET - Established Durable Project Memory

### Objective

Reduce founder dependency and make SagittaIQ understandable and recoverable
without relying on conversation history.

### Completed

- Added a dated project journal and reusable entry template.
- Documented the current architecture, database, Cloudflare operations, and roadmap.
- Added architecture decision records for scoring, tenancy, and identity direction.
- Recorded known operational and security risks instead of hiding them.

### Why

The product has advanced quickly across resume analysis, opportunity tracking,
waitlist research, follow-ups, institutional reporting, and admin analytics. The
reasoning was spread across conversations and commits. That speed created a
bus-factor risk: the software existed, but rebuilding the mental model would be
slow and expensive.

### Verification

- Compared documentation against current routes, API files, migrations, Wrangler
  configuration, and recent Git history.

### Risks And Open Questions

- Documentation must be updated as part of future meaningful changes.
- The current authentication and database migration approach still needs hardening.

### Next Steps

- Treat documentation updates as part of completing future product work.
- Build the institutional identity, tenancy, and role-based access foundation.

## 2026-06-06 - Defined Institutional Operating Model

### Objective

Define how SagittaIQ can serve multiple schools without turning every customer
implementation into a separate custom software project.

### Decisions

- Use a shared multi-tenant platform by default.
- Model each institution as an isolated organizational branch.
- Use the hierarchy Owner -> Platform Manager -> Manager -> Advisor -> Student.
- Allow Platform Managers to delegate routine staffing and assignments.
- Reserve dedicated deployments or Docker packages for premium customers with
  contractual isolation, residency, or customer-hosting requirements.
- Productize onboarding as a configuration wizard rather than custom code.

### Why

One deployment per institution would increase maintenance cost, fragment the
codebase, and turn implementation revenue into a consulting trap. A configurable
multi-tenant platform preserves recurring-margin potential while still supporting
paid onboarding.

### Risks And Open Questions

- The current database does not yet implement institutions, memberships, role
  assignments, or tenant-scoped authorization.
- Audit access must distinguish product analytics from security audit events.

### Next Steps

- Design institution, membership, assignment, invitation, and audit-event tables.
- Add verified staff identity and tenant-scoped authorization before broad rollout.

## 2026-06-06 - Completed Level 7 Product And Security Audit

### Objective

Assess whether the current product is ready for institutional deployment.

### Findings

- Product vision and feature breadth are strong for an early MVP.
- Security, governance, testing, and migration reliability remain prototype-grade.
- Email plus a self-chosen four-digit PIN is not verified identity.
- Shared admin and owner codes do not provide meaningful role separation.
- Admin access can expose retained raw resumes.
- Several migrations are not safely replayable because later migrations add
  columns already created by earlier migrations.
- Waitlist, follow-up, and event endpoints need stronger abuse controls.
- Current identity hashes are not a reliable long-term relational identity system.
- Admin summaries can silently undercount at larger volumes because of query limits.
- There are no automated tests or CI quality gates.

### Decision

The product can support a controlled beta after minimum hardening, but it should
not be represented as institution-ready security until verified identity,
tenant-scoped RBAC, audit controls, and migration reliability are implemented.

## 2026-06-06 - Locked Opportunity Readiness Scoring

### Objective

Stop the same resume and job description from receiving materially different
readiness scores across repeated AI runs.

### Completed

- Moved score calculation into deterministic application logic.
- Assigned scoring version `sagittaiq-readiness-v1.2`.
- Used AI to extract structured qualifications and produce narrative feedback.
- Saved extracted opportunity qualifications for reuse.
- Linked readiness history to opportunities instead of creating disconnected scores.
- Added dedicated opportunity job-description and qualification fields.

### Why

An institutional reporting product cannot use a score that changes merely because
an AI model phrased or interpreted the same input differently. AI remains useful
for extraction and feedback, while deterministic logic makes the score auditable.

### References

- Commits: `1181185`, `ba09906`, `5904444`, `19664d2`
- Migrations: `0013`, `0014`, `0015`

## 2026-06-02 to 2026-06-05 - Expanded Workforce Intelligence Workflows

### Completed

- Added waitlist discovery and research follow-up workflows.
- Added institutional reporting fields including programs, majors, degree levels,
  class years, student status, outcomes, employers, titles, and salary signals.
- Added academic profile fields including school, GPA, and certifications.
- Added user session and source/campaign event tracking.
- Added admin command-center views, follow-up workflow, institutional reporting,
  responsive UI improvements, public information pages, and product-family branding.

### Why

The product direction expanded from a resume analyzer into a workforce intelligence
system: career advisors need aggregated signals, follow-up outcomes, and cohort
reporting, while candidates need resume readiness and opportunity tracking.

### Risks And Open Questions

- Several data points currently depend on user input and need clear definitions.
- Outcome metrics require consistent follow-up and verification rules.
- FERPA and privacy obligations depend on institutional use and data handling,
  not merely whether a field is technically collectable.

## 2026-05-25 to 2026-05-29 - Built Initial Resume And Workforce Data MVP

### Completed

- Built Vite/React resume analysis workflow with Cloudflare Pages Functions.
- Added beta access, admin access, D1 resume records, opportunity captures, and users.
- Added structured resume profiles, AI analysis, retained resume text, and an admin dashboard.
- Added optional email-linked tracking, candidate IDs, editable opportunity records,
  salary fields, PDF reports, and relational links between users and records.
- Connected GitHub to Cloudflare Pages and configured the D1 binding.

### Lessons

- Cloudflare D1 Console executes SQL, not migration filenames.
- Cloudflare Pages only deploys what has been committed and pushed to GitHub.
- TypeScript build failures must be fixed before Pages can publish a new deployment.
- The initial shared-code identity model was useful for rapid validation but is not
  the correct long-term institutional authentication design.

## 2026-06-09 - Added Daily Beta AI Budget

### Objective

Prevent uncontrolled AI-provider spending while SagittaIQ is running a small
candidate beta.

### Completed

- Added a server-side global analysis limit that defaults to 10 provider calls per
  UTC day.
- Added an atomic D1 usage reservation so concurrent or direct API requests cannot
  bypass the limit.
- Added a clear HTTP 429 response and reset timestamp when daily capacity is used.
- Added Cloudflare variable `DAILY_ANALYSIS_LIMIT` so the budget can be changed
  without editing application logic.
- Added migration `0017_daily_analysis_limit.sql`.

### Decision

Calls are counted immediately before contacting the AI provider, including calls
that later fail at the provider. This intentionally favors cost protection during
the beta.

### Follow-Up Fix

- Removed stale browser beta credentials when the server no longer accepts them.
- Returning users with an expired or changed beta code are now sent back through
  the beta gate instead of being stranded inside the workspace with API errors.

## 2026-06-09 - Made Readiness Scoring Responsive To Resume Improvements

### Finding

Four materially different resume versions produced three reports with the same
73% score. The v1.2 rubric was stable but insufficiently responsive because
structure and depth saturated early, the score started with a fixed 35-point
base, and only a limited list of prioritized job tokens affected keyword coverage.

### Completed

- Replaced the limited-token score with a category-weighted opportunity rubric.
- Score required skills, preferred skills, tools, responsibilities, education,
  and certifications separately.
- Continue using the locked opportunity qualifications so repeated runs remain
  comparable.
- Count repeated action evidence rather than only unique action verbs.
- Updated scoring version to `sagittaiq-readiness-v1.3`.
- Added explicit baseline-to-current score change text in Opportunities.
- Prevented score-change labels from comparing results produced by different
  rubric versions.

### Validation

Applied the same representative GE Vernova Product Management Intern rubric to
the four uploaded resume versions:

- Original resume: 70%
- Initial product-management tailoring: 79%
- Product-management v3: 80%
- Final version: 80%

The first targeted rewrite now receives a meaningful increase. The final two
versions remain close because their qualification evidence is materially
similar, rather than because the rubric is stuck.

## 2026-06-09 - Added Opportunity Reruns And Immutable Review Records

### Finding

The Opportunities screen displayed score history, but the underlying
`resume_records` workflow replaced the previous resume record whenever the same
opportunity was analyzed again. Candidates could not cleanly select a saved job,
upload a revised resume, and inspect each preserved review.

### Completed

- Changed resume storage so every readiness rerun creates a separate dated
  resume record and report ID linked to the same opportunity.
- Added a Review Runs section to every opportunity.
- Added one-click reruns that preserve the saved job description and locked
  qualification rubric while clearing the previous resume.
- Added per-run score, scoring version, timestamp, report ID, and report
  download controls.
- Kept the opportunity itself as one persistent job record instead of creating
  a duplicate opportunity for every resume revision.

## 2026-06-09 - Added Searchable Saved-Job Reviews

### Finding

Users needed an enterprise-style search workflow for returning to jobs they had
already reviewed. Review history also needed the actual resume or run name so
score changes remained understandable later.

### Completed

- Added a searchable saved-opportunity combobox to the readiness-review screen.
- Search supports job title, company, location, and current status.
- Search results display the latest readiness score and number of prior reviews.
- Selecting a saved job restores its job description and locked qualification
  rubric for a clean rerun.
- Added editable resume/run names and automatically use uploaded filenames.
- Added `resume_label` storage so each historical run identifies the resume
  version that produced its metrics.

## 2026-06-09 - Structured And Preserved Job Descriptions

### Finding

Job descriptions were stored, but the opportunity editor visually grouped them
with notes and the AI analysis did not consistently place job-posting details
into the opportunity's structured fields.

### Completed

- Made Job description a distinct full-width opportunity section, separate from
  candidate notes and outcome notes.
- Kept saved opportunity descriptions connected to the searchable review flow
  so selecting or rerunning a job restores the original posting on Upload.
- Added structured AI extraction for job title, company, location, salary,
  employment type, workplace type, and source URL.
- Map extracted job details into the corresponding opportunity fields when a
  job is first analyzed.
- Preserve structured job details and qualifications in both opportunity
  analysis history and immutable resume review records.

## 2026-06-09 - Added Cloudflare AI Orchestration And Score Auditing

### Decision

Cloudflare AI should coordinate specialized analysis roles without becoming the
authority over the official readiness score.

### Completed

- Added the Cloudflare Workers AI binding through `wrangler.toml`.
- Added a job-structure agent that extracts opportunity details and
  qualifications before resume evaluation.
- Kept the versioned deterministic SagittaIQ rubric as the official score.
- Added an independent score-audit agent that checks category evidence and
  historical runs, then returns a reasonableness verdict and expected range.
- Display the score-audit result on the readiness report.
- Preserve score-audit and orchestration metadata in opportunity and resume
  review records.
- Support either a hybrid OpenAI-plus-Cloudflare flow or a fully Cloudflare
  Workers AI evaluation flow.
