# Medora HMS — Software Requirements Specification (SRS)

**Nanjing University of Information Science & Technology (NUIST)**  
**Software Project Development Training | Deliverable D-1**  
**Project:** Medora Hospital Management System  
**Specification version:** 1.2 (Final) | **Code baseline:** `5cef64b` | **Date:** 23 December 2026

| Team member | Student ID | Role |
|---|---|---|
| JAYED A K M | 202353080098 | Team leader |
| HOSSAIN MD ZUBAIR | 202353080110 | Team member |
| INSAN ALI | 202353080096 | Team member |
| AKTER NAHIDA | 202353080027 | Team member |

<!-- body -->

## Contents

1. Introduction
2. Overall description and user roles
3. Use case model
4. Functional requirements
5. Non-functional requirements
6. External interfaces and data requirements
7. Acceptance and requirements traceability
8. Glossary
9. References

## 1. Introduction

### 1.1 Purpose

This Software Requirements Specification (SRS) defines the functional behavior, user access rules, system interfaces, data requirements and quality constraints of Medora HMS. It is intended for the project team, course instructor, testers and evaluators. Requirements describe what the system shall do and provide an agreed basis for implementation verification and the final defense. The specification is aligned with the final source-code baseline identified on the cover and the course D-1 deliverable [1, 2].

### 1.2 Project overview and problem statement

Hospital administrative work involves linked activities: registering patients, maintaining clinician records, booking appointments, allocating hospital beds, scheduling procedures and recording payments. When these activities are managed separately, staff may encounter duplicated records, incompatible schedules, unavailable beds and inconsistent billing. Clinicians also need timely access to relevant patient histories without receiving unrestricted access to hospital financial or administrative data.

Medora HMS is a web-based hospital operations application that consolidates these activities in a relational database and provides role-specific interfaces for administrators, operational staff and doctors. It supports current workflows, rather than functioning solely as a static information website.

### 1.3 Objectives

- Maintain consistent, searchable patient, doctor, department and cabin records.
- Coordinate appointments, operations and admissions while preventing incompatible bookings and occupancy.
- Provide authorized doctors with patient histories and a controlled consultation workflow.
- Generate invoices and record payments with consistent financial calculations.
- Protect sensitive data through authentication, role-based and patient-level authorization, and traceable changes.
- Deliver a responsive, usable full-stack application suitable for an English-language academic demonstration.

### 1.4 Scope and boundaries

In scope: authentication and account approvals; user/profile photos; operational dashboard and analytics; master data; appointments; admissions and discharge; cabins and beds; procedures; billing and payment records; clinical history and consultations; notifications, search and audit logs.

Out of scope: public patient self-service accounts, pharmacy inventory, laboratory and imaging systems, electronic prescribing, insurance claims, online payment processing, automated clinical decisions, integration with external hospital systems and production healthcare deployment certification. Patient entries are records, not login accounts. Financial recording does not charge a card or transfer funds.

## 2. Overall description and user roles

### 2.1 Product perspective

Medora is a standalone full-stack application with a React 18/TypeScript frontend, an Express.js/Node.js/TypeScript backend and MySQL relational storage. The frontend consumes RESTful JSON APIs. Passwords are hashed with bcrypt, and protected requests use JWT authentication. The system runs locally with a configured database and can be deployed separately; cloud deployment is not assumed.

### 2.2 Actors and user characteristics

Medora HMS has exactly three user roles: Administrator, Staff and Doctor. All three can sign in, sign out, manage their own profile, search authorized records and view their own notifications. A prospective staff member may submit a registration request before authentication; pending staff have no access to hospital records. Patients are managed records, not system users.

