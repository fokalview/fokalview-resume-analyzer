# Deploy To Cloudflare Pages

This project can run on Cloudflare Pages as a React/Vite frontend plus Pages Functions for `/api/health` and `/api/analyze`.

Planned production domain:

```text
https://resume.fokalview.com
```

## Recommended Trial Path: Git Integration

1. Push this project to GitHub.
2. In Cloudflare, go to **Workers & Pages**.
3. Select **Create application > Pages > Import an existing Git repository**.
4. Choose the repository.
5. Use these build settings:

```text
Framework preset: Vite
Build command: npm run build
Build output directory: dist
Root directory: /
```

6. Add variables/secrets in **Settings > Variables and Secrets**:

```text
ARTIFICIAL_INTELLIGENCE_PROVIDER = openai
ARTIFICIAL_INTELLIGENCE_MODEL = gpt-5.4-mini
ARTIFICIAL_INTELLIGENCE_API_KEY = your real key, encrypted as a secret
BETA_ACCESS_CODE = keep it if it is already set; it no longer opens the app (see below)
ADMIN_ACCESS_CODE = your private admin dashboard code, encrypted as a secret
OWNER_ACCESS_CODE = optional owner override code, encrypted as a secret
CLOUDFLARE_AI_MODEL = @cf/meta/llama-3.1-8b-instruct
WORKOS_API_KEY = encrypted WorkOS key
WORKOS_CLIENT_ID = WorkOS client ID
WORKOS_COOKIE_PASSWORD = encrypted random secret, at least 32 characters
APPLICATION_SYNC_SALT = encrypted stable identity salt
RESEND_API_KEY = Resend API key with sending access, encrypted as a secret
EMAIL_FROM = SagittaIQ <hello@sagittaiq.com> (an address on your verified Resend domain)
EMAIL_REPLY_TO = optional inbox that receives replies to SagittaIQ emails
OWNER_NOTIFY_EMAIL = optional address, or several separated by commas, that get a notice for each new waitlist signup
```

For the API keys and access codes, choose the encrypted/secret option. Do not add them as normal plaintext variables.

People now get in by WorkOS invitation, so the beta code admits no one. Do not delete `BETA_ACCESS_CODE` if it is set: when `APPLICATION_SYNC_SALT` is not set, the beta code is the salt for saved identity hashes, and changing it would disconnect existing records from their owners.

7. Use Node.js 24 LTS and `npm ci` for reproducible builds. Register the configured production callback `https://sagittaiq.com/api/auth/callback` with WorkOS. Other production domains require an explicit callback configuration change. Redeploy after adding secrets.

The `AI` Workers AI binding is declared in `wrangler.toml`. Cloudflare uses it
for the job-structure and score-audit agents. Keep
`ARTIFICIAL_INTELLIGENCE_PROVIDER=openai` to use the current OpenAI resume
evaluator behind that Cloudflare orchestration layer, or change it to
`cloudflare-workers-ai` to run all three AI stages through Cloudflare.
8. Test:

```text
https://your-project.pages.dev/api/health
```

You want:

```json
{
  "ok": true,
  "provider": "openai",
  "model": "gpt-5.4-mini",
  "hasArtificialIntelligenceApiKey": true,
  "betaAccessEnabled": false,
  "emailConfigured": true,
  "ownerSignupNotices": true,
  "adminAccessEnabled": true
}
```

## Admin Dashboard

The dashboard is available at:

```text
https://your-project.pages.dev/admin
```

It requires `ADMIN_ACCESS_CODE` or `OWNER_ACCESS_CODE`. The browser stores the entered admin code in session storage only, and the backend enforces the code before returning consolidated data from `/api/admin/summary`.

This is a temporary second-level access model. For production student tracking, replace shared admin codes with named user accounts and role-based access control.

## Sign-in, Invitations And Email

People get in by invitation. Public sign-up stays off in WorkOS, and the waitlist is the way in.

