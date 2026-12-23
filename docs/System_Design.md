# Medora HMS — System Design and Development Report

**Nanjing University of Information Science & Technology (NUIST)**  
**Software Project Development Training | Deliverable D-2**  
**Project:** Medora Hospital Management System  
**Version:** 1.1 (Revised design baseline) | **Application baseline:** `5cef64b` | **Date:** 23 December 2026

| Team member | Student ID | Role |
| --- | --- | --- |
| JAYED A K M | 202353080098 | Team leader |
| HOSSAIN MD ZUBAIR | 202353080110 | Team member |
| INSAN ALI | 202353080096 | Team member |
| AKTER NAHIDA | 202353080027 | Team member |

<!-- body -->

## Contents

1. Purpose and design scope
2. System architecture and implementation structure
3. Database design and entity relationships
4. REST API design and endpoint specification
5. Core workflows and integrity controls
6. User interface design and implementation evidence
7. Security, quality and deployment design
8. Requirements traceability and deliverable verification
9. References

## 1. Purpose and design scope

This document describes the architecture, persistence model, application interfaces, workflow design and user interface of Medora HMS. It complements the completed Software Requirements Specification (D-1, version 1.2) [2]. It documents the implemented application at source baseline 5cef64b [3], rather than introducing new features. This is the D-2 design deliverable under the Software Project Development Training course [1].

Medora supports administrator, operational staff and doctor accounts. Patients are managed records, not users of a public patient portal. Staff manage operational records and billing; clinical access is limited to administrators and appropriately authorized doctors. The doctor-facing workspace is scoped to assigned or otherwise authorized care relationships. Payment recording is internal bookkeeping, not a payment gateway.

### 1.1 Design deliverables

| Course requirement | Location in D-2 |
| --- | --- |
| Three-tier architecture diagram | Section 2, Figure 1 |
| Entity–relationship diagram | Section 3, Figures 2–5 and complete physical FK map |
| API endpoint table: path, method, parameters, response | Section 4; 80 application operations |
| UI wireframes (minimum 5 screens) | Section 6; eight updated wireframes and nine authentic screenshots |

The four ER views divide the same physical schema into readable domains; the relationship register covers every declared foreign key across the domains. The eight schematic wireframes are paired with genuine local-system screenshots supplied on 23 December 2026; the ninth screenshot is supplemental. The test report and formal execution evidence belong to the subsequent testing deliverable.

## 2. System architecture and implementation structure

### 2.1 Three-tier architecture

The application follows a three-tier separation: a browser-based presentation layer, an Express application layer and relational persistence. The browser never connects directly to MySQL. The backend is the authority for authorization and business constraints; hiding a UI action is not a substitute for an API permission check.

![Figure 1. Three-tier Medora HMS architecture.](diagrams/d2-architecture.png)

*Figure 1. Three-tier Medora HMS architecture.*

### 2.2 Component responsibilities

| Component | Responsibility |
| --- | --- |
| Presentation tier | React 18 and TypeScript render the single-page application. Material UI provides forms, tables, dialogs, menus and responsive layouts. React Router controls navigation and role-specific screen access. Recharts visualizes operational analytics. |
| Client state and transport | AuthContext manages signed-in identity; TanStack Query handles server data and cache invalidation. React Hook Form and Zod support input validation. Axios sends requests to the API, including authorization and credentialed refresh requests. |
| Application tier | Node.js and Express expose REST routes. Middleware checks authentication, authorization and input; controllers translate HTTP requests; services implement business rules; repositories and database helpers perform parameterized SQL. |
| Data tier | MySQL 8/InnoDB stores relational records using primary keys, foreign keys, constraints and indexed lookups. Transactions protect cross-table updates. Migration scripts evolve the database without ordinary startup resetting data. |
| Media storage | The backend processes JPEG, PNG and WebP uploads, normalizes photos, and stores files on its configured filesystem. Database rows contain references, not uploaded binary blobs. Patient/user photos are served through authorized endpoints; doctor clinician photos use the configured doctor media route. |

### 2.3 Implementation organization

The repository separates frontend and backend packages. The API is mounted under /api and the frontend development server forwards API and upload traffic to the backend. Modules are organized by domain so UI, validators, controllers, services and repositories can evolve without mixing display and database concerns.

| Location | Purpose |
| --- | --- |
| frontend/src/pages, features, layouts | Page-level workspaces, feature modules and shared app shell. |
| frontend/src/components, hooks, contexts | Reusable forms, avatars, controls, navigation and authentication. |
| frontend/src/services, types, utils | HTTP contracts, client models and shared helpers. |
| backend/src/routes, controllers | HTTP routing, request/response adaptation and role guards. |
| backend/src/middleware, validators | Authentication, role checks, validation, upload limits and error handling. |
| backend/src/services, repositories | Domain workflows, privacy filtering, database queries and transaction handling. |
| backend/src/config, scripts; database | Runtime configuration, schema, seed, migrations and database initialization. |
| backend tests and frontend tests | Automated verification of workflows, authorization and application behavior; execution evidence recorded separately. |

### 2.4 Typical request lifecycle

1. A user acts on a screen. The client validates the form and sends a JSON or multipart request.
2. Express resolves the route and checks relevant authentication, current account status and role. Resource-level permission is checked on the server.
3. Zod validates query/body data. The service performs business rules, permissions and transactional checks where needed.
4. Repositories issue parameterized SQL and return records; the service constructs the role-appropriate response.
5. The controller returns the success or error envelope. TanStack Query refreshes affected cached data; the UI presents the resulting state and feedback.

## 3. Database design and entity relationships

### 3.1 Physical design

