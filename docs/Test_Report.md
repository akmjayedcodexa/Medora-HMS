# Medora HMS — Software Test Report (D-3)

**Nanjing University of Information Science & Technology (NUIST)**

**Software Project Development Training | Deliverable D-3**

**Version:** 2.1 (Reviewed release) | **Application source baseline:** `5cef64b` | **Report date:** 23 December 2026

| Team member | Student ID | Role |
| --- | --- | --- |
| JAYED A K M | 202353080098 | Team leader |
| HOSSAIN MD ZUBAIR | 202353080110 | Team member |
| INSAN ALI | 202353080096 | Team member |
| AKTER NAHIDA | 202353080027 | Team member |

## Contents

1. Test plan and execution environment

2. Execution results and unit testing

3. Functional API test cases

4. Frontend regression and browser evidence

5. Defect report and fix status

6. Requirements traceability

7. Reproduction steps and release assessment

8. References and evidence

### Recorded verification at a glance

| Verification | Recorded result |
| --- | --- |
| Backend unit tests | 61/61 Pass |
| Functional API cases | 44/44 Pass (minimum required: 15) |
| Frontend form-schema regression | 15/15 Pass |
| Production build | Pass |
| Manual smoke testing | Planned; not newly executed |
| Evidence basis | Previously supplied terminal log and final source review |

The report documents academic release evidence and remaining limitations. It does not claim production certification or a newly measured test run.

## 1. Test plan and execution environment

Medora HMS is a three-tier hospital administration system for administrators, operational staff and doctors. This report supersedes the earlier 68-test version and describes the final supplied application source at commit 5cef64b. Testing focuses on correct hospital workflows, access control, validation, persistence and build readiness. The test evidence is the project leader’s previously supplied local terminal transcript, not a new execution performed during document preparation [3, 4]. The transcript does not print a Git hash or timestamp; its suite names, test counts and frontend regression command match the final source inventory. The baseline is the latest supplied application archive, not a claim that the current remote GitHub branch was fetched or executed. D-1 and D-2 documentation-only changes do not alter the test definitions.

### 1.1 Objectives and scope

- Validate normal and invalid registration, authentication, session rotation and account state transitions.
- Exercise CRUD and lifecycle constraints for departments, clinicians, patients, cabins, appointments, admissions, operations and invoices.
- Verify doctor-linked care scope, staff clinical privacy, financial redaction, consultation and clinical-summary revision integrity, notifications and photo protection.
- Check fixed-precision amounts, double allocation and scheduling conflicts, backend errors and audit events.
- Verify frontend form-schema integration and production compilation. Inspect the supplied local interface captures separately from automated execution.

### 1.2 Test environment and tools

| Item | Configuration / evidence |
| --- | --- |
| Execution environment | Project leader’s MacBook Air terminal; OS macOS. Node, npm and MySQL versions are not printed in the final transcript; the Vite build reports 6.4.6. Earlier local setup reported Node v24.18.0, npm 11.16.0 and MySQL 8.4.9 (setup evidence only). |
| Backend | Express / TypeScript, Jest 29, ts-jest and Supertest; runtime application and real MySQL queries. |
| Frontend | React, Vite, Zod 4 and React Hook Form resolver integration; Node test runner. |
| Database | medora_hms_test; test setup forces isolated name, schema recreated and 17 application tables truncated between functional cases. Baseline admin, staff and pending accounts are seeded. Test media uses backend/uploads-test. |
| Inputs | Synthetic patients, clinicians, staff, invoices and photos; no real clinical records are required. |
| Evidence | Supplied terminal output in [testing/d3-test-console.txt](testing/d3-test-console.txt); source test definitions and commit history [3, 4]; D-2 screenshots [2]. |

### 1.3 Strategy, entry and exit criteria