| Actor | Responsibilities and permission boundary |
|---|---|
| Administrator (admin) | Oversees hospital operations, records, billing, access approval, role assignments, analytics and audit logs; can view clinical records and update patient clinical summaries. Cannot author a doctor's consultation. |
| Operational staff (staff) | May submit a staff registration request before authentication; after approval, handles patient demographics, doctors, departments, cabin allocation, bookings, admissions, procedures and billing. Cannot manage accounts, audit logs or protected clinical notes. |
| Doctor (doctor) | Uses a linked professional profile and updates own availability; views assigned appointments, procedures and admissions, accesses eligible patients and their histories, updates clinical summaries and authors own consultations. Cannot manage billing, staff accounts, departments, cabins or the complete hospital directory. |

### 2.3 Role-based access matrix

“Full” means access within business rules; “Scoped” means doctor identity or authorized care relationship limits access. A dash means no access. The matrix distinguishes UI from API permissions; the backend enforces the restrictions.

| Capability | Admin | Staff | Doctor |
|---|---|---|---|
| Own account / profile photo | Full | Full | Full |
| Dashboard | Hospital | Hospital | Scoped |
| Analytics and billing | Full | Full | — |
| Departments | Manage | Manage | Read-only API; no management page |
| Doctor directory / availability | Manage | Manage | Own professional profile and availability only |
| Patient demographics | Manage | Manage | Scoped read |
| Patient clinical summary / history | Read / update | — | Scoped read / update |
| Appointment creation and editing | Full | Full | — |
| Appointment status changes | Full | Full | Assigned only |
| Cabins | Manage | Manage | Assigned inpatient cabins via API; no management page |
| Admissions and operations | Manage | Manage | Assigned records, read-only |
| Consultations | Read | — | Own authorship; scoped history |
| Account approvals, roles, audit log | Full | — | — |
| Notifications, search | Full | Full | Scoped |

### 2.4 Operating assumptions

- The local installation has a supported Node.js environment, MySQL, configured backend environment variables and an initialized or migrated database.
- Each doctor account is linked to a unique eligible clinician profile; patients do not authenticate.
- Users enter valid and appropriately authorized information. Demonstrations and testing use synthetic records rather than real patients.
- A network connection between browser and backend is available; internet access is not required for ordinary local operations once dependencies are installed.

<!-- pagebreak -->

## 3. Use case model

### 3.1 UML use case diagram

![Medora HMS use case diagram](diagrams/use-case-diagram.png)

*Figure 1. Medora HMS UML use case diagram with three actors.*

Administrator and Staff share the operational use cases shown in the center; the Doctor has separate, scoped clinical use cases. All three share authentication, own-profile management, search and notifications. Staff registration represents a prospective staff member before account approval. Doctor-only clinical actions remain subject to assignment, patient scope and consultation authorship (Section 2.3).

<!-- pagebreak -->

### 3.2 Detailed use case descriptions

**UC-01 — Register, approve and sign in**

| Item | Description |
|---|---|
| Primary actors | Staff (prospective, then approved); Administrator |
| Preconditions | Prospective staff is not authenticated; admin is authenticated for approval. |
| Main flow | Prospective staff submits valid registration details. System creates a pending staff account. Admin reviews and approves it. Approved staff submits credentials and receives an authenticated session. |
| Alternate flows | Duplicate email or invalid data is rejected; pending, rejected or blocked accounts cannot sign in; invalid credentials fail safely. |
| Postconditions | Approved user can access only their permitted features; account decisions are auditable. |
| Requirements | FR-01–FR-06 |

**UC-02 — Maintain patient records**

| Item | Description |
|---|---|
| Primary actor | Administrator or Staff |
| Preconditions | Authorized user is signed in. |
| Main flow | Search patient directory; register a patient with valid demographics; optionally upload a photo; open or edit the record; archive when permitted. |
| Alternate flows | Invalid values are rejected; a record with active or protected dependencies cannot be archived; staff cannot submit clinical notes. |
| Postconditions | Patient record is persisted, searchable and linked to its history; changes reflect permitted fields only. |
| Requirements | FR-08, FR-10–FR-12 |

**UC-03 — Schedule an appointment**