The release schema contains 17 application-domain tables. The following ER views show primary keys (PK), foreign keys (FK) and significant attributes, with one-to-many relationships unless constrained by uniqueness. Nullable foreign keys are optional; the complete key and deletion register in Section 3.4 is the authoritative cross-domain reference. Migration tracking is infrastructure metadata, not an application-domain entity.

The design uses separate master entities, transactional records and append-only clinical revisions. Financial records derive from invoice lines and payment records; snapshots such as unit rates and clinical before/after values intentionally preserve historical meaning. Related statuses and assignment snapshots are maintained by application rules rather than treated as independent sources of truth. The schema aims for normalized master and transactional data, with deliberate historical snapshots; no formal proof of strict third normal form is claimed.

<!-- pagebreak -->

### 3.2 Entity relationship views

#### 3.2.1 Care relationship view

![Figure 2. Care and scheduling: departments, clinicians, patients, appointments, cabins, admissions and operations.](diagrams/d2-er-care.png)

*Figure 2. Care and scheduling: departments, clinicians, patients, appointments, cabins, admissions and operations.*

See the complete foreign-key register for creator, approver and other cross-domain relationships omitted from this view for readability.

<!-- pagebreak -->

#### 3.2.2 Billing relationship view

![Figure 3. Billing: patients, admissions, invoices, itemized charges and payment records.](diagrams/d2-er-billing.png)

*Figure 3. Billing: patients, admissions, invoices, itemized charges and payment records.*

See the complete foreign-key register for creator, approver and other cross-domain relationships omitted from this view for readability.

<!-- pagebreak -->

#### 3.2.3 Clinical relationship view

![Figure 4. Clinical records: authorized patient care, consultations, revisions and history.](diagrams/d2-er-clinical.png)

*Figure 4. Clinical records: authorized patient care, consultations, revisions and history.*

See the complete foreign-key register for creator, approver and other cross-domain relationships omitted from this view for readability.

<!-- pagebreak -->

#### 3.2.4 Identity relationship view

![Figure 5. Identity and governance: users, linked doctors, notifications, revoked tokens and audit logs.](diagrams/d2-er-identity.png)

*Figure 5. Identity and governance: users, linked doctors, notifications, revoked tokens and audit logs.*

See the complete foreign-key register for creator, approver and other cross-domain relationships omitted from this view for readability.

<!-- pagebreak -->

### 3.3 Entity dictionary

| Entity | Primary / unique keys | Other stored fields (excluding common timestamps) |
| --- | --- | --- |
| users | PK: id; unique: email, doctor_id | full_name, email, password_hash, role, status, photo_path, doctor_id, token_version, approved_by, approved_at, last_login_at |
| departments | PK: id; unique: name, code | name, code, description, location, phone |
| doctors | PK: id; unique: doctor_code, license_number | doctor_code, full_name, license_number, department_id, specialization, qualifications, photo_path, email, phone, availability_status, joined_date, is_archived, archived_at |
| patients | PK: id; unique: patient_code | patient_code, full_name, date_of_birth, gender, phone, email, address, blood_group, emergency_contact_name, emergency_contact_phone, photo_path, allergies, existing_conditions, medical_history, clinical_version, status, archived_at, created_by |
| cabins | PK: id; unique: cabin_number | cabin_number, floor, cabin_type, daily_rate, status, notes |
| appointments | PK: id; unique: appointment_code | appointment_code, patient_id, doctor_id, department_id, appointment_date, start_time, end_time, status, reason, notes, created_by |
| admissions | PK: id; unique: admission_code | admission_code, patient_id, cabin_id, doctor_id, admitted_at, expected_discharge_date, discharged_at, status, admission_reason, notes, discharge_notes, created_by |
| operations | PK: id; unique: operation_code | operation_code, patient_id, doctor_id, operation_name, operation_date, start_time, end_time, cost, status, notes, created_by |
| invoices | PK: id; unique: invoice_number, admission_id | invoice_number, patient_id, admission_id, status, issued_date, due_date, paid_at, notes, created_by |
| invoice_items | PK: id; unique composite: (invoice_id, category, source_type, source_id) | invoice_id, category, description, quantity, unit_price, source_type, source_id |
| invoice_payments | PK: id; unique: invoice_id | invoice_id, amount, payment_method, reference, received_by, paid_at |
| activity_logs | PK: id; unique: — | user_id, action, resource_type, resource_id, description, ip_address |
| revoked_tokens | PK: jti; unique: — | user_id, token_type, expires_at, revoked_at |
| notifications | PK: id; unique: — | user_id, type, title, message, link, resource_type, resource_id, patient_id, is_read |
| consultations | PK: id; unique: — | patient_id, doctor_id, appointment_id, admission_id, consultation_at, chief_complaint, clinical_observations, diagnosis, treatment_plan, follow_up_date, additional_notes, status, finalized_at, created_by |
| consultation_revisions | PK: id; unique composite: (consultation_id, version) | consultation_id, version, snapshot, reason, changed_by, changed_at |
| patient_clinical_history | PK: id; unique composite: (patient_id, version) | patient_id, version, previous_allergies, previous_existing_conditions, previous_medical_history, new_allergies, new_existing_conditions, new_medical_history, changed_fields, changed_by_user_id, changed_by_role, doctor_id, change_source, changed_at |

PK values are unsigned numeric identities except revoked_tokens.jti, which is a token identifier. The full column types, nullability, defaults, indexes and CHECK constraints are defined by the release SQL schema and migrations [3]. Tables whose rows do not have common created_at/updated_at fields retain only their actual time attributes.

### 3.4 Complete physical foreign-key register

Each row represents a child-to-parent reference. Required or optional ownership is based on the child column nullability. A unique foreign key limits the parent to at most one child for that relation. Child columns generally permit many children per parent otherwise. All declared relationships use ON UPDATE CASCADE; the action below is ON DELETE.

