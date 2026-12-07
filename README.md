# Project Change Desk

Multi-tenant app where design teams upload project document versions, AI compares them, a reviewer approves or rejects each project update, and other departments see the approved changes and get in-app notifications. See `CLAUDE.md` for the full brief.

```
frontend/   React + TypeScript + Tailwind + React Router (Vite)
backend/    Node.js + Express + TypeScript + Prisma
            PostgreSQL (shared database, organisation-level isolation)
```

## Setup

Prerequisites: Node 20+, PostgreSQL 14+.

1. **Database** – create an empty database, e.g. `change_desk`.
2. **Backend env** – `cd backend`, copy `.env.example` to `.env`, set `DATABASE_URL` and generate the two JWT secrets:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
3. **Install, migrate, seed, run**:
   ```powershell
   cd backend
   npm install
   npx prisma migrate dev --name init
   npm run db:seed
   npm run dev          # http://localhost:4000
   ```
4. **Frontend** (second terminal):
   ```powershell
   cd frontend
   npm install
   npm run dev          # http://localhost:5173 (proxies /api to :4000)
   ```

## Test accounts (local development only)

All use the password from `SEED_PASSWORD` (default `Password123!`).

| Organisation | Role      | Email                  |
| ------------ | --------- | ---------------------- |
| Alpha        | Designer  | designer@alpha.test    |
| Alpha        | Reviewer  | reviewer@alpha.test    |
| Alpha        | Marketing | marketing@alpha.test   |
| Beta         | Reviewer  | reviewer@beta.test     |
| Beta         | Designer  | designer@beta.test     |
| Beta         | Marketing | marketing@beta.test    |

## Tests

```powershell
cd backend
npm test        # needs the migrated + seeded database from step 3
```

Covers login for all four accounts, token validation (including forged and `alg: none` tokens), RBAC on every role endpoint, organisation scoping, refresh rotation, reuse detection, logout, and deactivated users.

## How authentication works

- **Login** `POST /api/auth/login` returns `{ user, accessToken }` in the body and sets the refresh token as an **httpOnly cookie** (path `/api/auth`).
- **Access token**: short-lived JWT (15 min, HS256) holding user id, organisation id and role. The frontend keeps it **in memory only** and sends it as `Authorization: Bearer`.
- **Refresh token**: random opaque value, 7 days. Only an HMAC hash is stored (`refresh_tokens` table). `POST /api/auth/refresh` **rotates** it. Replaying an already-used token revokes the whole login session ("family"), because it suggests theft. A 10 s grace window avoids false alarms when two tabs refresh simultaneously.
- **Page reload**: the in-memory token is gone, so the app calls `/auth/refresh` with the cookie to restore the session. If an API call returns 401 the client refreshes once and replays the request.
- **Logout** `POST /api/auth/logout` revokes the family and clears the cookie.

## How role-based access works

- `authenticate` middleware verifies the JWT, then **re-reads the user from the database**. Role and organisation always come from the server, so a disabled user or changed role takes effect immediately, and nothing the client sends is trusted.
- `requireRole('REVIEWER')` middleware guards routes (403 otherwise). Example endpoints: `GET /api/dashboard/{designer|reviewer|marketing}`.
- Every tenant-scoped query must filter by `req.auth.organisationId`, never by an ID from the request.
- The React route guards (`ProtectedRoute`) are only for user experience.

## API

| Method | Path                       | Auth        | Notes                          |
| ------ | -------------------------- | ----------- | ------------------------------ |
| POST   | `/api/auth/login`          | –           | rate limited                   |
| POST   | `/api/auth/refresh`        | cookie      | rotates refresh token          |
| POST   | `/api/auth/logout`         | cookie      |                                |
| GET    | `/api/auth/me`             | access token |                               |
| GET    | `/api/dashboard/designer`  | DESIGNER    | counts, recent uploads, comparisons needing attention |
| GET    | `/api/dashboard/reviewer`  | REVIEWER    | role check (data comes from `/api/reviews`) |
| GET    | `/api/dashboard/marketing` | MARKETING   | role check (data comes from `/api/changes/approved`) |
| GET    | `/api/projects`            | any role    | own organisation only          |
| POST   | `/api/projects`            | DESIGNER    | `{ name, description? }`        |
| GET    | `/api/projects/:id`        | any role    | 404 if another organisation's  |
| POST   | `/api/projects/:id/documents` | DESIGNER | multipart, field `file` (.txt/.pdf) |
| GET    | `/api/projects/:id/documents` | DESIGNER, REVIEWER | version history, newest first |
| GET    | `/api/documents/:id`       | DESIGNER, REVIEWER | metadata + extracted text |
| DELETE | `/api/documents/:id`       | DESIGNER | remove a version uploaded by mistake; 409 once a comparison has used it |
| GET    | `/api/health`              | –           |                                |