| Item | Description |
|---|---|
| Primary actor | Administrator or Staff |
| Preconditions | Eligible patient and doctor exist; user has scheduling permission. |
| Main flow | Select patient, doctor, date, start time and duration; validate availability and both schedules; save; display booking in calendar/list view. Assigned doctor may update status. |
| Alternate flows | Invalid time, unavailable clinician or conflicting appointment/operation is rejected; terminal statuses cannot be improperly reopened. |
| Postconditions | One valid appointment is stored; schedule and notifications reflect the change. |
| Requirements | FR-13–FR-15, FR-33 |

**UC-04 — Admit and discharge a patient**

| Item | Description |
|---|---|
| Primary actor | Administrator or Staff |
| Preconditions | Patient is eligible; clinician and available cabin exist. |
| Main flow | Select patient, doctor and cabin; admit patient; mark cabin occupied; later select active admission and discharge; release cabin; preserve admission history. |
| Alternate flows | Occupied/maintenance cabin or duplicate active admission is rejected; repeated discharge is prevented. |
| Postconditions | Patient, cabin and admission states are updated together. Discharged stay becomes eligible for billing. |
| Requirements | FR-16–FR-19, FR-25 |

**UC-05 — Schedule and complete an operation**

| Item | Description |
|---|---|
| Primary actor | Administrator or Staff |
| Preconditions | Eligible patient and surgeon exist. |
| Main flow | Enter procedure, clinician, date, time, duration and cost; validate availability and conflicts; save operation; later record completion or cancellation. |
| Alternate flows | Invalid timing, conflicts or invalid status transitions are rejected. Doctor can review assigned procedures but cannot change their operational status. |
| Postconditions | Procedure history remains available; completed unbilled operation may be included in an invoice. |
| Requirements | FR-20–FR-22, FR-25 |

**UC-06 — Create invoice and record payment**

| Item | Description |
|---|---|
| Primary actor | Administrator or Staff |
| Preconditions | Patient exists; linked stays are discharged and procedures completed and unbilled, if selected. |
| Main flow | Select patient and eligible charges; add applicable manual lines; calculate totals; save invoice; print invoice; record full payment when received; print receipt. |
| Alternate flows | Already-billed charges, invalid amounts, duplicate payment or modification of a paid invoice are rejected. |
| Postconditions | Invoice and item/payment history remain consistent; outstanding balances reflect payment. |
| Requirements | FR-25–FR-29 |

**UC-07 — Review patient history and document a consultation**

| Item | Description |
|---|---|
| Primary actor | Doctor |
| Preconditions | Authenticated, linked doctor has an authorized care relationship with patient. |
| Main flow | Open eligible patient; review clinical history; optionally update clinical summary with the current version; create a draft consultation; edit clinical findings; finalize; add an amendment with reason if a correction is subsequently needed. |
| Alternate flows | Unrelated patient access is denied; stale summary changes are rejected; other doctors' consultations cannot be edited; finalized records cannot be overwritten. |
| Postconditions | Clinical summary and consultation history retain the author, versions and relevant revisions; unauthorized users cannot read protected notes. |
| Requirements | FR-23, FR-24, FR-30–FR-32 |

**UC-08 — Manage staff access and audit activity**

| Item | Description |
|---|---|
| Primary actor | Administrator |
| Preconditions | Authenticated admin. |
| Main flow | Search staff accounts; approve, reject, block or unblock as permitted; create a linked doctor account if needed; filter audit log to review relevant actions. |
| Alternate flows | Invalid role or doctor link, duplicate account link, protected self/last-admin actions and forbidden state transitions are rejected. |
| Postconditions | Access reflects the account's current status and role; relevant operations are recorded in the audit log. |
| Requirements | FR-03–FR-06, FR-34 |

## 4. Functional requirements

All numbered functional requirements are mandatory for the defined scope unless expressly qualified. The system shall enforce security and business validation on the backend irrespective of frontend controls.

### 4.1 Authentication, account administration and profiles