| Child column | Parent key | Cardinality | On delete |
| --- | --- | --- | --- |
| users.approved_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| doctors.department_id | departments.id | 1 parent per child; 0..* child per parent | RESTRICT |
| patients.created_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| appointments.patient_id | patients.id | 1 parent per child; 0..* child per parent | RESTRICT |
| appointments.doctor_id | doctors.id | 1 parent per child; 0..* child per parent | RESTRICT |
| appointments.department_id | departments.id | 1 parent per child; 0..* child per parent | RESTRICT |
| appointments.created_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| admissions.patient_id | patients.id | 1 parent per child; 0..* child per parent | RESTRICT |
| admissions.cabin_id | cabins.id | 1 parent per child; 0..* child per parent | RESTRICT |
| admissions.doctor_id | doctors.id | 1 parent per child; 0..* child per parent | RESTRICT |
| admissions.created_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| operations.patient_id | patients.id | 1 parent per child; 0..* child per parent | RESTRICT |
| operations.doctor_id | doctors.id | 1 parent per child; 0..* child per parent | RESTRICT |
| operations.created_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| invoices.patient_id | patients.id | 1 parent per child; 0..* child per parent | RESTRICT |
| invoices.admission_id | admissions.id | 0..1 parent per child; 0..1 child per parent | RESTRICT |
| invoices.created_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| invoice_items.invoice_id | invoices.id | 1 parent per child; 0..* child per parent | CASCADE |
| invoice_payments.invoice_id | invoices.id | 1 parent per child; 0..1 child per parent | RESTRICT |
| invoice_payments.received_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| activity_logs.user_id | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| revoked_tokens.user_id | users.id | 1 parent per child; 0..* child per parent | CASCADE |
| notifications.user_id | users.id | 1 parent per child; 0..* child per parent | CASCADE |
| notifications.patient_id | patients.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| consultations.patient_id | patients.id | 1 parent per child; 0..* child per parent | RESTRICT |
| consultations.doctor_id | doctors.id | 1 parent per child; 0..* child per parent | RESTRICT |
| consultations.appointment_id | appointments.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| consultations.admission_id | admissions.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| consultations.created_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| consultation_revisions.consultation_id | consultations.id | 1 parent per child; 0..* child per parent | CASCADE |
| consultation_revisions.changed_by | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| patient_clinical_history.patient_id | patients.id | 1 parent per child; 0..* child per parent | CASCADE |
| patient_clinical_history.changed_by_user_id | users.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| patient_clinical_history.doctor_id | doctors.id | 0..1 parent per child; 0..* child per parent | SET NULL |
| users.doctor_id | doctors.id | 0..1 parent per child; 0..1 child per parent | SET NULL |

Invoice item source_type and source_id describe optional derived cabin or operation charges. They are polymorphic application references, not declared foreign keys; application rules prevent duplicate eligible-source billing. Notification and audit resource identifiers likewise do not imply a foreign key to every possible resource table.

### 3.5 Database integrity and lifecycle

- Unique identity codes and required foreign keys prevent ambiguous references and orphaned core records.
- Department and doctor eligibility, patient archive rules, appointment and surgery windows, admission occupancy and invoice transitions are validated by services. The database supplies relational and value constraints as a second layer.
- Appointments and procedures keep their scheduled/terminal statuses; clinicians and patients may be archived rather than deleting historical relationships.
- Admission creation and discharge update related admission, patient and cabin state together. Invoices and invoice payments preserve recorded history. Finalized consultations use revisions for amendments rather than overwriting history without attribution.
- Data initialization uses schema, seed and ordered migrations. The separate test database is for automated tests; it must not be substituted for the main application database or used to reset it.

## 4. REST API design and endpoint specification

### 4.1 API conventions

The base path is /api. Paths in the following tables are relative to it. Every row describes one implemented HTTP method/path combination from backend/src/app.ts and the mounted route modules, with parameters checked against the validators [3]. The application inventory comprises 80 operations including health; the Swagger UI and raw documentation endpoints are infrastructure and not counted. The bundled OpenAPI snapshot does not describe every newer route, so the implemented route and validator source is authoritative for this document.

A = administrator; S = staff; D = doctor; All = A/S/D. D* indicates resource-level authorization and response redaction as applicable. Public routes do not require a bearer access token. Cookie routes use the refresh cookie and trusted-client request checks. All protected routes require an active authorized account. IDs are positive record identifiers. Unless marked optional, listed body fields are required; list filters are optional unless stated. P = pagination (page, limit) and supported sorting (sortBy, sortOrder: asc/desc); default page 1, limit 10, maximum 100 except appointments (maximum 200) and cabins (default 100, maximum 500). Dates use YYYY-MM-DD and clock time fields use the supported local time format; consultationAt is a date-time. Multipart fields use form values parsed by the backend. The optional photo field is uploaded as multipart/form-data.

Successful JSON responses follow the application envelope: {"success":true,"data":...} with optional meta for pagination, summaries or other metadata. Paginated meta includes page, limit, total and totalPages. Errors use {"success":false,"error":{"code":"...","message":"...","details":...}} (details only when supplied). Media endpoints return bytes with a content type; 204 responses have no body. Status 201 denotes creation, 200 successful retrieval/change and 204 successful no-content action; common errors include 400 bad request, 422 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 429 rate limit and 500 unexpected failure. Access to a particular record can be narrower than the route's role guard.

### 4.2 Endpoint tables

Each table includes the allowed method and path, authorized roles, query/path/body parameters and successful response payload. The body descriptions intentionally omit the generic success wrapper for compactness.