Errors always look like `{ "error": { "code", "message" } }`; stack traces are never returned.


## Projects, documents and versioning

**Staged upload.** Files are chosen first and only sent when you press **Submit**. The list shows `Will be v1`, `Will be v2`… for each file, and you can reorder or remove files before submitting; they are uploaded one after another in the order shown, so the version numbers match what you saw. If one file is refused, the earlier ones stay saved and the rest stay in the list. The **New project** form uses the same component, so a project can be created together with its first document(s); later versions are added from the project page.


- Seeded: **Cedar Heights** (Alpha) and **Maple Court** (Beta). The exact sample documents from the brief are in `samples/`.
- **Who can do what**: Designers create projects and upload. Designers and Reviewers read documents. Marketing sees project names only (approved changes arrive in a later phase).
- **Tenant isolation**: every query includes `organisationId` taken from the access token. Another organisation's project or document returns **404**, identical to a missing one, so IDs cannot be probed. The database enforces it too: `documents` has a composite foreign key `(projectId, organisationId)` to `projects`.
- **Upload validation** (server side): extension (.txt/.pdf), MIME type must match the extension, size limit (`MAX_UPLOAD_MB`, default 5), not empty, TXT must be valid UTF-8 text, PDF must be a real PDF with extractable text (scanned PDFs are rejected).
- **Storage**: original bytes go through a `FileStorage` interface (`backend/src/storage`), implemented on local disk under `STORAGE_DIR` with random server-chosen keys and no-overwrite writes. The database keeps metadata, a SHA-256 checksum and the extracted text. To move to S3 or Azure Blob, implement the interface.
- **Versioning**: the server assigns numbers inside a transaction that locks the project row, with a unique `(projectId, versionNumber)` constraint as the safety net. Rows are never updated, so a version is never overwritten. A version uploaded by mistake can be **removed** (`DELETE /api/documents/:id`, Designer only) until a comparison has used it: a compared version is part of the review record, so the server answers `409 DOCUMENT_IN_USE`. A FAILED comparison produced nothing, so it is cleared together with the document. Removing the newest version frees its number; removing an older one leaves a gap (v1, v3), because numbers always continue from the highest remaining one.

### Manual walkthrough

1. Sign in as `designer@alpha.test`, open **Cedar Heights**.
2. Upload `samples/cedar-heights-v1.txt`, then `samples/cedar-heights-v2.txt`. Both appear in the history (v2 on top); **View text** on v1 still shows the limestone text.
3. Sign out, sign in as `reviewer@beta.test`. Only Maple Court is listed, and opening the Cedar Heights URL (or calling `/api/projects/<id>/documents`) returns not found.

## AI-powered comparison (Phase 4)

A Designer picks two versions of a project's document and runs **Compare versions**. Nothing is approved here; every generated change starts as `PENDING` (review comes in the next phase).

**How it works** (`backend/src/services/comparison.service.ts`):