| ID | System shall... |
|---|---|
| FR-01 | Provide staff registration before sign-in and validated login/logout for all three roles. Registration creates only pending staff accounts. |
| FR-02 | Issue authenticated sessions using JWT access and refresh tokens; validate account state on protected actions and revoke or invalidate sessions when required by logout or account changes. |
| FR-03 | Permit admins to list, create and manage staff accounts, approve/reject pending accounts and block/unblock accounts; prevent invalid state transitions and loss of the final active administrator. |
| FR-04 | Support the admin, staff and doctor roles and enforce permissions on every applicable API. A doctor account must be linked to a unique eligible doctor record through administrator-controlled creation. |
| FR-05 | Allow authenticated users to view and update permitted own profile fields, change passwords and manage profile photos; changes to a doctor's profile photo shall stay consistent with the linked clinician record. |
| FR-06 | Display appropriate feedback for invalid credentials, unapproved/blocked access, duplicate accounts or forbidden actions without disclosing confidential credentials. |

### 4.2 Dashboard, analytics and directory management

| ID | System shall... |
|---|---|
| FR-07 | Provide admin/staff dashboards with database-derived appointment, admission, cabin, patient, clinician, operations and balance indicators; provide doctor-specific views without hospital financial data. |
| FR-08 | Supply role-aware search, filtering and detail views in business modules; support global search over permitted records without exposing unauthorized results. |
| FR-09 | Present operational analytics for 7-, 30-, 90-day and custom date ranges (up to 366 days), including registrations, appointment activity, collected revenue and current cabin occupancy; restrict financial/aggregate analytics to admin/staff. |
| FR-10 | Permit admin/staff CRUD for departments and doctors (archive/restore doctors); preserve history and enforce availability. Doctors may view own professional profile, update own availability and read departments via API only. |
| FR-11 | Allow admin/staff to register, search, view, edit, archive and restore eligible patient records; preserve patient identity and historical relationships, with constraints on archiving active or protected records. |
| FR-12 | Support optional clinician, patient and staff profile photos, using a consistent avatar across relevant records and lists, initials when no photo exists and authorized access to protected media. |

### 4.3 Appointments

| ID | System shall... |
|---|---|
| FR-13 | Let admin/staff book and reschedule appointments for eligible patients and available doctors, using a future valid date/time and supported durations (15, 30, 45, 60, 90 or 120 minutes) within clinic hours (08:00–20:00). |
| FR-14 | Check intersecting doctor and patient schedules across appointments and operations; reject overlaps and enforce checks atomically to prevent concurrent conflicting bookings. |
| FR-15 | Display searchable calendar and list views with status and date filters. Permit admin/staff and assigned doctors to transition scheduled appointments to completed, cancelled or no-show; prevent invalid terminal transitions. |

### 4.4 Cabins, admissions and discharge

| ID | System shall... |
|---|---|
| FR-16 | Let admin/staff create, view, update and remove eligible cabins; support General, VIP and ICU categories, daily rate, and available, occupied or maintenance states. Restrict changes/removal for protected or occupied cabins. |
| FR-17 | Admit an eligible patient under an assigned doctor into an available cabin through one consistent database operation; prevent duplicate active admissions and assignment to unavailable cabins. |
| FR-18 | Complete discharge once, preserve admission history, update patient and cabin status atomically and make discharged unbilled stays available for billing. |
| FR-19 | Provide cabin availability and admission/discharge views with search/filter. Doctors may view assigned admissions and retrieve cabins for assigned inpatients via API only, without rates, occupancy changes or access to the cabin management page. |

### 4.5 Surgical operations

| ID | System shall... |
|---|---|
| FR-20 | Let admin/staff schedule and edit operations with eligible patient, surgeon, procedure, date/time, valid duration (30–480 minutes, in 15-minute increments) and nonnegative cost, within theatre hours (07:00–22:00). |
| FR-21 | Reject appointment/operation conflicts for both doctor and patient and enforce valid status changes from scheduled to completed or cancelled. |
| FR-22 | Display upcoming, completed and cancelled procedures with filters; expose only assigned operations to doctors, read-only and stripped of financial details. |