| Level | Approach / acceptance |
| --- | --- |
| Backend unit | Helpers, schemas, passwords/JWT, money/time arithmetic, image processing and database-init guards. Target: every test passes. |
| Functional API | Jest + Supertest with isolated MySQL: request, response, database state, negative paths and selected concurrency. At least 15 cases, record Pass/Fail. |
| Frontend regression | Node test runner directly checks form schemas through the Zod resolver, including valid and invalid inputs. Target: all 15 pass. |
| Build | Compile backend with tsc; run frontend typecheck and Vite production bundle. Target: both build stages succeed. |
| Manual UI | Review screenshot evidence; repeat critical end-to-end journeys on local demo DB before defense; do not treat screenshots as full behavioral proof. |

Entry: dependencies installed from lockfiles; application configuration available; local MySQL running and permission to create the isolated test database. Exit for recorded automated verification: at least 15 functional and 5 unit tests, zero recorded failures, successful build and documented defects. Final demo sign-off additionally requires local smoke checks. Out of scope: real clinical records, external payment processing, penetration testing, sustained load testing and production deployment certification.

## 2. Execution results and unit testing

The supplied console output reports fifteen successful backend suites in two Jest projects, 105 passing tests in 10.689 s, and fifteen successful frontend tests in 2.123 s. The split below is derived by counting the test declarations in the matching suites from the final archive; the combined backend total is directly reported by Jest.

| Test group | Suites / files | Executed | Passed | Failed |
| --- | --- | --- | --- | --- |
| Backend unit | 11 suites | 61 | 61 | 0 |
| Backend functional | 4 suites | 44 | 44 | 0 |
| Frontend regression | 1 file (15 tests) | 15 | 15 | 0 |
| Total automated | 15 Jest suites + 1 Node test file | 120 | 120 | 0 |

Pass rate: 120 / 120 = 100% of the recorded automated cases. The build is a separate verification, not counted as a test. The frontend runner reports zero skipped/cancelled/todo cases. This pass rate is not code coverage. The original transcript contains no coverage report.

### 2.1 Backend unit test results

| Unit suite (backend/tests/unit) | Cases | Test focus | Result |
| --- | --- | --- | --- |
| auditHardening.test.ts | 2 | Migration 005 creates no demo account; explicit doctor setup refuses production without opt-in. | 2/2 Pass |
| authTokens.test.ts | 5 | Access claims, distinct token types, tamper rejection, unique business codes, temporary password policy. | 5/5 Pass |
| dbInit.test.ts | 5 | Safe default, force requirement, development reset, protected production reset and demo-seed guard. | 5/5 Pass |
| doctorPhoto.test.ts | 6 | Image signatures, matching MIME, corrupt/spoofed payloads, 5 MB limit and managed paths. | 6/6 Pass |
| money.test.ts | 7 | Cents conversion, exact line totals and addition, normalization, invalid values/quantities and DECIMAL limit. | 7/7 Pass |
| password.test.ts | 8 | Hash/verify, salts, strong and UTF-8 byte-length rules, shared messages, contact and money validators. | 8/8 Pass |
| profilePhoto.test.ts | 3 | Signature recognition, genuine image decoding and rejection, 512 × 512 JPEG normalization and safe cleanup. | 3/3 Pass |
| profilePhotoCleanup.test.ts | 3 | Keep referenced/uncertain files; only unreferenced managed media removed; post-commit cleanup failure does not throw. | 3/3 Pass |
| schedule.test.ts | 8 | Time conversion, duration, half-open overlap, strict dates, future checks and inclusive stay day math. | 8/8 Pass |
| scheduling.test.ts | 6 | Time formatting, overflow, clinic/theatre windows, 30-day default, presets/custom range validation. | 6/6 Pass |
| validators.test.ts | 8 | Registration, role escalation, passwords, patient details, scheduling, invoices, identifiers and procedure costs. | 8/8 Pass |

## 3. Functional API test cases

All 44 functional case declarations in the four source files are mapped below with the relevant scenario and expected assertion outcome, as checked against test source. Pass means the case’s containing suite passed in the supplied 105-test backend run; individual request/response traces were not printed. The expected invalid outcomes (401, 403, 409, 422, etc.) count as successful tests when asserted. The FT identifiers are retained from source. EX, AH and SH identifiers are assigned here for otherwise unnamed extension/hardening cases; their order matches the source files.