1. **Deterministic facts first.** `comparison/fieldExtractor.ts` reads `Label: value` statements (one per line or as a paragraph; the `Project:` title line is skipped). `comparison/documentDiff.ts` compares them and produces `CHANGED`, `ADDED` and `REMOVED` fields plus the unchanged ones. Old value, new value and evidence (the exact sentence from each version) come only from here.
2. **AI interprets only the differences.** Only the changed fields are sent to OpenAI (never the whole documents, never unchanged fields). The model returns, per change: affected department, business impact, suggested action, whether the impact is inferred, confidence and an uncertainty note. It is never asked for old/new values, so it cannot alter them.
3. **The output is untrusted until validated.** A strict JSON schema is sent to OpenAI (structured outputs), and the response is validated again with zod: exact shape and enums, exactly one analysis per detected change, no unknown field (an "invented" change rejects the whole response), and an uncertainty note is required whenever confidence is not HIGH or the department is UNKNOWN.
4. **Saved atomically.** The changes and the comparison's `COMPLETED` status are written in one transaction. On any failure the comparison is `FAILED` with an `errorCode` and a user-safe `errorMessage`; no changes are stored and the documents are untouched.

**Duplicates and retries**: there is one comparison per `(oldDocument, newDocument)` pair (unique constraint). Requesting it again returns the existing result without another AI call; a `FAILED` one is re-run in place (`attempts` increases). Simultaneous identical requests: one wins, the other gets `409 COMPARISON_IN_PROGRESS`. A run that crashed mid-way becomes retryable after 3 minutes.

**Failure modes handled**: missing API key (`AI_NOT_CONFIGURED`), timeout (`AI_TIMEOUT`), rate limit or quota (`AI_RATE_LIMITED`), rejected key (`AI_AUTH_FAILED`), provider outage (`AI_UNAVAILABLE`), malformed or incomplete output (`AI_INVALID_RESPONSE`), documents with no `Field: value` statements (`UNSUPPORTED_DOCUMENT_STRUCTURE`), no differences (completes with zero changes and no AI call).

| Method | Path                                | Roles              | Notes                                   |
| ------ | ----------------------------------- | ------------------ | --------------------------------------- |
| POST   | `/api/projects/:id/compare`         | DESIGNER           | `{ oldDocumentId, newDocumentId }`; 201 new, 200 existing |
| GET    | `/api/projects/:id/comparisons`     | DESIGNER, REVIEWER | history with change counts              |
| GET    | `/api/comparisons/:id`              | DESIGNER, REVIEWER | full result with changes                |
| POST   | `/api/comparisons/:id/retry`        | DESIGNER           | re-runs a failed comparison             |

Validation: both documents must exist in the caller's organisation (otherwise 404), belong to the project in the URL (422), be different, and the "new" one must have the higher version number (422).

**Configuration** (`backend/.env`): `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-4o-mini`), `OPENAI_TIMEOUT_MS` (30000), `OPENAI_MAX_RETRIES` (1). The key is read only on the server. Without it the app runs and comparisons fail with a clear message.

**Example result** (`GET /api/comparisons/:id`, trimmed; AI values shown are illustrative):

```json
{
  "status": "COMPLETED",
  "oldDocument": { "versionNumber": 1, "fileName": "cedar-heights-v1.txt" },
  "newDocument": { "versionNumber": 2, "fileName": "cedar-heights-v2.txt" },
  "unchangedFields": [{ "field": "Apartment mix", "value": "2 and 3 BHK" }],
  "changes": [
    {
      "fieldName": "Entrance facade", "changeType": "CHANGED",
      "oldValue": "limestone", "newValue": "terracotta",
      "oldEvidence": "Entrance facade: limestone.", "newEvidence": "Entrance facade: terracotta.",
      "affectedDepartment": "MARKETING",
      "businessImpact": "Brochures and visuals that show the limestone entrance may now be inaccurate.",
      "suggestedAction": "Review marketing materials and project visuals to reflect the terracotta facade.",
      "impactInferred": true, "confidence": "HIGH", "uncertaintyNote": null,
      "status": "PENDING"
    }
  ]
}
```

**Cost**: a comparison is one request with roughly 500-1,000 input tokens and a few hundred output tokens, which on a small model such as `gpt-4o-mini` is a fraction of a US cent (check current OpenAI pricing). Token counts and latency are stored on each comparison (`promptTokens`, `completionTokens`, `latencyMs`). Cost is bounded by sending only differences, capping a comparison at 40 changes, never calling the model for identical documents or for an already completed pair, and limiting retries.