1. Someone joins the waitlist. SagittaIQ emails them a thank-you and, when `OWNER_NOTIFY_EMAIL` is set, emails you a notice.
2. You open the contact in `/admin` and choose **Invite to SagittaIQ**. SagittaIQ creates a WorkOS invitation and emails the person a welcome with their sign-up link. Their follow-up plan moves to Contacted with a dated note.
3. They create their account from the link. Returning users choose **Sign in** on any device.

If the welcome email can't be sent, the contact drawer shows the sign-up link so you can copy it and send it yourself. Links expire after 7 days. **Invite again** re-sends the current link, or a new one once it has expired. People who already have an account are not emailed.

Email never blocks a signup or an invitation. If Resend is not configured or fails, the waitlist entry is still saved and the admin still gets the link. `/api/health` reports `emailConfigured` and `ownerSignupNotices`.

### One-Time Setup

Resend, which sends the emails:

1. Create a Resend account and add the domain `sagittaiq.com`.
2. Add the DNS records Resend lists to the `sagittaiq.com` zone in Cloudflare DNS, then verify the domain in Resend.
3. Create an API key with sending access. Save it in Pages as the encrypted secret `RESEND_API_KEY`. Never commit it or paste it into chats or issues.
4. Set `EMAIL_FROM` to an address on that domain, for example `SagittaIQ <hello@sagittaiq.com>`. The address needs no mailbox, but it must be on the domain you verified, so a Gmail address won't send. If you verified a subdomain, use that exact subdomain.
5. Set `EMAIL_REPLY_TO` and `OWNER_NOTIFY_EMAIL` to the inbox you read (a Gmail address is fine), then redeploy. `OWNER_NOTIFY_EMAIL` can list several addresses separated by commas, such as `sagittaiq@gmail.com, mikal@fokalview.com`; each gets the notice. This project's settings come from `wrangler.toml`, so the dashboard only accepts Secrets: save these three as Secrets. The code reads them the same way.
6. Optional: Cloudflare Email Routing (free) can forward `hello@sagittaiq.com` to that inbox, for people who write to the address directly.

At the time of writing (December 2026), Resend's free plan allows 100 emails a day and 3,000 a month.

WorkOS dashboard:

1. Under Applications, Redirects: set the sign-in endpoint to `https://sagittaiq.com/api/auth/login` and keep `https://sagittaiq.com/api/auth/callback` as a redirect URI. Sign-in that starts from an invitation link then comes back through SagittaIQ.
2. Keep public sign-up disabled.
3. Optional: WorkOS also emails its own invitation. To send only the SagittaIQ welcome, turn off the invitation email under Emails. Then test with an address you control, because people who sign up with a password may be asked to confirm their email with a code.

Optional settings:

- `APP_ORIGIN`: the address used for sign-in and for links in emails. Defaults to `https://sagittaiq.com`.
- `WAITLIST_THANK_YOU_EMAIL = off`: stops the thank-you email.
- `LEGACY_BETA_ACCESS = on`: brings back the retired access-code check. Leave it unset.

### Test After Deploying

1. Join the waitlist with an address you can read. Check for the thank-you and, if set, the owner notice.
2. In `/admin`, open that contact and choose **Invite to SagittaIQ**. Check for the welcome email.
3. Open the link, create the account and confirm you land signed in.
4. Sign out, then sign in again on another browser or your phone.

## Resume Writer

Signed-in people can have SagittaIQ rewrite their resume from one of their saved reviews: **Readiness report → Resume writer**. It needs a writer code from the admin workspace. The writer uses only facts from the person's own resume and lists anything it can't back up. The person sees a preview and downloads a Word file in one of three ATS-friendly templates: Classic, Modern or Compact.

Each code has a level that decides which AI writes: **Writer AI** (free), **Pro** (Claude Haiku) or **Premium** (Claude Sonnet).