### 3.1 Core hospital and account workflows (30)

Source: backend/tests/functional/hms.functional.test.ts.

| Case ID | Action / test input | Expected assertion outcome | Status |
| --- | --- | --- | --- |
| FT-01 | Register staff; try login before approval; query admin notifications | 201 pending/staff, bcrypt hash, pending sign-in rejected, admin notified | Pass |
| FT-02 | Submit weak registration, forbidden role and duplicate email | 422 for weak input/role field; duplicate email 409 EMAIL_IN_USE | Pass |
| FT-03 | Sign in with correct and incorrect credentials; inspect cookie | 200 with token; HttpOnly, SameSite=Strict, Path=/api/auth; bad credentials 401 (Secure flag not tested) | Pass |
| FT-04 | Refresh token with/without CSRF header; replay old cookie | 200 with rotated cookie; missing CSRF header 403; old cookie 401 REFRESH_TOKEN_REVOKED | Pass |
| FT-04b | Send two concurrent refresh calls with same cookie | Exactly one 200 and one 401; replay cannot create a second session | Pass |
| FT-05 | Access private API without token; log out; reuse tokens | 401 without JWT; logout 204; old JWT and refresh cookie 401 | Pass |
| FT-06 | Attempt login with pending and rejected accounts | 403 for both states; correct account-state errors | Pass |
| FT-07 | Staff and admin attempt approval of pending request; reapprove | 403 staff; 200 active admin approval and staff login; repeat approval 409 | Pass |
| FT-08 | Staff attempts admin-only user/audit endpoints; admin lists users | 403 staff; admin list 200 with 3 accounts and no password hash | Pass |
| FT-09 | Block/unblock staff, reuse sessions, try self-block/demotion | Account blocked, sessions invalidated; admin self-protection; new login after unblock | Pass |
| FT-10 | Update own profile, wrong and correct password changes | 200 update; wrong current password 400; old token/password 401; new login 200 | Pass |
| FT-11 | Create/search/edit/delete departments; duplicate and in-use guards | 201 create; 200 edit/search; 204 delete; duplicate code/in-use delete 409 | Pass |
| FT-12 | Create doctors, duplicate license, search/filter/sort, availability | Correct doctor ID, duplicate rejected, filtered results and availability updated | Pass |
| FT-13 | Archive doctor with active assignment; cancel then archive/restore | Active assignments block archive; history retained; restored doctor available | Pass |
| FT-13b | Upload, replace, remove and reload clinician photo; invalid payload | Photo persists, validated size/content; previous file cleanup and removal | Pass |
| FT-14 | Register patients; search/filter, update and reject invalid DOB | Unique IDs, filtered records, valid update and validation failure on future DOB | Pass |
| FT-15 | Archive patient with admission then unpaid invoice; settle and restore | Protected records block archive; archive after settlement, history retained | Pass |
| FT-16 | Book normal/adjacent slots and intersecting appointments | 201 valid/adjacent; 409 schedule conflict or unavailable doctor; 422 past/outside hours | Pass |
| FT-17 | Reschedule appointments, complete/cancel/no-show, filter statuses | Valid reschedule and transitions; conflicts or edits after terminal state rejected | Pass |
| FT-18 | Cabin CRUD, floor/type/search, maintenance and deletion | 201 create; 409 duplicate; 422 manual occupied state; correct by-type totals; 204 delete | Pass |
| FT-18b | Discharge stay and attempt edits to linked unbilled cabin | 409 CABIN_HAS_UNBILLED_STAY; note edit 200; after invoice, rate edit 200 | Pass |
| FT-19 | Admit and discharge; attempt duplicate, occupied, maintenance and repeat discharge | 201 admit; 409 duplicate/occupied/maintenance; 200 discharge; cabin available; repeat discharge 409 | Pass |
| FT-20 | Two simultaneous admissions for the same cabin | One 201 and one 409; only one active admission remains | Pass |
| FT-21 | Schedule operations and intersecting clinic slots; edit/complete/cancel | Valid operation workflow; conflicting schedules rejected | Pass |
| FT-22 | Generate cabin and completed-operation charges; try duplicate billing | 201 total CNY 3450.30 (2250 + 1200 + 0.30); duplicate admission invoice 409; invalid lines 422 | Pass |
| FT-23 | Edit unpaid invoice, record payment, try editing paid invoice, view history | 200 paid CNY 325.25; balance 0.00; duplicate pay/edit/delete 409; one payment in history | Pass |
| FT-24 | Query dashboard before and after operational changes | 200 with zero metrics, then 2 patients, 1 occupied cabin and CNY 250.50 collected; invalid range 422 | Pass |
| FT-25 | Perform mutations and query admin audit filters | Audit trail stored and searchable, with access restricted to admin | Pass |
| FT-26 | Trigger notifications, mark read and perform global search | Real events, read-state behavior and searchable authorized results | Pass |
| FT-27 | Request unknown route, send invalid JSON and invalid ID | 404 missing routes/records; 400 malformed JSON/ID; 422 invalid query; structured errors | Pass |