### 4.2.1 Health, authentication and own profile

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /health | Public | None | 200 status, service, timestamp |
| POST /auth/register | Public | fullName, email, password, confirmPassword | 201 pending user summary |
| POST /auth/login | Public | email, password | 200 user, accessToken; refresh cookie |
| POST /auth/refresh | Cookie | Refresh cookie; trusted client headers | 200 user, accessToken; rotated cookie |
| POST /auth/logout | Cookie | Refresh cookie and/or access token; trusted client headers | 204; clear cookie |
| GET /auth/me | All | Bearer token | 200 public user |
| GET /profile | All | None | 200 own public user |
| PUT /profile | All | fullName, email | 200 updated user |
| PATCH /profile/password | All | currentPassword, newPassword, confirmPassword | 200 message; sessions invalidated |
| PUT /profile/photo | All | photo (multipart, required) | 200 updated user |
| DELETE /profile/photo | All | None | 200 updated user |

### 4.2.2 Dashboards, notifications and global search

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /dashboard | A/S | range (7d/30d/90d) or from, to; optional, custom ≤366 days | 200 range, metrics, chart series and operational data |
| GET /dashboard/doctor | D | None | 200 doctor, metrics, appointments, inpatients, procedures, drafts and recent patients |
| GET /notifications | All | limit (1–50, default 15) | 200 notifications; unreadCount meta |
| POST /notifications/read-all | All | None | 200 updated count |
| PATCH /notifications/:id/read | All | id; own notification | 200 updated notification |
| GET /search | All; D* | q (required, 1–80 chars) | 200 patients, doctors, invoices, cabins; query/total meta |

### 4.2.3 Staff and access control

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /users | A | P; search, status, role | 200 public users and meta/counts |
| POST /users | A | fullName, email, role (default staff), doctorId (required for doctor role), password?, photo? | 201 user; temporaryPassword if generated |
| GET /users/:id | A | id | 200 public user |
| PUT /users/:id | A | id; fullName, email, role (doctor linkage/role locked); removePhoto?, photo? | 200 updated user |
| POST /users/:id/approve | A | id | 200 active user |
| POST /users/:id/reject | A | id | 200 rejected user |
| POST /users/:id/block | A | id | 200 blocked user |
| POST /users/:id/unblock | A | id | 200 active user |
| GET /users/:id/photo | A / self | id | 200 photo bytes |

### 4.2.4 Departments and clinician records

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /departments | All | search? | 200 department array |
| GET /departments/:id | All | id | 200 department |
| POST /departments | A/S | name, code; description?, location?, phone? | 201 department |
| PUT /departments/:id | A/S | id; name, code; description?, location?, phone? | 200 updated department |
| DELETE /departments/:id | A/S | id | 204 |
| GET /doctors | All; D* | P; search, departmentId, availability, includeArchived | 200 doctor list; summary/meta |
| POST /doctors | A/S | fullName, licenseNumber, departmentId, specialization, qualifications, phone, joinedDate; email?, availabilityStatus?, photo? | 201 doctor |
| GET /doctors/:id | All; D* | id | 200 doctor detail and related schedule/stats |
| PUT /doctors/:id | A/S | id; fullName, licenseNumber, departmentId, specialization, qualifications, phone, joinedDate; email?, removePhoto?, photo? | 200 updated doctor |
| PATCH /doctors/:id/availability | All; D* | id; availabilityStatus (available, on_leave, unavailable) | 200 updated doctor |
| DELETE /doctors/:id | A/S | id | 204 archived |
| PATCH /doctors/:id/restore | A/S | id | 200 restored doctor |

### 4.2.5 Patient records and clinical summary

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /patients | All; D* | P; search, status, gender | 200 patient list; summary/meta |
| POST /patients | A/S | fullName, dateOfBirth, gender, phone, address; email?, bloodGroup?, emergencyContactName?, emergencyContactPhone?, photo?; allergies?, existingConditions?, medicalHistory? only by A | 201 patient detail |
| GET /patients/:id | All; D* | id | 200 scoped patient detail and history |
| GET /patients/:id/photo | All; D* | id | 200 photo bytes |
| PUT /patients/:id | A/S | id; registration fields; removePhoto?, photo?; A-only clinical fields and expectedClinicalVersion when applicable | 200 patient detail |
| PATCH /patients/:id/clinical-summary | A/D* | id; version; at least one of allergies, existingConditions, medicalHistory | 200 updated patient detail |
| DELETE /patients/:id | A/S | id | 204 archived |
| PATCH /patients/:id/restore | A/S | id | 200 restored patient |

### 4.2.6 Appointments and cabins

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /appointments | All; D* | P; search, status, doctorId, patientId, departmentId, from, to | 200 appointments; summary/meta |
| POST /appointments | A/S | patientId, doctorId, appointmentDate, startTime, reason; durationMinutes? (default 30), notes? | 201 appointment |
| GET /appointments/:id | All; D* | id | 200 appointment detail |
| PUT /appointments/:id | A/S | id; patientId, doctorId, appointmentDate, startTime, durationMinutes, reason; notes? | 200 appointment |
| PATCH /appointments/:id/status | All; D* | id; status completed/cancelled/no_show | 200 appointment |
| GET /cabins | All; D* | P; search, status, cabinType, floor | 200 cabin list; summary/meta; no rates for D |
| POST /cabins | A/S | cabinNumber, floor, cabinType, dailyRate; notes?, status? (available/maintenance) | 201 cabin |
| GET /cabins/:id | All; D* | id | 200 cabin detail |
| PUT /cabins/:id | A/S | id; cabinNumber, floor, cabinType, dailyRate; notes?, status? | 200 updated cabin |
| PATCH /cabins/:id/status | A/S | id; status available/maintenance | 200 updated cabin |
| DELETE /cabins/:id | A/S | id | 204 |