### 4.6 Patient clinical information

| ID | System shall... |
|---|---|
| FR-23 | Restrict a doctor's patient access to an authorized care relationship: a qualifying noncancelled appointment or operation, admission (including discharged), or their authored consultation. Apply this rule to record detail, search, photos and related histories. |
| FR-24 | Provide admin and eligible doctors with clinical summaries and longitudinal history; allow clinical summary updates with version control, historical before/after information and actor attribution. Exclude protected notes from staff responses and prevent staff from supplying them or overwriting existing notes. |

### 4.7 Billing and invoices

| ID | System shall... |
|---|---|
| FR-25 | Allow admin/staff to create invoices for a patient, with optional discharged admission and completed unbilled procedure charges and validated manual charge lines; prevent duplicate billing of linked services. |
| FR-26 | Compute each charge and total using fixed-precision CNY (yuan) arithmetic. Accommodation charges use started calendar days inclusive of admission and discharge, with a minimum of one day. |
| FR-27 | Display invoice lists, details, payment status, due amounts and overdue information; permit editing/removal only when allowed, safeguard paid invoices and preserve payment history. |
| FR-28 | Record receipt of full payment, not process an external transaction; enforce correct amount, status and one valid settlement, and make an appropriate printable invoice or receipt available. |
| FR-29 | Exclude doctor accounts from billing and payment interfaces and financial fields in scoped clinical responses, including charges in related histories. |

### 4.8 Consultations and medical history

| ID | System shall... |
|---|---|
| FR-30 | Permit authorized doctors to create their own draft consultations for eligible patients. Validate any associated appointment/admission matches the patient and doctor. Store complaint, observations, diagnosis, treatment plan, follow-up and applicable notes. |
| FR-31 | Permit the author to edit a draft and finalize it. Finalized records shall not be directly overwritten; the author may append an amendment with a reason, maintaining a revision history. |
| FR-32 | Allow admins to read consultation records without authoring/modifying them. Doctors may read their own consultation records and eligible patient histories; only the author may modify their consultation. Staff shall not access consultation content. |

### 4.9 Notifications, auditing and navigation

| ID | System shall... |
|---|---|
| FR-33 | Deliver relevant operational notifications to appropriate admin/staff users and assigned doctors. Provide user-specific lists/read actions. Check doctor assignment, original patient context and current authorization before revealing a notification. |
| FR-34 | Record relevant account and business mutations, clinical revisions and access denials with appropriate actor/action/time/entity metadata, avoiding protected clinical content in denial logs; permit admin-only searchable audit review. |
| FR-35 | Provide consistent role-aware navigation, validated forms, relevant feedback, detail views and contextual actions across dashboard, analytics, appointments, doctors, patients, cabins, admissions, operations, billing, departments, staff access and audit log. |

## 5. Non-functional requirements

### 5.1 Security, privacy and integrity

| ID | Requirement and acceptance criterion |
|---|---|
| NFR-01 | Authentication: all protected endpoints shall reject requests without a valid JWT; passwords shall be bcrypt-hashed and never stored or returned in plaintext. |
| NFR-02 | Authorization: enforce least privilege, role checks and doctor/patient relationship checks server-side. Unauthorized direct API requests shall fail or return no protected information; hiding a UI control alone is insufficient. |
| NFR-03 | Session security: access tokens shall be short-lived; refresh tokens shall use an HttpOnly, SameSite cookie (Secure in production); logout, invalidated accounts and revoked sessions shall not continue ordinary protected access. Default lifetimes are 15 minutes and 7 days respectively. |
| NFR-04 | Input and transport safeguards: validate inputs and allowed status transitions, use parameterized database access, limit JSON requests, apply rate limiting and security headers, configure CORS and avoid stack traces/secrets in client-facing errors. |
| NFR-05 | Image security: accept validated JPEG, PNG or WebP uploads up to 5 MB; inspect actual image content, constrain decoded dimensions (up to 8192 per side and 40 million pixels), normalize to 512 × 512 JPEG without embedded metadata and protect nonpublic media access. Failed uploads shall not leave an inconsistent profile. |
| NFR-06 | Confidentiality: omit clinical data from staff views and billing data from doctor views. Do not disclose patient photos, search hits, notifications or nested histories to an unauthorized doctor. Use synthetic demo data. |
| NFR-07 | Data integrity: enforce foreign keys, domain constraints, transactions and appropriate row locking for scheduling, occupancy and billing. Concurrent conflicting updates must fail safely; clinical summary versions and immutable finalized notes must preserve history. |