**Verified against the real OpenAI API** (`gpt-4o-mini`): the strict-schema request is accepted, a Cedar Heights comparison takes about 5 s and roughly 800 prompt + 300 completion tokens (a few hundredths of a cent), a bad key maps to `AI_AUTH_FAILED`, a timeout maps to `AI_TIMEOUT`, and instructions hidden inside a document value are ignored. The automated tests never call OpenAI (they use a fake analyzer).

**Extraction limits**: PDFs wrap lines, so the extractor rejoins a line onto the previous one unless the previous line ended a sentence or the line starts a capitalised `Label:`. A label wrapped so its continuation is also capitalised ("Sales Gallery" / "Opening: ...") is misread, and a prose line directly after a field line with no full stop is absorbed into that field's value. Scanned PDFs are rejected at upload. A more flexible extractor can replace `fieldExtractor.ts` without touching the rest.

## Reviewer approval workflow (Phase 5)

A Reviewer works through the changes a comparison produced and approves or rejects each one. Only `APPROVED` changes are eligible for the approved-change feed.

- **Reviewer screens**: `/reviewer` is an overview (awaiting count, recent decisions). `/reviewer/reviews` is the queue: Pending / Approved / Rejected tabs with counts, filters for project, department and comparison date, and a table of project, field, old → new, department, comparison date and status. Each row is one **project update** (a comparison, e.g. `Cedar Heights v1 → v2`) with its change count and departments. A row opens the review page (`/reviewer/reviews/:comparisonId`), which shows every change in that update: both document versions, old and new values, evidence from each version, the AI impact analysis (marked *inferred* / confidence / uncertainty), one decision form and the decision history.
- **Whole-update decisions, no partial approval.** A reviewer approves or rejects the entire update; every change in it gets the same decision. There is no per-change decision endpoint at all (`PATCH /api/changes/:id/decision` no longer exists), so an API call cannot approve part of an update.
- **Approve**: optional comment, confirmation dialog. **Reject**: a comment is **required** (checked in the UI and again on the server), confirmation dialog. Decisions are final.
- **Designers** see the real status of each change on their comparison view, including who decided, when, and the rejection reason, but have no approval controls.

**How a decision is made safely** (`backend/src/services/review.service.ts`):

1. Role: `requireRole('REVIEWER')` on the route. Designer and Marketing get 403.
2. Ownership: the comparison is loaded with `{ id, organisationId }` where the organisation comes from the session. Another organisation's update returns **404**, identical to a missing one, on detail and decision.
3. Inputs: the body is parsed by zod and only `decision` and `comment` are read. A `reviewerId`, `organisationId` or `status` sent by the client is ignored; the reviewer is always `req.auth.userId`.
4. One transaction: `updateMany({ where: { id in pending ids, organisationId, status: 'PENDING' } })` must change **every** pending change of the update (compare-and-set), then one `approvals` row per change is inserted, then notifications are created. If two decisions race, one wins and the other gets `409 ALREADY_DECIDED`; if any step fails, the whole decision rolls back and no change is touched. A mixed result is impossible.
5. Database backstops: `approvals.changeId` is **unique** (one decision per change) and a composite foreign key `(changeId, organisationId)` makes it impossible to store an approval under a different organisation than its change.

**Decision history**: the `approvals` table is insert-only (change id, organisation id, reviewer id, decision, comment, timestamp), one row per change, all written together with the same reviewer, decision and comment. Nothing edits or deletes rows, and the UI has no such control. Reopening or reversing a decision is deliberately **not implemented**; it would need the unique constraint relaxed and a policy for who may do it.

**Self-review rule**: a Reviewer cannot decide a change from a comparison they started themselves (`403`). Today roles are exclusive (Designers compare, Reviewers review), so this cannot trigger through the UI. It protects against a future role change or a user holding two roles, and is tested by creating a comparison owned by the reviewer. The trade-off: in a one-person organisation a combined designer/reviewer could never approve their own work. That is the point of a four-eyes rule, but make it a per-organisation setting if a client needs otherwise.

