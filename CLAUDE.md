# IMPORTANT

## FOR QUERIES REFER TO THIS PDF C:\dev\Fute_assignment\FUTE_Developer_Practical_Test.pdf

# Project Context: Project Change Desk — FUTÉ Full-Stack AI Developer Assessment

## 1. Your role

Act as a senior full-stack engineer, software architect, and technical implementation partner.

We are building a working application for a Full-Stack AI Developer practical assessment conducted by FUTÉ.

Your responsibility is to help me build a functional, maintainable, secure, and deployable application that satisfies the assessment requirements.

Work with me step by step. Prioritise correct functionality, backend security, tenant isolation, AI integration, and maintainable architecture over unnecessary visual complexity.

Do not overengineer the project. Make practical engineering decisions that can be explained confidently in a 30-minute technical demonstration.

**Important:** For now, understand the complete context and inspect the existing repository. Do not immediately generate the entire application. First explain the architecture, proposed database design, project structure, implementation sequence, and important technical decisions. Wait for my confirmation before making major implementation changes.

---

## 2. Project overview

We are building an application called **Project Change Desk** for a fictional real-estate development company.

The business problem:

When a design team updates a project brief, other departments such as Marketing and Sales need to understand what has changed and how those changes affect their work.

Currently, people may manually compare different document versions, identify changes, communicate the impact, and wait for approval.

Our application should simplify this process.

### Main workflow

1. A Designer uploads a new version of a project document.
2. The system compares the new version with the previous version.
3. OpenAI analyses the differences and generates structured change summaries.
4. The changes are submitted for review.
5. An authorised Reviewer approves or rejects each change.
6. Once approved, changes become visible to relevant departments.
7. Marketing users can view approved changes and receive in-app notifications.

The application must support multiple independent client organisations using one reusable codebase.

---

## 3. Technology stack

Use the following stack unless there is a strong technical reason to suggest an alternative.

### Frontend

- React
- TypeScript
- Tailwind CSS
- React Router for navigation
- Axios or an equivalent API client
- Context API or a lightweight state-management approach where necessary

### Backend

- Node.js
- Express.js
- TypeScript
- REST APIs
- JWT-based authentication
- Role-based access control

### Database

- PostgreSQL
- Prisma ORM preferred for schema management and migrations

### AI integration

- OpenAI API
- Structured JSON output for change analysis
- Server-side API integration only

### Deployment

- React frontend and Node.js backend may be hosted as separate services.
- Use one shared application architecture for all organisations.
- Use a shared PostgreSQL database with strict organisation-level data isolation.
- Never create separate application codebases or organisation-specific deployments for Alpha and Beta.

### Important security rule

Never expose the OpenAI API key, database credentials, JWT secrets, or other private environment variables in frontend code or Git.

Use environment variables and provide an `.env.example` file containing variable names without real credentials.

---

## 4. Multi-tenant architecture

This is one of the most important assessment requirements.

We have two fictional organisations:

- Alpha
- Beta

Both organisations use the same application and backend.

They must not be able to access each other's projects, documents, changes, approvals, or notifications.

### Correct architecture

One reusable codebase:

- One React frontend application
- One Node.js backend application
- One PostgreSQL database
- Multiple organisations separated through organisation-level data isolation

Do not create two separate deployments for Alpha and Beta.

Adding Beta should require creating organisation records, users, projects, and configuration—not copying the application.

### Tenant isolation

Every organisation-owned database record must be associated with an organisation ID where appropriate.

For example:

- Projects
- Documents
- Comparisons
- Changes
- Approvals
- Notifications

The backend must derive the organisation identity from the authenticated user/session and validate access on every protected request.

Never trust an organisation ID supplied by the frontend without validating it.

A user must not access another organisation's data by changing a URL parameter, request body, or API endpoint.

Consider PostgreSQL Row-Level Security as an additional protection if it fits the implementation, but do not add complexity unnecessarily.

---

## 5. User roles and dashboards

We need three role-specific dashboards.

### A. Designer Dashboard

Purpose: Upload revised project documents and initiate comparisons.

Features:

- View organisation projects.
- Select a project.
- Upload a new document version.
- Support TXT files and text-based PDFs.
- View previously uploaded versions.
- See document version numbers, upload timestamps, and uploader information.
- Initiate AI comparison between two versions.
- View generated changes.
- Track whether changes are pending, approved, or rejected.

Designers must not be allowed to approve changes.

### B. Reviewer Dashboard

Purpose: Review and make decisions on proposed changes.

Features:

- View pending changes.
- Open individual change details.
- See the old value and new value.
- Review supporting evidence from both document versions.
- See affected departments.
- See suggested actions.
- See whether an impact is inferred or uncertain.
- Approve or reject a change.
- Add a comment when making a decision.
- View approval and rejection history.

Only authorised Reviewer users can approve or reject changes.

The backend must enforce this restriction.

### C. Marketing Dashboard

Purpose: Understand approved project changes that affect Marketing and Sales.

Features:

- View approved changes.
- Filter changes by project, department, and date where useful.
- View old and new values.
- Understand the business impact.
- Read suggested actions.
- View relevant in-app notifications.
- Mark notifications as read.

Marketing users must not be able to approve changes or view unapproved changes as current approved information.

---

## 6. Seeded test accounts

Create the following four test users.

| Organisation | User role | Purpose                                   |
| ------------ | --------- | ----------------------------------------- |
| Alpha        | Designer  | Upload documents and initiate comparisons |
| Alpha        | Reviewer  | Approve or reject proposed changes        |
| Alpha        | Marketing | View approved changes and notifications   |
| Beta         | Reviewer  | Verify tenant isolation                   |

Use clear test credentials for local development and document them in the README.

Do not expose real production credentials.

The authentication system must identify the user's organisation and role after login.

The frontend should show the appropriate dashboard based on the authenticated user's role.

However, frontend route protection is only for user experience. Actual permission enforcement must happen in the backend.

---

## 7. Document versioning

The application must support two document versions for the same project.

For every uploaded document, store:

- Original document content or securely stored file reference
- Document name
- Project ID
- Organisation ID
- Version number
- Uploaded by
- Upload timestamp
- File type

Never overwrite an existing version.

For example:

Cedar Heights:

- Version 1
- Version 2
- Version 3

Users should be able to see previous versions and their metadata.

Initially, support:

- TXT files
- Text-based PDFs

Handle invalid files, empty documents, unsupported formats, and missing project information gracefully.

---

## 8. AI-powered change detection

Use OpenAI to generate structured change summaries.

The system should compare two versions of the same project document.

For every detected change, return:

- Field or section that changed
- Old value
- New value
- Evidence from the previous version
- Evidence from the new version
- Affected department
- Suggested action
- Confidence or uncertainty indicator
- Whether the business impact is inferred

Example:

Previous version:
Entrance facade: limestone.

New version:
Entrance facade: terracotta.

Expected structured result:

- Field: Entrance facade
- Old value: Limestone
- New value: Terracotta
- Evidence: The corresponding statements from both document versions
- Affected department: Marketing
- Suggested action: Review marketing materials and project visuals to reflect the updated facade material
- Impact type: Inferred
- Status: Pending review

Another example:

Previous version:
Clubhouse area: 1,200 sqm.

New version:
Clubhouse area: 1,350 sqm.

The system should identify the numerical change and explain the possible impact without inventing unsupported facts.

### Important AI reliability requirements

Do not blindly trust the LLM.

- Use structured output with a defined schema.
- Validate the response on the backend.
- Keep evidence linked to the actual document content.
- Do not allow the model to invent old or new values.
- Distinguish factual differences from inferred business impacts.
- If the model is uncertain, explicitly label the uncertainty.
- If OpenAI fails or times out, do not crash the application.
- Preserve the document versions and allow the comparison to be retried.

### Important architectural decision

The application should use deterministic document comparison as the source of truth for factual differences wherever possible.

OpenAI should primarily help interpret the differences, identify potentially affected departments, and suggest business actions.

Do not rely exclusively on an LLM to decide whether two documents contain different values.

For the initial implementation, keep the comparison approach simple and suitable for the supplied assessment documents.

---

## 9. RAG — future enhancement, not part of the initial implementation

We may implement Retrieval-Augmented Generation later.

Do not start building RAG now.

The initial version should work correctly without:

- Vector databases
- Embedding pipelines
- LangChain
- LangGraph
- Complex agent architectures

Later, we may introduce PostgreSQL pgvector or another suitable vector database to retrieve organisation-specific guidelines, project policies, and business rules.

If RAG is introduced, organisation-level filtering must also apply to retrieved documents and chunks.

The AI must never retrieve another organisation's private information.

For now, build a clean AI integration layer that can be extended with RAG later without rewriting the entire application.

---

## 10. Approval workflow

Every generated change must initially have a pending-review status.

Suggested statuses:

- PENDING
- APPROVED
- REJECTED

Workflow:

1. Designer uploads a revised document.
2. Comparison is performed.
3. Changes are generated and stored as pending.
4. Reviewer examines the changes.
5. Reviewer approves or rejects each change with a comment.
6. The decision and reviewer information are stored in the database.
7. Approved changes become visible in the approved-change feed.
8. Relevant departments receive in-app notifications.

Only approved changes should become the current approved information.

Rejected changes must not appear as approved changes.

Keep a decision history for auditability.

Do not allow a Designer or Marketing user to bypass the approval workflow by directly calling an API.

---

## 11. Notifications

Implement simple in-app notifications.

When a change is approved:

- Identify its affected department.
- Create notifications for relevant users in that organisation.
- Display notifications in the appropriate dashboard.
- Allow users to mark notifications as read.

No email, WhatsApp, or external notification integration is required for this assessment.

Make sure notifications are also tenant-isolated.

---

## 12. Exact synthetic assessment data

Use the following documents as the initial test data.

Do not replace these values with invented real-world client information.

### Alpha — Project A — Cedar Heights — Version 1

Project: Cedar Heights (fictional).

Entrance facade: limestone.

Clubhouse area: 1,200 sqm.

Sales gallery opening: 15 March 2027.

Apartment mix: 2 and 3 BHK.

### Alpha — Project A — Cedar Heights — Version 2

Project: Cedar Heights (fictional).

Entrance facade: terracotta.

Clubhouse area: 1,350 sqm.

Sales gallery opening: 22 March 2027.

Apartment mix: 2 and 3 BHK.

Expected differences:

1. Entrance facade: limestone → terracotta.
2. Clubhouse area: 1,200 sqm → 1,350 sqm.
3. Sales gallery opening: 15 March 2027 → 22 March 2027.
4. Apartment mix: unchanged.

### Beta — Project B — Maple Court — Version 1

Project: Maple Court (fictional).

Entrance facade: brick.

Clubhouse area: 800 sqm.

Sales gallery opening: 10 April 2027.

Use these records to demonstrate that Alpha and Beta data remain isolated.

---

## 13. Suggested database entities

Design a relational schema that supports the requirements.

Initial entities to consider:

### Organisation

- id
- name
- slug
- branding/configuration
- approval settings
- created_at

### User

- id
- organisation_id
- name
- email
- password_hash
- role
- created_at

### Project

- id
- organisation_id
- name
- description
- created_at

### Document

- id
- organisation_id
- project_id
- version_number
- file_name
- file_type
- original_content or file reference
- uploaded_by
- created_at

### Comparison

- id
- organisation_id
- project_id
- old_document_id
- new_document_id
- status
- error information if applicable
- created_at

### Change

- id
- organisation_id
- comparison_id
- field_name
- old_value
- new_value
- old_evidence
- new_evidence
- affected_department
- suggested_action
- confidence/uncertainty metadata
- impact_type
- status
- created_at

### Approval

- id
- organisation_id
- change_id
- reviewer_id
- decision
- comment
- created_at

### Notification

- id
- organisation_id
- user_id
- change_id
- message
- is_read
- created_at

You may refine the schema, relationships, constraints, and indexes as needed.

Avoid unnecessary tables and abstractions.

Use proper foreign keys, unique constraints, and indexes.

Ensure document versions cannot accidentally overwrite one another.

---

## 14. Suggested API structure

Use REST APIs with clear separation of routes, controllers, services, middleware, and database access.

Possible endpoints:

### Authentication

- POST /api/auth/login
- GET /api/auth/me

### Projects

- GET /api/projects
- POST /api/projects
- GET /api/projects/:id