### 5.2 Usability, reliability and maintainability

| ID | Requirement and acceptance criterion |
|---|---|
| NFR-08 | Usability: present a consistent, uncluttered interface with focused pages, clear labels, useful status indicators and meaningful actions. Primary workflows shall be accessible through navigation at 1280 px desktop width; smaller screens should adapt without losing essential functions. |
| NFR-09 | Feedback and accessibility: provide loading, empty, error and success states; readable text, keyboard-operable controls and clear validation messages. Use confirmations for destructive or irreversible actions where appropriate. |
| NFR-10 | Error handling: use appropriate HTTP 2xx, 4xx and 5xx responses and structured JSON errors (except media responses); gracefully display validation, network and conflict errors without exposing internal details. |
| NFR-11 | Performance: queries should be indexed for relevant foreign keys and lookups; lists should use supported filters/pagination and avoid unnecessary fetching. Normal course-demo operations should respond without perceptible stalls on the local environment. No measured latency or concurrency SLA is claimed. |
| NFR-12 | Maintainability: separate frontend and backend; organize API routes, services, validation, database access and UI components with meaningful names and comments where needed; retain nonsecret environment examples and migrations. |
| NFR-13 | Portability and reproducibility: document prerequisites, database initialization/migrations, dependency installation, run/build/test commands and demo configuration. A new teammate should be able to reproduce the local setup from source. |
| NFR-14 | Data recovery: preserve durable relational records and provide schema/migration scripts; do not destructively reset existing data as part of ordinary startup. Backups and recovery policies are deployment responsibilities outside this course scope. |
| NFR-15 | Testing: maintain at least 15 functional test cases and 5 unit tests as required by the course; verify role boundaries, normal and invalid workflow cases, data integrity and builds on the release baseline. |
| NFR-16 | Version control and documentation: maintain at least 20 meaningful Git commits and genuine contributions from team members; include clear documentation in English, cite relevant dependencies/source material and ensure every member can explain their work. |

## 6. External interfaces and data requirements

### 6.1 User interfaces

Provide separate screens for authentication, dashboard, analytics, appointments, doctors, patients, cabins and beds, admissions, operations, billing, departments, staff access and audit log. Doctor navigation is limited to own dashboard and profiles, assigned appointments/admissions/operations and eligible patients with clinical histories and consultations. Department and assigned-inpatient cabin API read access does not grant access to their management pages (FR-10, FR-19). Forms shall display validation and business-rule errors.

### 6.2 Software and communication interfaces

- Frontend: React/TypeScript browser application with UI components and HTTP API client.
- Backend: Express/TypeScript REST API at the configured API base URL, using JSON for normal requests and responses, multipart uploads for permitted photos, and image responses for authorized media.
- Database: MySQL server using relational constraints, transactions, schema SQL, migrations and seeded demonstration records.
- Authentication: client sends access JWT on protected requests; refresh uses the restricted cookie mechanism; the server applies authorization to each resource.
- Printing: invoice and receipt views use browser printing; no external payment gateway is required.

### 6.3 Representative REST interface requirements

The entries below are a representative subset of the final implemented routes, not a substitute for the full D-2 API contract. Paths are relative to the API prefix (`/api`). Doctor access to clinical records is subject to assignment and patient scope. Read-only department access and the own-professional-profile rule are stated separately in Section 2.3.