| Method | Path                         | Roles                       | Notes                                                    |
| ------ | ---------------------------- | --------------------------- | -------------------------------------------------------- |
| GET    | `/api/reviews`               | REVIEWER                    | one row per update: `?status=PENDING\|APPROVED\|REJECTED&projectId&department&from&to`; returns `{ items, counts }` |
| GET    | `/api/reviews/:id`           | REVIEWER                    | the update (`:id` = comparison id) with all its changes, versions and the decision |
| PATCH  | `/api/reviews/:id/decision`  | REVIEWER                    | `{ decision: "APPROVED" \| "REJECTED", comment? }` applies to the whole update; 409 if already decided |
| GET    | `/api/changes/approved`      | any role                    | approved changes only (status fixed in code); `?projectId&department&changeType=CHANGED\|ADDED\|REMOVED&from&to` (dates = approval date) |

The list endpoint is `GET /api/reviews?status=PENDING` rather than a separate `/reviews/pending`, so one route serves all three tabs.

**Manual walkthrough**: as `designer@alpha.test` create a project with `samples/cedar-heights-v1.txt` then `samples/cedar-heights-v2.txt` (or upload them on the project page) and compare them; sign in as `reviewer@alpha.test`, open the pending update, and approve or reject all three changes at once (a rejection needs a comment); sign back in as the Designer to see the status and the notification; as `reviewer@beta.test` the Alpha update is not found, and a Designer or Marketing token calling `PATCH /api/reviews/:id/decision` gets 403.

## Marketing feed and notifications (Phase 6)

**Marketing** (`/marketing`, `/marketing/changes`) sees only approved changes for its own organisation: project, field, old → new, department, AI impact, suggested action, approval date and reviewer, filterable by project, department, change type and approval date. The status is fixed to `APPROVED` in the service, so pending or rejected changes can never appear there, whatever the query string says.

**Notification workflow** (`backend/src/services/notification.service.ts`):

1. A Reviewer approves or rejects an update. Inside the **same transaction** as the status update and the approval row, `notifyApproval` finds active users of that organisation whose role covers the change's department and inserts one notification each.
2. If anything in that transaction fails, the approval and its notifications roll back together.
3. **Idempotent**: `notifications` is unique on `(userId, changeId)` and rows are inserted with `createMany({ skipDuplicates: true })`, so a repeat call creates nothing.
4. **Tenant-safe in the database**: composite foreign keys `(userId, organisationId)` and `(changeId, organisationId)` make it impossible to store a notification linking a user and a change from different organisations.
5. The **designer who started the comparison** is also told, for approvals *and* rejections: one notification per decision (not one per change), naming the version pair, the change count, the reviewer and, for a rejection, the reason. It is anchored to the update's first change because every notification points at a change; the unique `(userId, changeId)` keeps it idempotent. The designer is looked up inside the comparison's own organisation.
6. Marketing is told only about **approved** changes; a rejection notifies Marketing nobody.

**Who is notified** (`DEPARTMENT_ROLES`): `MARKETING` and `SALES` changes notify Marketing users (one role covers both teams). `OPERATIONS` and unclear departments notify nobody because there is no matching role yet; they still appear in the approved feed. The schema stores a single `affectedDepartment` per change; supporting several would need a `change_departments` join table.

**Read state** is `readAt` (null = unread). The message is a snapshot written at approval time. The bell polls every 60 seconds and on window focus (no WebSockets); marking read updates the screen immediately and is corrected by re-fetching from the server if the call fails.

| Method | Path                           | Roles    | Notes                                              |
| ------ | ------------------------------ | -------- | -------------------------------------------------- |
| GET    | `/api/notifications`           | any role | the caller's own only; `?unread=true&limit=` ; returns `{ items, unreadCount }` |
| PATCH  | `/api/notifications/:id/read`  | any role | 404 unless it belongs to the caller                |
| PATCH  | `/api/notifications/read-all`  | any role | marks only the caller's own                        |
| GET    | `/api/dashboard/designer`      | DESIGNER | now returns real activity (counts, recent uploads, comparisons needing attention) |

Marketing cannot call `GET /api/reviews`, `PATCH /api/reviews/:id/decision` or `DELETE /api/documents/:id` (403), and another user's notification returns 404, even inside the same organisation.

**Project review status.** Each project in the Projects table and in *Recently updated projects* shows `Pending review`, `Approved`, `Rejected`, or `Not compared yet`. It is calculated by the server from the project's newest finished comparison (`reviewStatus` on `/api/projects`); nothing is stored twice.