### 3.2 Profile photos, doctor role and consultations (5)

Source: backend/tests/functional/extensions.functional.test.ts.

| Case ID | Action / test input | Expected assertion outcome | Status |
| --- | --- | --- | --- |
| EX-01 | Upload/replace/remove user profile photo; invalid or unauthorized requests | Valid photo lifecycle and authorized media access; invalid payload/access rejected | Pass |
| EX-02 | Upload, replace and remove patient photo; request it without authorization | Photo validates; old media handled; private image not publicly exposed | Pass |
| EX-03 | Create linked doctor accounts and attempt duplicate linkage/state changes | Unique doctor linkage, synchronized identity/photo, lockout/self-protection | Pass |
| EX-04 | Use doctor account for assigned and unrelated records; compare staff/admin | Care-scoped records and allowed actions; unrelated records forbidden; operational roles intact | Pass |
| EX-05 | Create draft, edit/finalize/amend, try another author or role | Author-only edits, immutable finalized notes, revisions and clinical privacy | Pass |

### 3.3 Clinical safety, privacy and first hardening pass (6)

Source: backend/tests/functional/auditHardening.functional.test.ts.

| Case ID | Action / test input | Expected assertion outcome | Status |
| --- | --- | --- | --- |
| AH-01 | Query/list/read doctor notifications including legacy and unrelated rows | Only own or currently authorized clinical notifications revealed; no legacy bypass | Pass |
| AH-02 | Request patient/clinical records from staff lists, search and nested histories; test doctor scope | Restricted fields not disclosed to staff; doctor only receives eligible patient data | Pass |
| AH-03 | Update clinical summary as treating doctor; stale version and invalid/unrelated request | Valid versioned update with audit/history; unauthorized or stale mutation rejected | Pass |
| AH-04 | Retrieve operations, cabins, admissions and patient history using doctor vs operational roles | Doctor response omits costs/rates/invoice metadata; admin/staff retain permitted finance | Pass |
| AH-05 | Upload genuine and malformed images; inspect protected photo response | 512 × 512 JPEG, metadata removed, invalid file rejected, private response not cached | Pass |
| AH-06 | Archive/restore linked doctor; try mismatched consultation links | Archived doctor loses access; restored account eligible; mismatched links rejected | Pass |

### 3.4 Second hardening and regression checks (3)

Source: backend/tests/functional/secondAuditHardening.functional.test.ts.

| Case ID | Action / test input | Expected assertion outcome | Status |
| --- | --- | --- | --- |
| SH-01 | Simulate post-commit old-photo cleanup failure during patient/doctor/user/self updates | New committed photo remains readable; old file preserved when cleanup fails | Pass |
| SH-02 | Inspect operational notes in staff list/detail/nested responses; compare admin/doctor and staff writes | Staff cannot see protected notes or introduce/change them; authorized views preserved | Pass |
| SH-03 | Reassign appointment/operation to different patient or doctor; retrieve historical notifications | Unrelated old patient context hidden; authorized history preserved | Pass |