### Documents

- POST /api/projects/:id/documents
- GET /api/projects/:id/documents
- GET /api/documents/:id

### AI comparison

- POST /api/projects/:id/compare
- GET /api/comparisons/:id

### Reviews

- GET /api/reviews/pending
- PATCH /api/changes/:id/decision

### Approved changes

- GET /api/changes/approved

### Notifications

- GET /api/notifications
- PATCH /api/notifications/:id/read

These are suggested routes, not mandatory names. Improve them if needed while keeping the API understandable.

Every protected endpoint must validate authentication, organisation ownership, and role permissions.

---

## 15. Security requirements

Security is a major part of the assessment.

Implement:

- Password hashing.
- Secure JWT authentication.
- Authentication middleware.
- Role-based authorisation.
- Organisation-level access control.
- Server-side validation.
- File type and size validation.
- Safe file handling.
- Environment-variable-based secrets.
- Appropriate error handling.
- Protection against direct API access to another organisation's resources.

Never trust the organisation ID, user role, or approval status sent by the frontend.

Never allow users to modify their own role through normal API requests.

An Alpha user must never access Beta's project, even by manually changing an API URL.

---

## 16. Reliability and error handling

Handle these scenarios:

- Invalid file upload.
- Empty document.
- Unsupported file format.
- Missing project.
- Document version conflict.
- OpenAI API timeout.
- OpenAI API failure.
- Invalid or malformed AI response.
- Database failure.
- Unauthorised approval attempt.
- Cross-organisation access attempt.

The application should return useful error messages without exposing internal stack traces or secrets.

An AI failure must not destroy uploaded documents or silently mark changes as approved.

Allow a failed comparison to be retried.

---

## 17. Testing requirements

At minimum, create:

### Test 1: Organisation access control

Verify that a Beta user cannot access an Alpha project.

This must test the backend, not merely whether the frontend hides the project.

### Test 2: Workflow or AI parsing

Verify that a document comparison or structured AI response is correctly processed and validated.

Use mocked AI responses where appropriate so the test does not require a real OpenAI API call.

Provide clear commands to run tests.

---

## 18. UI and design direction

The interface should be simple, clean, professional, and usable.

Prioritise functionality over elaborate visual design.

Design principles:

- Clean light theme.
- Minimal and consistent layout.
- Professional typography.
- Clear navigation.
- Consistent spacing.
- Responsive design.
- Useful tables and filters.
- Clear status indicators.
- Simple upload experience.
- Easy-to-understand change comparison.
- Clear pending, approved, and rejected states.

Avoid:

- Excessive gradients.
- Overly colourful interfaces.
- Unnecessary animations.
- Generic dashboard cards everywhere.
- Complex UI that does not improve the workflow.

Each role should see a dashboard relevant to its responsibilities.

Do not create three separate frontend applications. Use one application with role-specific dashboard routes and components.

---

## 19. Deployment and submission requirements

The final submission should include:

- Working cloud application URL.
- Test account details shared securely.
- Git repository with meaningful commit history.
- README with setup instructions.
- Environment variable documentation.
- Architecture diagram or sketch.
- Database schema or migrations.
- Test commands.
- Known limitations.
- AI integration explanation.
- Approximate API cost notes.
- Deployment explanation.

Never commit live credentials.

If cloud deployment or AI credentials are unavailable, clearly document the blocker and demonstrate local execution. However, those requirements will remain unverified until demonstrated.

---

## 20. Mandatory live demonstration

The application must support this 30-minute demonstration.

### First 5 minutes: Architecture

Explain:

- Frontend and backend architecture.
- Database structure.
- Multi-tenant design.
- Authentication and authorisation.

### Next 10 minutes: Main workflow

1. Login as Alpha Designer.
2. Upload Cedar Heights Version 1.
3. Upload Cedar Heights Version 2.
4. Run AI comparison.
5. Show detected changes.
6. Show pending review.
7. Login as Alpha Reviewer.
8. Approve a change.
9. Login as Alpha Marketing.
10. Show approved changes and notifications.

### Next 5 minutes: Security