| Method and path | Purpose / authorized actor |
|---|---|
| POST /auth/register | Submit staff registration before authentication |
| POST /auth/login | Authenticate eligible admin, staff or doctor |
| POST /auth/logout | Terminate session; all three roles |
| GET /doctors | Browse permitted clinicians; authenticated |
| POST /doctors | Create clinician; admin/staff |
| GET /patients/:id | Retrieve permitted patient record |
| POST /patients | Register patient; admin/staff |
| PATCH /patients/:id/clinical-summary | Update clinical summary; admin/authorized doctor |
| POST /appointments | Book appointment; admin/staff |
| PATCH /appointments/:id/status | Update status; admin/staff/assigned doctor |
| POST /admissions | Admit patient; admin/staff |
| POST /admissions/:id/discharge | Discharge patient; admin/staff |
| POST /operations | Schedule operation; admin/staff |
| POST /invoices | Create invoice; admin/staff |
| POST /invoices/:id/pay | Record payment; admin/staff |
| POST /consultations | Create draft consultation; doctor |
| POST /consultations/:id/finalize | Finalize own consultation; doctor |
| POST /consultations/:id/amend | Amend own finalized consultation; doctor |

### 6.4 Logical data requirements

The baseline schema defines 17 core application tables; a separate migration ledger tracks applied migrations. Entity relationships must preserve identities and referential integrity. The design shall target third normal form for core entities, with deliberate snapshots, audit/history fields and derived workflow status retained where necessary for consistent historical records.

| Entity group | Tables and purpose |
|---|---|
| Identity and access | users, revoked_tokens — accounts, roles, clinician links and revoked sessions. |
| Master data | departments, doctors, patients, cabins — independent hospital records and reference data. |
| Operational records | appointments, admissions, operations — patient/clinician bookings, stays and procedure history. |
| Financial records | invoices, invoice_items, invoice_payments — billing header, charge detail and payment history. |
| Clinical records | consultations, consultation_revisions, patient_clinical_history — consultation state, revisions and summary change history. |
| Activity and notices | activity_logs, notifications — audit events and user-specific operational notifications. |

Patients and doctors may have multiple appointments, admissions and operations. Departments relate to doctors; cabins relate to stays; invoices relate to patient and eligible charges; items/payments relate to invoices. Consultations relate to patient and doctor and may link to outpatient or admission context. Account-to-doctor linking is unique for doctor users. The D-2 ER diagram shall show the actual keys and cardinalities.

## 7. Acceptance and requirements traceability

### 7.1 Acceptance scenarios

These are requirement-level acceptance checks, not a substitute for D-3 test execution evidence. A check is accepted only after its expected result is observed on the agreed baseline.

| Check | Requirements | Expected result |
|---|---|---|
| AC-01 Authentication | FR-01–06; NFR-01–03 | Pending user denied; approved user signs in and logs out; role/state checks hold on direct API requests. |
| AC-02 Master data | FR-08, FR-10–12 | Create, view, edit and remove/archive eligible records; preserve dependent history; filter/search results are correct. |
| AC-03 Photos | FR-05, FR-12; NFR-05–06 | Valid picture appears in relevant avatars, invalid upload fails, missing picture falls back to initials; unauthorized media denied. |
| AC-04 Appointment conflict | FR-13–15; NFR-07 | Valid booking saved; overlapping doctor/patient request rejected, including procedure conflict. |
| AC-05 Admission | FR-16–19; NFR-07 | Admit once to available cabin; reject second occupancy; discharge releases cabin. |
| AC-06 Operation | FR-20–22 | Valid operation stored, conflicts denied, completed/cancelled workflow enforced; doctor sees only permitted procedure. |
| AC-07 Clinical access | FR-23–24, FR-29–32; NFR-02,06–07 | Authorized doctor sees patient history, unrelated doctor denied; staff receives no protected notes; doctor receives no financial data. |
| AC-08 Clinical versioning | FR-24, FR-30–32 | Reject stale summary update; finalize own draft; retain amendment and revision history; prevent unauthorized edits. |
| AC-09 Billing | FR-25–29; NFR-07 | Correct accommodation/charge totals; reject duplicate billing/payment; paid invoice immutable; receipt printable. |
| AC-10 Analytics and privacy | FR-07–09, FR-33–35 | Data-led summaries and role-aware search and notifications; admin can review audit log; nonadmin cannot. |
| AC-11 Quality and build | NFR-04,08–16 | Supported screens usable at 1280 px; errors handled; clean build, tests and documentation reproducible. |