## 4. Frontend regression and browser evidence

### 4.1 Form-schema regression tests (15)

The final frontend adds frontend/tests/resolverRegression.test.mjs after switching to Zod 4. The Node test output reports every named test passed. The tests exercise resolver integration with valid and invalid form input, rather than browser interaction or API persistence.

| Case | Schema / integration | Expected result | Status |
| --- | --- | --- | --- |
| FE-01 | RegisterPage | Valid registration parsed; rejects short name, bad email, weak/mismatched passwords. | Pass |
| FE-02 | LoginPage | Valid credentials accepted by schema; blank email/password receive required messages. | Pass |
| FE-03 | UsersPage create/edit | Create/edit inputs parsed; rejects missing name, invalid email and weak password. | Pass |
| FE-04 | ProfilePage profile/password | Valid profile/password accepted; rejects invalid fields and same new/current password. | Pass |
| FE-05 | DepartmentsPage | Accepts valid code/name; rejects malformed code, long description/location and bad phone. | Pass |
| FE-06 | ClinicalSummaryDrawer | Accepts summary; rejects allergies >500, conditions >1000 and history >2000 chars. | Pass |
| FE-07 | ConsultationFormDrawer | Valid consultation parsed; rejects missing date, short complaint, long amendment reason. | Pass |
| FE-08 | DoctorFormDrawer | Accepts clinician fields; rejects invalid licence, department, phone and required fields. | Pass |
| FE-09 | PatientFormDrawer | Accepts patient fields; rejects invalid contact/address and unmatched emergency contacts. | Pass |
| FE-10 | AdmitPatientDrawer | Accepts assigned IDs and reason; rejects invalid patient, missing cabin/doctor/reason. | Pass |
| FE-11 | AppointmentFormDrawer | Accepts future slot and duration 30; rejects missing date, duration 12 and missing reason. | Pass |
| FE-12 | OperationFormDrawer | Accepts procedure and cost; rejects missing fields, duration 10 and invalid cost. | Pass |
| FE-13 | CabinFormDrawer | Accepts general cabin/rate; rejects blank number, floor 101 and invalid rate. | Pass |
| FE-14 | InvoiceFormDrawer with nested items | Accepts valid invoice; nested item errors for short description, quantity 0, 3-decimal price; item quantity coerced. | Pass |
| FE-15 | Numeric schema coercion | Numeric strings for appointment/operation duration, cabin floor and invoice quantity parse as numbers. | Pass |

### 4.2 Build and execution evidence

| Command | Observed output | Result |
| --- | --- | --- |
| npm run test:backend | 15/15 suites, 105/105 tests; 10.689 s | Pass |
| npm --prefix frontend test | 15/15 tests; 0 fail/skipped/cancelled/todo; 2123.166792 ms | Pass |
| npm run build | Backend tsc completed; frontend tsc and Vite build completed in 3.17 s (Vite stage). Vite 6.4.6; Rollup annotation warnings in Zod did not fail the build. | Pass |

Original evidence [4]: lines 1–30 backend, 31–58 frontend, 59–185 build. The log is preserved byte-for-byte in [testing/d3-test-console.txt](testing/d3-test-console.txt). The run does not establish a coverage percentage, cross-browser behavior, security audit results or production performance. No fresh npm audit was recorded in this transcript. COOKIE_SECURE=false, bcrypt rounds=4 and test-mode rate-limit bypass mean this is not a production security test.

### 4.3 Actual UI evidence and manual smoke-test plan

D-2 v1.1 contains eight distinct actual UI screens plus an alternate dashboard captured on 23 December 2026: login validation, hospital dashboard, appointments, doctor-scoped patient profile, cabin board, billing, doctor dashboard and staff/access. The login screenshot demonstrates required-field message visibility; the dashboard and profile screenshots show role-specific navigation. These are observed display states, not sufficient evidence for end-to-end interaction tests. The following repeatable smoke checks are recommended for the team’s defense preparation; their execution is not claimed in the current transcript.