1. Login as Beta Reviewer.
2. Attempt to access the Alpha project through a direct URL or API.
3. Demonstrate access denial.
4. Attempt approval using a non-reviewer account.
5. Demonstrate permission denial.

### Next 5 minutes: Live code modification

Be ready to make a small change requested by the interviewer, such as:

- Adding a status filter.
- Adding a validation rule.
- Modifying a workflow condition.

Explain and test the change.

### Final 5 minutes: Technical discussion

Explain:

- Deployment architecture.
- Failure handling.
- AI timeout handling.
- Security.
- Cost control.
- How to onboard 100 organisations using the same codebase.

---

## 21. Technical discussion topics to prepare for

Build the system so we can explain:

1. How organisation isolation is enforced in API requests and database queries.
2. What happens if OpenAI invents a change.
3. How approval bypass is prevented.
4. Where API keys are stored.
5. How to diagnose an AI timeout or cloud outage.
6. How to estimate and control AI API costs.
7. How another developer can run and maintain the application.
8. What should be improved before an enterprise release.
9. How the application can scale to 100 organisations.

---

## 22. Implementation priorities

Follow this order. Do not jump to advanced features before the core workflow works.

**Phase 1 — Foundation**

- Inspect repository.
- Set up frontend and backend.
- Configure PostgreSQL.
- Design schema and migrations.
- Create Alpha and Beta organisations.
- Seed four test users.
- Implement authentication.

**Phase 2 — Tenant isolation and roles**

- Authentication middleware.
- Organisation-scoped queries.
- Role-based authorisation.
- Three role-specific dashboards.
- Test cross-organisation access denial.

**Phase 3 — Documents**

- Project management.
- TXT and PDF upload.
- Document versioning.
- Document history.
- File validation.

**Phase 4 — AI comparison**

- Extract document text.
- Compare document versions.
- Integrate OpenAI.
- Validate structured output.
- Store proposed changes as pending.
- Handle AI errors and retries.

**Phase 5 — Review workflow**

- Pending-review screen.
- Approve/reject actions.
- Reviewer comments.
- Decision history.
- Approved-change feed.

**Phase 6 — Notifications**

- Generate notifications after approval.
- Display notifications in Marketing dashboard.
- Mark notifications as read.

**Phase 7 — Testing and deployment**

- Backend access-control test.
- Workflow/AI parsing test.
- Error handling.
- Cloud deployment.
- README and documentation.
- Prepare the live demonstration.

**RAG is explicitly outside the initial implementation scope.** We can revisit it after the core application works.

---

## 23. How I want you to work with me

I want to understand and own the implementation, not blindly accept generated code.

Follow these rules:

1. Explain important architectural decisions in simple, clear English.
2. Work in small, logical implementation steps.
3. Before changing existing code, inspect the repository and understand its structure.
4. Do not overwrite working functionality without explaining why.
5. Do not introduce unnecessary dependencies.
6. Keep the frontend, backend, and database responsibilities clearly separated.
7. Use TypeScript consistently where appropriate.
8. Follow clean naming conventions.
9. Validate inputs on the backend.
10. Keep API responses consistent.
11. Explain how to test each major feature.
12. Do not claim something works without verifying it.
13. Do not invent API keys, credentials, or environment values.
14. Keep the implementation aligned with the assessment requirements.
15. If a requirement is ambiguous, explain the ambiguity and recommend a practical solution before implementing it.

When providing code changes, explain:

- Which files are being created or modified.
- Why the change is needed.
- How the code works.
- How I can test it.

Avoid generating huge amounts of code in one step.

---

## 24. Your first task — understand before building

For now, do not start implementing the complete application.

First:

1. Inspect the current working directory and existing repository.
2. Identify whether a frontend, backend, or database setup already exists.
3. Summarise the project requirements in your own words.
4. Propose the final architecture.
5. Propose the database relationships.
6. Propose the folder structure.
7. Explain how authentication, role permissions, and tenant isolation will work.
8. Explain the document comparison and OpenAI workflow.
9. Identify important risks and potential assessment failure points.
10. Give me a practical implementation plan in the correct order.

Wait for my approval before beginning the first implementation phase.

**The goal is a working, secure, understandable application that satisfies the FUTÉ assessment—not an unnecessarily complicated enterprise platform.**