### 4.2.7 Admissions and surgical operations

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /admissions | All; D* | P; search, status, patientId, doctorId, cabinId, from, to | 200 admission list; summary/meta |
| POST /admissions | A/S | patientId, cabinId, doctorId, admissionReason; expectedDischargeDate?, notes? | 201 admission |
| GET /admissions/:id | All; D* | id | 200 admission detail |
| POST /admissions/:id/discharge | A/S | id; dischargeNotes? | 200 discharged admission |
| GET /operations | All; D* | P; search, status, doctorId, patientId, from, to | 200 procedures; summary/meta |
| POST /operations | A/S | patientId, doctorId, operationName, operationDate, startTime, cost; durationMinutes? (default 60), notes? | 201 operation |
| GET /operations/:id | All; D* | id | 200 operation detail; no cost for D |
| PUT /operations/:id | A/S | id; patientId, doctorId, operationName, operationDate, startTime, durationMinutes, cost; notes? | 200 operation |
| PATCH /operations/:id/status | A/S | id; status completed/cancelled | 200 operation |

### 4.2.8 Invoices and payments

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /invoices | A/S | P; search, status (unpaid/paid/overdue), patientId, from, to | 200 invoice list; summary/meta |
| POST /invoices | A/S | patientId, dueDate; admissionId?, notes?, includeCabinCharge? (true), includeOperationCharges? (false), items? | 201 invoice detail |
| GET /invoices/payments | A/S | P; search, method | 200 payment list; totalCollected meta |
| GET /invoices/:id | A/S | id | 200 invoice detail, items, payments |
| PUT /invoices/:id | A/S | id; dueDate, items (1–50); notes? | 200 updated invoice |
| POST /invoices/:id/pay | A/S | id; paymentMethod, reference? | 200 paid invoice detail |
| DELETE /invoices/:id | A/S | id; eligible unpaid invoice | 204 |

Invoice item fields: category (cabin, operation, additional_service), description, quantity (1–9999) and unitPrice. Creation accepts up to 50 manual items. Payment methods are cash, card, bank_transfer and insurance; these describe recorded payment, not a financial integration.

### 4.2.9 Clinical consultations and audit logs

| Method and path | Access | Parameters (path, query or body) | Success response |
| --- | --- | --- | --- |
| GET /consultations | A/D* | P; patientId, doctorId, search, status (draft/finalized), from, to | 200 consultations; paginated meta |
| GET /consultations/:id | A/D* | id | 200 consultation and relevant revisions |
| POST /consultations | D* | patientId, consultationAt, chiefComplaint; appointmentId?, admissionId?, clinicalObservations?, diagnosis?, treatmentPlan?, followUpDate?, additionalNotes?, status? (draft default/finalized) | 201 consultation |
| PUT /consultations/:id | D* | id; consultationAt, chiefComplaint; appointmentId?, admissionId?, clinicalObservations?, diagnosis?, treatmentPlan?, followUpDate?, additionalNotes? | 200 updated own draft |
| POST /consultations/:id/finalize | D* | id; own draft | 200 finalized consultation |
| POST /consultations/:id/amend | D* | id; consultation update fields, amendmentReason | 200 amended consultation with revision |
| GET /activity-logs | A | P; search, action, resourceType, userId, from, to | 200 audit log list; facets/meta |

### 4.3 Administrative interface and media notes

GET /api/docs serves the Swagger UI, and GET /api/docs.json exposes the bundled OpenAPI description. They are documentation surfaces, not clinical business operations. Doctor images are served via the configured /uploads/doctors/ path; patient and user images must use their authenticated API media paths.

Example: a caller retrieves GET /api/patients/18 with a valid bearer token. A successful response contains a role-appropriate patient object; an unauthorized doctor cannot receive this patient's record or photo. For a scheduling conflict, the application returns a structured conflict error rather than silently accepting a double booking. Exact returned fields vary by role and operation.

### 4.4 Response object field reference

Representative data fields below use the actual API camelCase names from the frontend's typed contract [3]. Additional joined display values and timestamps may be present; role-scoped DTOs omit unauthorized fields or mask them (for example, staff clinical summary values are null and doctor invoice histories are empty). Collection endpoints return arrays of these objects with metadata; detail endpoints may add related objects.

| Response object | Principal returned fields |
| --- | --- |
| UserPublic | id, fullName, email, role, status, photoPath, doctorId, doctorName, doctorCode, approvedAt, lastLoginAt, createdAt |
| Department | id, name, code, description, location, phone, doctorCount |
| Doctor | id, doctorCode, fullName, licenseNumber, departmentId, specialization, qualifications, availabilityStatus, photoPath, isArchived |
| Patient / detail | id, patientCode, fullName, dateOfBirth, gender, phone, bloodGroup, status, photoPath; eligible clinical fields and histories |
| Appointment | id, appointmentCode, patientId, doctorId, departmentId, appointmentDate, startTime, endTime, status, reason, notes (when authorized) |
| Cabin | id, cabinNumber, floor, cabinType, dailyRate (A/S only), status, activeAdmissionCode, occupantName |
| Admission | id, admissionCode, patientId, doctorId, cabinId, admittedAt, dischargedAt, status, admissionReason, permitted notes and financial references |
| Operation | id, operationCode, patientId, doctorId, operationName, operationDate, startTime, endTime, status, permitted cost/notes |
| Invoice / detail | id, invoiceNumber, patientId, admissionId, status, issuedDate, dueDate, totalAmount, amountPaid, balanceDue; items[], payments[] |
| Consultation | id, patientId, doctorId, appointmentId, admissionId, consultationAt, chiefComplaint, diagnosis, treatmentPlan, status, finalizedAt, revisions (detail) |
| Notification | id, type, title, message, link, isRead, createdAt |
| ActivityLog | id, userId, action, resourceType, resourceId, description, ipAddress, createdAt |
| Global search | patients[], doctors[], invoices[], cabins[]; each result has id, title, subtitle, link and optional photo fields |