| ID | Manual steps | Expected behavior | Status |
| --- | --- | --- | --- |
| M-01 | Login as admin, staff and doctor; log out | Correct landing page and role-access limits; wrong credentials show feedback | Not run |
| M-02 | Register a synthetic patient and inspect its profile | Record appears in list and profile, search finds it | Not run |
| M-03 | Book future appointment then attempt conflicting slot | Valid booking shows on calendar; overlap visibly rejected | Not run |
| M-04 | Admit to available cabin, then discharge | Cabin/patient statuses update, history retained | Not run |
| M-05 | Schedule an operation and check conflicting appointment | Conflict rejected; valid procedure appears in upcoming list | Not run |
| M-06 | Create test invoice, record full payment, print receipt | Correct amount, Paid status, printable receipt; no real payment | Not run |
| M-07 | Doctor opens assigned patient and creates test consultation | Authorized patient visible; own draft and finalization; no billing | Not run |
| M-08 | Admin approves test staff request; inspect audit event | New account activated; mutation recorded | Not run |
| M-09 | Upload test photo; reload, replace, remove | Avatar updates, persistence and initials fallback | Not run |
| M-10 | Use 1280 px and 390 px layout; keyboard navigation | Usable navigation and actions; note visual/keyboard issues | Not run |

Use a separate local demo database with fictitious records for manual checks. Do not reset the development database or mistake display screenshots for new test passes. Legacy browser assertions from the older 68-test report are historical only and have not been carried forward as new Pass results.

## 5. Defect report and fix status

Severity convention: High — security/privacy, major workflow or data-integrity failure; Medium — impaired usability, correctness or scalability with a workaround; Low — minor documentation or presentation discrepancy. The following historical issues are based on the original project test/audit documents and Git fix history. Fixed indicates the corresponding change is present in the supplied source; verification cites the relevant passing regression case where one exists. B-12 and B-13 are open source-review findings, not failed runtime tests. Historical bug IDs here are report-local; original reports retain their own identifiers. No new critical defect is asserted, and the absence of failed automated cases is not proof of absence of defects.

Disposition summary: 15 fixed with recorded regression evidence; 1 fix present, security audit pending (B-10); 2 open source-review findings (B-12/B-13).