How it works for the person:
1. They open **Resume writer** on a saved review, enter their code and pick a template.
2. **Fill in what's missing** (optional) asks a few short questions from the review, such as the job keywords their resume doesn't show. Their answers go into the first draft as facts.
3. They get a preview and a Word download. Anything the draft has that isn't in their resume or their answers is flagged for them to check.
4. Whatever the writer still couldn't back up appears as new questions. They answer and choose **Add my answers to the resume**. The writer rewrites the draft with every answer so far, without using the code again. Each draft can be updated 3 times within a day.

A plain "no" or a blank answer is left out. Answers are sent with each request and never stored.

### One-Time Setup

1. Add the two writer tables to the production database with `migrations/0022_resume_writer_codes.sql`. The migration only creates tables and indexes (`CREATE TABLE IF NOT EXISTS`). Apply it the same way as earlier additive changes:
   - Record a D1 Time Travel bookmark first.
   - Run the file against production, with either `npx wrangler d1 execute DB --remote --file migrations/0022_resume_writer_codes.sql` or the D1 console in the Cloudflare dashboard.
   - Confirm that `resume_writer_codes` and `resume_writer_events` exist.

2. Add the level column with `migrations/0023_writer_code_tiers.sql`. It only adds one column (`tier`, default `writer`), so codes made before it become Writer AI codes. Record a bookmark first and run it the same way, before deploying code that uses levels. Confirm with `SELECT tier, COUNT(*) FROM resume_writer_codes GROUP BY tier`.

   Until both migrations are done, the writer and the **Writer codes** page say they are not set up. Nothing else breaks.