Money values in response objects are serialized as decimal strings. The UI computes overdue display from unpaid state and due date. A client must not assume that every role receives every field in the shared type definition.

## 5. Core workflows and integrity controls

### 5.1 Identity and clinician linkage

Registration creates a pending staff account; it does not allow a public caller to choose privileged roles or to sign in before approval. An administrator reviews pending accounts, approves or rejects them, and can block/unblock eligible accounts. Doctor access is created by an administrator and linked to a unique eligible doctor record. Guards prevent invalid transitions or removing the last active administrator. Login checks account status and password hash, issues an access token and refresh cookie, and the client routes to the appropriate workspace. Logout, password changes and administrative account changes invalidate sessions according to the implemented token rules.

### 5.2 Scheduling: appointment or operation

1. Staff selects a patient and clinician, date, start time and duration; appointment uses clinic hours 08:00–20:00 and operation uses theatre hours 07:00–22:00.
2. The backend validates eligible patient/doctor, date, availability, duration, supported status and permitted role. Appointment durations are 15, 30, 45, 60, 90 or 120 minutes; operations accept 30–480 minutes in 15-minute steps.
3. Within controlled database operations, the scheduler checks overlapping clinician and patient intervals in both appointment and operation records. If there is a conflict, the request is rejected. The service uses locking/transactions to prevent race conditions.
4. Successful booking or rescheduling persists the record and generates applicable notifications/audit activity. Terminal status updates are constrained; doctor appointment status actions are limited to assigned appointments, while surgeries are read-only for doctors.

### 5.3 Admission and discharge

Staff chooses an eligible, nonarchived patient, an available cabin and an assigned doctor. The service locks and checks relevant rows and rejects duplicate active stays or occupied/maintenance cabins. Upon success the admission is recorded and related patient and cabin states updated in one transaction. Discharge records the end of the stay, updates availability and patient state, and permits the eligible unbilled stay to feed billing. A repeat discharge or invalid occupancy transition is rejected.

### 5.4 Invoice generation and payment

The authorized operator selects a patient and optional discharged admission, requests eligible cabin and/or operation charges, and adds validated manual items. The service verifies ownership, eligibility and previous billing, derives source charges and calculates itemized totals using fixed-precision CNY values. Cabin charges use started calendar days, inclusive of admission and discharge, with a minimum of one day. Invoice changes are limited by status; an eligible unpaid invoice may be edited or deleted. Recording a payment uses the invoice's outstanding payable amount and a supported method, with a unique payment per invoice. The invoice and payment changes are transactional, preventing duplicate payment. Receipts and invoice printing are client-side outputs from the stored records. No external payment transfer is initiated.

### 5.5 Patient history and consultations

Doctors do not gain unrestricted patient access from their role alone. A qualifying noncancelled appointment or operation, admission (including discharge), or authored consultation establishes the relevant care relationship. Patient record, photo, search, notification and nested history queries enforce the applicable relationship; operational staff receive nonclinical views and doctors receive nonfinancial views.

An eligible doctor or administrator updates clinical summary fields with the expected record version. The service rejects stale versions and records previous/current values and the actor in patient_clinical_history. Doctors create draft or directly finalized consultations for an authorized patient, optionally linked to a valid appointment/admission. Authors can change their own drafts, finalize them and amend finalized notes with a reason and recorded revision. Administrators may read consultations but not author them. Staff cannot provide or overwrite clinical summaries or view protected notes. Operational create/update endpoints allow only administrators to introduce or change protected clinical note fields; staff must omit or preserve them.

### 5.6 Role-to-module design

| Module / capability | Administrator | Staff | Doctor |
| --- | --- | --- | --- |
| Own profile and authorized search | Yes | Yes | Scoped |
| Hospital dashboard / analytics | Yes | Yes | Own dashboard only |
| Staff account and audit management | Manage | No | No |
| Department and doctor master data | Manage | Manage | Read departments/API; own doctor profile and availability |
| Patient administrative records | Manage | Manage without clinical fields | Care-scoped read |
| Clinical summary | Read/update | No | Care-scoped read/update |
| Consultations | Read | No | Care-scoped read; own author actions |
| Appointments | Manage | Manage | Assigned read/status |
| Cabins and admissions | Manage | Manage | Assigned read-only, limited API cabin information |
| Operations | Manage | Manage | Assigned read-only, no financial details |
| Invoices/payment | Manage | Manage | No |

The doctor navigation omits staff/access, audit, analytics, billing and cabin management. API checks also apply when a user bypasses UI navigation.

## 6. User interface design and implementation evidence

Eight low-fidelity wireframes document the layout and major actions alongside actual local-system captures supplied on 23 December 2026. Screens use role-aware navigation, focused workflows and consistent status indicators. Wireframe values are illustrative; screenshots show demonstration records and may reflect different signed-in accounts or capture states.

<!-- pagebreak -->

### 6.1 Sign-in and access request

![Figure 6. Sign-in and access request — schematic wireframe.](diagrams/wireframes/d2-wireframe-01-login.png)

*Figure 6. Sign-in and access request — schematic wireframe.*

![Figure 7. Sign-in and access request — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-01-login.png)

*Figure 7. Sign-in and access request — actual local-system screenshot (23 December 2026).*

**Interaction design:** Work email/password entry, visibility toggle and access-request link. The actual capture shows required-field validation after an incomplete sign-in; it does not imply authentication succeeded. Requests create a pending staff account, not patient or visitor access.

**Related API:** POST /auth/login; POST /auth/register.

<!-- pagebreak -->