| ID | Severity | Defect / impact | Fix and verification reference | Status |
| --- | --- | --- | --- | --- |
| B-01 | High | Generated doctor code exceeded the original column length and blocked create. | Widened doctors.doctor_code to VARCHAR(24). Schema and FT-12. | Fixed; FT-12 Pass |
| B-02 | High | Optional null inputs rejected in previous validators. | Normalize empty values; validators.test.ts explicitly tests null doctor/admission optionals. FT-19 validates admission lifecycle. | Fixed; regression Pass |
| B-03 | High | Concurrent refresh replay could establish multiple sessions. | Atomic refresh-token claim; FT-04b. Commit a3a5129. | Fixed; FT-04b Pass |
| B-04 | High | Destructive database initialization or unintended production demo seeding. | Safe default, explicit --force/reset guards and opt-in for prod seed; dbInit and auditHardening unit suites. | Fixed; regression Pass |
| B-05 | High | Doctor care scope and notifications could disclose unrelated records. | Scoped retrieval/notification filtering and patient context; 6c29b87, 8be527f; AH-01, EX-04, SH-03. | Fixed; regression Pass |
| B-06 | High | Clinical or financial fields could leak to inappropriate roles. | Server DTO privacy rules and protected notes validation; AH-02/AH-04, SH-02; 6c29b87, 8be527f. | Fixed; regression Pass |
| B-07 | High | Photo cleanup failure after commit risked broken media references. | Post-commit cleanup preserves committed/new file and handles uncertainty; 8be527f, SH-01 and profilePhotoCleanup unit tests. | Fixed; regression Pass |
| B-08 | High | Profile uploads required stricter decoding and metadata handling. | Decode/normalize image content, strip metadata, protect private images; 6c29b87; AH-05, EX-01/02. | Fixed; regression Pass |
| B-09 | High | Linked archived doctor access and mismatched consultation associations needed guards. | Check active linked clinician and association ownership; 6c29b87; AH-06. | Fixed; regression Pass |
| B-10 | High | Dependency audit had reported Zod and React Router issues. | Dependencies upgraded in 7edf5b9; lock/manifests updated. No fresh audit output in this evidence; run npm audit in backend and frontend. | Fix present; audit rerun pending |
| B-11 | High | Zod 4 resolver incompatibility impaired form validation after dependency upgrade. | Upgrade @hookform/resolvers, adjust schemas; commit 5cef64b; FE-01–15. | Fixed; regression Pass |
| B-12 | Medium | Invoice payment-method filtering intersects at most 100 invoices matching other filters and 100 payment records; may omit valid rows. | BillingPage.tsx (invoiceParams, methodPaymentsQuery, methodFilteredInvoices). Recommend server-side filter/pagination; demo has 14 invoices. | Open; source review |
| B-13 | Low | Bundled OpenAPI YAML has 45 paths / 68 operations, versus 80 application operations in D-2. | Update YAML to match implemented routes, parameters and schemas; verify operation inventory. | Open; source review |
| B-14 | Medium | Cabin by-type total stayed zero even with occupied/available cabins. | getCabinSummary increments total; FT-18 asserts by-type totals; historical AUDIT_REPORT §3. | Fixed; regression Pass |
| B-15 | High | Changing cabin tariff/type before billing could alter the discharged stay charge. | Block billing field changes for unbilled stays; FT-18b verifies protection and permitted edits. | Fixed; regression Pass |
| B-16 | Medium | Unblocking an account overwrote original approval metadata. | Preserve original approver/date; FT-09 checks equality after block/unblock. | Fixed; regression Pass |
| B-17 | Medium | Reading an already-read notification could return 404. | Idempotent read and ownership check; FT-26 asserts repeat 200 and other-user 404. | Fixed; regression Pass |
| B-18 | High | Passwords exceeding 72 UTF-8 bytes could be truncated by bcrypt. | Byte-length validation; password.test.ts covers multibyte boundary. | Fixed; regression Pass |

## 6. Requirements traceability

The mapping below refers to D-1 SRS v1.2 functional and non-functional requirement identifiers and D-2 v1.1 design domains [1, 2]. Automated tests provide sampled coverage; mapping a requirement does not establish every possible path or prove full acceptance. Items such as print presentation and responsive layout require the additional manual checks.

| Requirement ID | Domain | Automated evidence / supplementary check |
| --- | --- | --- |
| FR-01–06; NFR-01–03 | Auth, roles, account/profile | FT-01–10 + FT-04b; EX-01/03/04; FE-01–04; password/authTokens. HTTPS/Secure flag not exercised. |
| FR-07–09 | Dashboard, analytics, search | FT-24 (30d/7d dashboard), FT-26; EX-04; scheduling unit suite (90d/custom); browser charts not rerun. |
| FR-10–12; NFR-05 | Clinicians, patients and photos | FT-11–15, FT-13b; EX-01/02/04; AH-05; SH-01; photo units; avatar UI M-09. |
| FR-13–15; NFR-07 | Scheduling and transitions | FT-16/17/21; EX-04; schedule/scheduling/validators; M-03 |
| FR-16–19; NFR-07 | Cabins, admission, discharge | FT-18/18b/19/20; EX-04; AH-04; M-04 |
| FR-20–22 | Operations and assigned context | FT-21; EX-04; AH-04; SH-03; M-05 |
| FR-23–24; NFR-02/06/07 | Clinical care scope, history, privacy | EX-04/05; AH-02/03/06; SH-02 |
| FR-25–29; NFR-07 | Billing, money and payment redaction | FT-15/18b/22/23; money suite; AH-04; M-06; B-12 limitation |
| FR-30–32 | Consultations and author/revision controls | EX-05; AH-06; FE-07; M-07 |
| FR-33–34 | Notifications and audit | FT-01/07/25/26; AH-01/03; SH-03; M-08 |
| FR-35; NFR-04/08–10 | UI, feedback, accessibility, errors | FE-01–15, FT-02/27; screenshots support display only. Rate limit, production headers, accessibility and responsive interaction not fully tested; M-01–10 pending. |
| NFR-11 | Performance | Indexes/pagination source review; B-12 limitation; no latency or load measurement. |
| NFR-12–13 | Maintainability/setup | Repository structure, dependency locks and successful build; clean teammate install not witnessed. |
| NFR-14 | Data recovery | dbInit and auditHardening units; backup/restore exercise not performed. |
| NFR-15 | Testing | 61 unit, 44 API, 15 frontend passes; build succeeded; no measured coverage. |
| NFR-16 | Git/documentation | D-1/D-2/D-3 and baseline history; genuine contributions and merged remote state checked separately before submission. |