3. Set up the levels. The writer picks its AI by the code's level, separately from the resume review:

   | Level | Code starts with | AI | Needs |
   | --- | --- | --- | --- |
   | Writer AI | `WRITER-` | Cloudflare Workers AI, `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | the existing `AI` binding |
   | Pro | `PRO-` | Claude Haiku, `claude-haiku-5-5` | the secret `ANTHROPIC_API_KEY` |
   | Premium | `PREMIUM-` | Claude Sonnet, `claude-sonnet-5-5` | the secret `ANTHROPIC_API_KEY` |

   - Writer AI counts against the account's free daily Workers AI allowance (10,000 Neurons a day), which the review also uses. One rewrite uses a few hundred Neurons.
   - Pro and Premium are billed to the Claude Console account that owns the key. At current prices a Pro rewrite costs well under a cent and a Premium rewrite a few cents.
   - Without the key, Pro and Premium codes are refused with a message and aren't used up. They never fall back to the free model. The **Writer codes** page warns when the key is missing.
   - `WRITER_MODEL_WRITER`, `WRITER_MODEL_PRO` and `WRITER_MODEL_PREMIUM` change one level's model. The older `WRITER_AI_PROVIDER` and `WRITER_AI_MODEL` settings are no longer read and can be deleted.
4. Redeploy so new secrets take effect.

### Making Codes

Open `/admin` → **Writer codes** → **Make a code**.

- **Level:** Writer AI, Pro or Premium. The code starts with its level, then 12 random characters, for example `PRO-7K2M-Q9XA-4HTB`. Codes made before levels existed start with `SIQ-`; they are Writer AI codes and keep working.
- **Email (optional):** only someone signed in with that verified email can use the code. Leave it blank and the first account that uses the code claims it.
- **Uses allowed:** 1 to 25. The default is 3.
- **Days until it expires:** 1 to 365. The default is 30.
- **Note (optional):** who the code is for, or where you gave it out.

The code appears once, so copy it right away. SagittaIQ stores only a hash of each code. For a code made for an email, it stores a hash of the email and a masked hint such as `mi•••@example.com`, never the address itself.

Every attempt is logged in `resume_writer_events`: written, updated with answers, failed, wrong account, turned off, expired or used up. Each code shows its last 10 attempts. The log never stores resume text, answers or drafts.

How uses are counted:
- A use counts only when a draft is written. If the AI fails, the use is given back.
- Adding answers to a draft, switching templates and downloading again never use the code. A turned-off or expired code also stops updates to its drafts.
- After 10 wrong codes in a day, that account can't try more codes until the next day.
- **Turn off** stops a code right away.

## D1 Storage For Captured Job And Resume Context

The app can sync saved job/application context and structured resume workforce profiles to Cloudflare D1. Candidate records require a verified WorkOS session and current storage consent. A beta code only admits a user to the invitation flow.

1. Create a D1 database:

```bash
wrangler d1 create fokalview-resume-analyzer
```

2. Copy the returned database ID into `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "fokalview-resume-analyzer"
database_id = "your-real-d1-database-id"
```

3. Prepare and review migrations using [docs/MIGRATIONS.md](docs/MIGRATIONS.md).
   Historical migrations 0003/0004 repeat columns already present in the baseline.
   Do not run the original sequence blindly or rewrite migration history. Back up
   the database and review its schema and ledger before applying the staged files.

4. Add an encrypted secret for a server-side hash salt:

```text
APPLICATION_SYNC_SALT = long random secret value
```

5. Redeploy the Pages project.

The `/api/applications` and `/api/resume-records` endpoints require:

- A verified `wos-session` cookie issued by the WorkOS sign-in flow
- `consent: true`

Use `consentVersion: ferpa-minimum-necessary-v1` for `/api/applications`.
Use `consentVersion: workforce-resume-profile-v1` for `/api/resume-records`.

It stores job/application context only: title, company, location, status, notes, URL, source, timestamps, consent version, and a hashed client identifier. It does not store resume text.

The `/api/resume-records` endpoint stores:

- structured skills, tools, soft skills, industries, work history, education, certifications, projects, languages, and location signals
- resume analysis score, summary, strengths, improvement actions, keyword matches/gaps, and section health
- target role and job context
- raw resume text retained under the beta usage terms

Avoid collecting grades, GPAs, student IDs, birth dates, full mailing addresses, or other education-record details unless you have a reviewed FERPA policy and retention plan for that data.

## Direct Upload Trial

Cloudflare Pages also supports direct upload of prebuilt assets, but Git integration is better for this project because every push can rebuild the frontend and deploy the Functions together.

If you use Direct Upload, build first:

```bash
npm run build
```

Then upload the generated `dist` folder. Confirm the `functions` folder is deployed with the Pages project.

## Docker Note

The Dockerfile runs a local Wrangler development environment only. For production, deploy the Vite build plus Pages Functions to Cloudflare Pages.

## Custom Domain

After the Pages project has a successful production deployment:

1. In Cloudflare, go to **Workers & Pages**.
2. Open the Pages project.
3. Go to **Custom domains**.
4. Select **Set up a domain**.
5. Enter:

```text
resume.fokalview.com
```

6. Continue and activate the domain.

If `fokalview.com` DNS is already managed by Cloudflare, Cloudflare should add the needed DNS record during activation. If DNS is managed elsewhere, create this CNAME record:

```text
Type: CNAME
Name: resume
Target: <your-pages-project>.pages.dev
```

Cloudflare notes that you should add the custom domain through the Pages dashboard, not only by manually creating a CNAME record, or the domain can fail to resolve correctly.

## Edge Extension After Deploy

The Edge extension is already set to open:

```text
https://resume.fokalview.com
```

The extension URL is centralized in:

- `edge-extension/config.js`
# Opportunity Readiness Tracking Migration

After deploying the opportunity-linked readiness update, open the D1 Console for
`fokalview-resume-analyzer` and run the SQL contents of:

`migrations/0013_opportunity_readiness_tracking.sql`

This adds the latest readiness score, analysis history, review count, and last-analyzed
timestamp to each opportunity. It also links a resume record to its opportunity so future
reviews update that linked record instead of creating another disconnected record.