### 7.2 Course requirement coverage

| Course criterion [1] | SRS coverage / verification target |
|---|---|
| D-1 project overview and scope | Section 1 |
| D-1 user roles | Section 2; admin, staff and doctor |
| D-1 functional/non-functional requirements | Sections 4 and 5; numbered FR/NFR |
| D-1 use case diagram, at least 3 use cases | Figure 1; 23 use cases and eight detailed scenarios |
| D-1 glossary | Section 8 |
| Separate frontend/backend; ≥ 2 roles | Sections 2, 5 and 6; three authenticated roles |
| ≥ 3 full CRUD modules | FR-10/11/16; departments, doctors, patients and cabins (archive where history requires it) |
| ≥ 12 documented REST endpoints | Section 6.3; 18 representative endpoints; complete contract in D-2 |
| ≥ 5 related FK tables; 3NF | Section 6.4; 17 core schema tables; ER verification in D-2 |
| Complete UI, search/filter, 1280 px UX | FR-08/35; NFR-08/09; AC-02/11 |
| ≥ 15 functional tests and ≥ 5 unit tests | NFR-15; D-3 test plan/results, unit tests and bug log |
| ≥ 20 meaningful Git commits; team contribution | NFR-16; actual repository history and individual contribution review |

The final project must be evaluated through the actual repository, D-2 design report, D-3 verified test report, D-4 defense presentation and D-5 source/setup package. This SRS states behavior and acceptance criteria; it does not assert production regulatory compliance or replace separate verification evidence.

## 8. Glossary

| Term | Definition |
|---|---|
| HMS | Hospital Management System; the application domain of Medora. |
| SRS | Software Requirements Specification: document describing required system behavior and quality. |
| CRUD | Create, Read, Update and Delete; archive/restore is used where safe historical retention is necessary. |
| RBAC | Role-based access control: permission decisions based on assigned role. |
| Care relationship | Authorized link between a doctor and patient established through eligible care records, as specified in FR-23. |
| JWT | JSON Web Token used for authenticated sessions. |
| bcrypt | Password hashing algorithm used to protect stored passwords. |
| REST API | Resource-oriented HTTP interface for the frontend and backend to exchange data. |
| FK / 3NF | Foreign key enforces relationships; third normal form reduces avoidable data redundancy. |
| Cabin | Assignable hospital accommodation/bed record; availability is controlled by admission and maintenance state. |
| Admission / discharge | Start/end of inpatient stay, linked to patient, doctor and cabin. |
| Consultation | Clinical documentation authored by a doctor, initially draft and subsequently finalized. |
| Amendment | Reasoned correction/addition to a finalized consultation that preserves prior revisions. |
| Audit log | Protected record of significant actions for accountability and review. |
| CNY | Chinese yuan, the billing currency used in the application. |
| UI / UX | User interface / user experience. |

## 9. References

[1] Software Project Development Training, instructor-provided course overview PDF, “Technical Requirements,” “Deliverables — What to Submit,” and “Grading Rubric,” course materials.

[2] Medora HMS, project source repository, commit 5cef64b: backend routes, controllers, services, validators and middleware; frontend pages/components; database schema and migrations; package manifests. Repository: https://github.com/akmjayedcodexa/Medora-HMS

[3] Medora HMS test suites and setup scripts in the same release baseline; detailed execution evidence is maintained separately in the D-3 Test Report.