## Interface and design system

One shell for every role: a sidebar with role-specific navigation (drawer on phones), a top bar with organisation, notification bell and user menu. Colours and spacing are tokens in `frontend/src/index.css` (`@theme`): canvas `#F7F7F2`, surface `#FFFFFF`, primary green `#244C3A`, sage `#849783`, soft green `#F1F4EE`, terracotta `#C47B58`, ink `#252B27`, muted `#727A73`, border `#E5E9E2`; Inter font. Reusable pieces live in `frontend/src/components/ui/` (Button, Field/Input/Select/Textarea, DataTable, EmptyState, Skeleton, Alert, PageHeader/Section, ConfirmationDialog, Toast, StatStrip) and `components/shell/` (AppSidebar, TopNavigation, NotificationPanel, UserMenu). `DataTable` renders a table on tablet and up and stacked cards on phones. New frontend dependencies: `lucide-react` (icons) and `@fontsource-variable/inter` (self-hosted font).

## Deployment notes

Frontend and backend can be separate services. If they live on different sites set `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`, `CORS_ORIGINS=<frontend origin>` on the backend and `VITE_API_URL=<backend>/api` on the frontend. Run `npm run build && npm run db:deploy && npm start` for the backend.

### Deploying the backend and database on Railway

`backend/railway.json` already holds the build, start, pre-deploy migration and health-check settings, so the service needs only variables.

1. **Database**: in a Railway project choose *New → Database → PostgreSQL*.
2. **Backend**: *New → GitHub Repo*, pick this repository, and set the service's **Root Directory** to `backend`.
3. **Variables** on the backend service (Raw Editor):

```
DATABASE_URL=${{Postgres.DATABASE_URL}}
NODE_ENV=production
JWT_ACCESS_SECRET=<48+ random characters>
JWT_REFRESH_SECRET=<a different 48+ random characters>
CORS_ORIGINS=https://<your-frontend-origin>
COOKIE_SECURE=true
COOKIE_SAMESITE=none
OPENAI_API_KEY=<your key>
```

   Generate each secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. `${{Postgres.DATABASE_URL}}` is a Railway reference to the database service's private URL (use the name of your database service). `COOKIE_SAMESITE=none` with `COOKIE_SECURE=true` is needed when the frontend is on a different domain.
4. **Public URL**: backend service → *Settings → Networking → Generate Domain*. Set the frontend's `VITE_API_URL` to `https://<that-domain>/api` and rebuild the frontend.
5. **What happens on each deploy**: Railway runs `npm run build` (`prisma generate` + `tsc`), then the pre-deploy command `npm run db:deploy` (`prisma migrate deploy`, so the schema is migrated before the new version takes traffic), then `npm start`, and waits for `GET /api/health`.
6. **Seed the test accounts once**: copy the database's *public* URL (`DATABASE_PUBLIC_URL`, the private one only works inside Railway) and run, from `backend/`:

```powershell
$env:DATABASE_URL = "<DATABASE_PUBLIC_URL>"; npm run db:seed
```

**Uploaded files**: Railway containers have a temporary disk, so the stored copy of each uploaded original is lost on redeploy. The extracted text and every version stay in PostgreSQL, so the app keeps working. To keep the originals, attach a Railway Volume to the backend service and set `STORAGE_DIR` to its mount path.

## Known limitations (current phase)

- No password reset or self-service signup (users are seeded).
- Marketing users and the designer who started a comparison receive notifications. Reviewers are not told when a new update is waiting, and there is no Operations role, so Operations changes notify nobody.
- A reviewer cannot approve part of an update: if one change is wrong the whole update is rejected and the designer uploads a corrected version.
- A document version that has been compared cannot be removed.
- A change has a single affected department.
- Notifications refresh by polling (60 s), not push.
- There is no settings or profile page.
- Review decisions cannot be reopened or reversed.
- The review list shows at most 200 changes per status; there is no pagination yet.
- Cross-site cookie deployments (`SameSite=none`) would warrant an explicit CSRF token on `/auth/refresh` and `/auth/logout`.