## 7. Reproduction steps and release assessment

### 7.1 Automated verification procedure

Use a clean checkout and a disposable local MySQL instance or a dedicated account authorized only for medora_hms_test. Tests DROP and recreate that database and clear backend/uploads-test; never run against production or valuable records. Test setup reads DB_HOST, DB_PORT, DB_USER and DB_PASSWORD from the process environment before dotenv loads .env. Set them explicitly for the local test server (password entered locally, never committed). With no values supplied, defaults are 127.0.0.1:3306, root and blank password. Do not run db:reset.

```bash
git rev-parse --short HEAD
git status --short
node -v
npm -v
mysql --version
npm --prefix backend ci
npm --prefix frontend ci
npm run test:backend
npm --prefix frontend test
npm run build
```

Capture the new transcript, commit hash and timestamp; never commit credentials. Optional security checks: npm --prefix backend audit and npm --prefix frontend audit (requires registry access). Record actual results. Optional isolated runs: npm --prefix backend run test:unit and npm --prefix backend run test:functional produce separate results. npm --prefix backend run test:coverage produces a measured coverage report if needed. Use the same version of the source and dependencies when comparing results; record failures transparently instead of replacing them with prior passing results.

### 7.2 Release assessment and remaining work

Recorded results meet the course minimum: 44 functional and 61 unit cases passed, plus 15 frontend regressions and a successful build. Demo readiness is conditional on repeat smoke checks. Track open findings B-12/B-13 and rerun dependency audit B-10 before claiming no known vulnerabilities.

- No new runtime execution; the log lacks a commit, execution date and coverage measure. Its test inventory matches 5cef64b.
- No production, performance/load, exhaustive accessibility or multi-browser certification is claimed.
- The screenshots support UI presence and display state, not transactions or authorization behavior on their own.
- Before defense, repeat tests and smoke checks with synthetic records; each teammate should explain the tested behavior and fixes.

## 8. References and evidence

[1] NUIST, Software Project Development Training course overview, D-3 deliverables and grading rubric; supplied PDF. D-3 requires a test plan, at least 15 functional test cases with Pass/Fail, unit test results, and bug report with severity and fix status.

[2] Medora HMS Project Team, D-1 Software Requirements Specification v1.2 and D-2 System Design and Development Report v1.1, 23 December 2026. Repository: docs/SRS.md and docs/System_Design.md.

[3] Medora HMS Project Team, application source baseline 5cef64b, repository https://github.com/akmjayedcodexa/Medora-HMS. Source: backend/tests/unit, backend/tests/functional, backend/tests/setup-env.ts, backend/tests/helpers/testDatabase.ts, frontend/tests/resolverRegression.test.mjs, package manifests, database/schema.sql and Git fix history.

[4] Project leader’s supplied terminal transcript, retained verbatim in [testing/d3-test-console.txt](testing/d3-test-console.txt). Reports 105/105 backend, 15/15 frontend tests and a successful build. The output does not include a timestamp or commit command.

[5] Earlier Medora HMS Test_Report.md and AUDIT_REPORT.md from baseline archive: historical defect and initial audit context only, superseded by the current test inventory.

[6] D-2 v1.1 screenshot evidence, docs/diagrams/screenshots, supplied 23 December 2026. Screenshot-based observations are not counted as automated test results.