### 6.2 Hospital dashboard

![Figure 8. Hospital dashboard — schematic wireframe.](diagrams/wireframes/d2-wireframe-02-dashboard.png)

*Figure 8. Hospital dashboard — schematic wireframe.*

![Figure 9. Hospital dashboard — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-02-dashboard.png)

*Figure 9. Hospital dashboard — actual local-system screenshot (23 December 2026).*

**Interaction design:** Administrator/staff operations overview: four KPIs (total patients, today’s appointments, admitted patients and available cabins), a four-row schedule preview, cabin occupancy donut and upcoming operations. Full schedules and financial metrics are separate screens.

**Related API:** GET /dashboard.

<!-- pagebreak -->

### 6.3 Appointment scheduling

![Figure 10. Appointment scheduling — schematic wireframe.](diagrams/wireframes/d2-wireframe-03-appointments.png)

*Figure 10. Appointment scheduling — schematic wireframe.*

![Figure 11. Appointment scheduling — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-03-appointments.png)

*Figure 11. Appointment scheduling — actual local-system screenshot (23 December 2026).*

**Interaction design:** Month calendar or list, patient/doctor search, department/doctor/status filters, selected-day schedule and book appointment. Status colors distinguish scheduled, completed, cancelled and no-show; backend checks overlapping appointment/operation slots.

**Related API:** GET/POST /appointments; PUT /appointments/:id; GET /doctors.

<!-- pagebreak -->

### 6.4 Doctor-scoped patient profile

![Figure 12. Doctor-scoped patient profile — schematic wireframe.](diagrams/wireframes/d2-wireframe-04-patient-profile.png)

*Figure 12. Doctor-scoped patient profile — schematic wireframe.*

![Figure 13. Doctor-scoped patient profile — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-04-patient-profile.png)

*Figure 13. Doctor-scoped patient profile — actual local-system screenshot (23 December 2026).*

**Interaction design:** Doctor’s authorized patient view: identity/avatar, demographics, overview, medical history, consultation notes, appointments, admissions and surgical history. New consultation is available to eligible doctors; financial records are not displayed.

**Related API:** GET /patients/:id; GET /consultations; POST /consultations.

<!-- pagebreak -->

### 6.5 Cabins and beds

![Figure 14. Cabins and beds — schematic wireframe.](diagrams/wireframes/d2-wireframe-05-cabins.png)

*Figure 14. Cabins and beds — schematic wireframe.*

![Figure 15. Cabins and beds — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-05-cabins.png)

*Figure 15. Cabins and beds — actual local-system screenshot (23 December 2026).*

**Interaction design:** Four capacity metrics and floor-by-floor cabin board with search/type/status filters. Available cabins offer admission, occupied cabins offer View stay, and maintenance cabins can be marked available by an authorized operator.

**Related API:** GET/POST /cabins; PUT /cabins/:id; POST /admissions.

<!-- pagebreak -->

### 6.6 Billing and invoices

![Figure 16. Billing and invoices — schematic wireframe.](diagrams/wireframes/d2-wireframe-06-billing.png)

*Figure 16. Billing and invoices — schematic wireframe.*

![Figure 17. Billing and invoices — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-06-billing.png)

*Figure 17. Billing and invoices — actual local-system screenshot (23 December 2026).*

**Interaction design:** Total billed, collected revenue, outstanding due and invoice count. Tabs and search/date/status/payment-method filters organize records. Unpaid rows offer Record payment; paid rows offer Print receipt. More actions sit in a consistent overflow menu.

**Related API:** GET/POST /invoices; POST /invoices/:id/pay; GET /invoices/payments.

<!-- pagebreak -->

### 6.7 Doctor workspace dashboard

![Figure 18. Doctor workspace dashboard — schematic wireframe.](diagrams/wireframes/d2-wireframe-07-doctor-dashboard.png)

*Figure 18. Doctor workspace dashboard — schematic wireframe.*

![Figure 19. Doctor workspace dashboard — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-07-doctor-dashboard.png)

*Figure 19. Doctor workspace dashboard — actual local-system screenshot (23 December 2026).*

**Interaction design:** Own availability/profile, four care-scoped KPIs, today’s assigned schedule, current inpatients, upcoming operations and recent patients. Draft consultations can appear when present. Hospital-wide finances/admin modules are not in doctor navigation.

**Related API:** GET /dashboard/doctor; GET /consultations; GET /patients.

<!-- pagebreak -->

### 6.8 Staff and access

![Figure 20. Staff and access — schematic wireframe.](diagrams/wireframes/d2-wireframe-08-staff-access.png)

*Figure 20. Staff and access — schematic wireframe.*

![Figure 21. Staff and access — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-08-staff-access.png)

*Figure 21. Staff and access — actual local-system screenshot (23 December 2026).*

**Interaction design:** Administrator-only directory: total, active and pending account counts; Staff accounts and Roles & permissions tabs; name/email, role and status filtering; view and overflow actions. Doctor accounts require linked eligible clinician records.

**Related API:** GET/POST /users; PUT /users/:id; POST /users/:id/approve, reject, block, unblock.

<!-- pagebreak -->

### 6.9 Supplemental administrator dashboard capture

![Figure 22. Alternate administrator dashboard — actual local-system screenshot.](diagrams/screenshots/d2-screenshot-09-dashboard-alternate.png)

*Figure 22. Alternate administrator dashboard — actual local-system screenshot (23 December 2026).*

The alternate administrator account shows the same operational dashboard and navigation. It is included as supplemental screenshot evidence, not a ninth distinct screen or an additional wireframe.

## 7. Security, quality and deployment design

### 7.1 Authentication and privacy controls

Passwords are hashed using bcrypt; validation enforces the implemented password policy. Access JWTs (15-minute default) and refresh tokens (7-day default) support session continuity; refresh is rotated and prior token IDs can be revoked. Account state and token version are validated server-side; the refresh cookie is HttpOnly with SameSite protection and Secure in production configuration. Cookie-authenticated refresh/logout are guarded by trusted-client headers/origin checks. The backend applies request limits, configured CORS, central error handling and role/access checks. Sensitive credentials and JWT secrets are provided through environment configuration, not embedded into this report.

Uploads accept supported image types and constrain size to 5 MB, decoded dimensions up to 8192 per side and 40 million pixels. Sharp decodes and normalizes to a 512 × 512 JPEG without embedded metadata. Database updates and file cleanup are coordinated to avoid broken references. The linked clinician and doctor-account photos remain consistent. Protected patient/user images are retrieved only through authorized APIs, and initials provide a fallback. Audit records retain administrative and clinical events with actor and resource context; confidential data is not intentionally included in client errors.

### 7.2 Design for quality and operations

- Consistency: use role-specific navigation, meaningful empty/loading/error states, reusable controls and feedback on mutations.
- Integrity: parameterized SQL, constraints, atomic business updates, conflict checks and clinical version/revision history.
- Performance: indexed lookups, paginated lists, data caching, bounded requests and image normalization. No unsupported measured latency claim is made.
- Maintainability: typed client/server models, domain separation, migrations, dependency lockfiles and tests.
- Portability: use the project's environment examples, supported Node.js runtime and MySQL, documented initialization and scripts. Use the isolated test database for automated verification.

Known scale limitation: the billing payment-method filter combines up to 100 invoices and up to 100 payment entries in the frontend. Larger datasets may produce incomplete filtered results; the supplied 14-invoice demonstration is below that bound. The bundled OpenAPI snapshot also omits newer endpoints; the source-based inventory in Section 4 is authoritative.

### 7.3 Local deployment view

Local development uses Vite (5173), Express (default 4000) and MySQL (3306); Vite proxies API and upload requests. Run npm run install:all, configure database/JWT environment values, and follow README initialization or npm run db:migrate for an existing database. Run the documented development, build and test scripts. Exclude local environment files, database contents, runtime uploads and node_modules from Git; bundled demo portraits remain tracked. Use only demonstration data.

## 8. Requirements traceability and deliverable verification

The following links the accepted D-1 requirement groups to design sections and principal application modules. This is design coverage, not a substitute for D-3 test-case evidence.

| D-1 requirement(s) | D-2 design coverage | Main implementation domain |
| --- | --- | --- |
| FR-01–06 | 2.1–2.4; 4.2.1, 4.2.3; 5.1; 6.1, 6.8; 7.1 | Auth, profile, users |
| FR-07–09 | 4.2.2; 6.2, 6.7 | Dashboard, analytics, search |
| FR-10–12 | 3.2; 4.2.4–5; 6.4; 7.1 | Departments, clinicians, patients, photos |
| FR-13–15 | 3.2; 4.2.6; 5.2; 6.3 | Appointments, conflict checking |
| FR-16–19 | 3.2; 4.2.6–7; 5.3; 6.5 | Cabins, admissions, discharge |
| FR-20–22 | 3.2; 4.2.7; 5.2; 6.7 | Operations |
| FR-23–24 | 3.2–3.4; 4.2.5, 4.2.9; 5.5; 6.4; 7.1 | Patient access, clinical history |
| FR-25–29 | 3.2–3.4; 4.2.8; 5.4, 5.6; 6.6 | Invoices and payment |
| FR-30–32 | 3.2–3.4; 4.2.9; 5.5; 6.4, 6.7 | Consultations and revisions |
| FR-33–35 | 4.2.2, 4.2.9; 5.6; 6; 7.1 | Notifications, audit, role-aware UI |
| NFR-01–07, 10 | 2, 3, 4, 5, 7.1 | Authentication, privacy, integrity, errors |
| NFR-08–09, 11–16 | 2, 6, 7.2–7.3 | Usability, performance, maintainability, reproducibility, tests and Git |

### 8.1 D-2 completeness checklist

- Three-tier architecture diagram with presentation, application and database boundaries.
- Four connected domain ER views, 17 entity definitions and complete physical foreign-key register.
- API table includes all 80 implemented REST method/path operations with role, input and response information.
- Eight distinct updated UI wireframes, exceeding the five-screen minimum, and nine supplied live-system screenshots (eight distinct screens plus one alternate account view).
- Security, workflow, implementation structure, deployment design and traceability consistent with D-1.
- Review against supplied application archive baseline 5cef64b and live UI captures (23 Dec 2026): 80 REST method/path combinations, 17 application-domain entities and 35 declared foreign keys. No new runtime test execution or production certification is claimed.

## 9. References

[1] Software Project Development Training course overview, Nanjing University of Information Science & Technology. Course-provided brief: D-1 to D-4 deliverables and assessment criteria.

[2] Medora HMS Project Team. Software Requirements Specification, D-1 version 1.2, 23 December 2026. Repository: docs/SRS.md and docs/SRS.docx.

[3] Medora HMS Project Team. Medora-HMS application source, baseline commit 5cef64b. Repository: https://github.com/akmjayedcodexa/Medora-HMS. Consulted source includes backend/src/app.ts, routes, validators, services, repositories, middleware, SQL schema and migrations, frontend/src, package manifests, README and existing design resources.

[4] Medora HMS Project Team. Database schema and ordered migration scripts in the application repository. Physical ER and relational integrity references are derived from the DDL at the application baseline.

[5] Medora HMS Project Team. Nine actual screenshots from the locally running system, supplied 23 December 2026. Included in docs/diagrams/screenshots; eight distinct screens and one supplemental dashboard capture.
