-- =====================================================================
-- Medora HMS — Database Schema (MySQL 8+, InnoDB, 3NF)
-- Apply with:  mysql -u root -p medora_hms < database/schema.sql
-- The schema is deterministic and rebuilds all tables when executed.
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS email_change_tokens;
DROP TABLE IF EXISTS user_mfa_recovery_codes;
DROP TABLE IF EXISTS password_reset_tokens;
DROP TABLE IF EXISTS auth_challenges;
DROP TABLE IF EXISTS patient_clinical_history;
DROP TABLE IF EXISTS consultation_revisions;
DROP TABLE IF EXISTS consultations;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS revoked_tokens;
DROP TABLE IF EXISTS activity_logs;
DROP TABLE IF EXISTS invoice_payments;
DROP TABLE IF EXISTS invoice_items;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS operations;
DROP TABLE IF EXISTS admissions;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS cabins;
DROP TABLE IF EXISTS patients;
DROP TABLE IF EXISTS doctors;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- 1. users — staff and administrator accounts
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name     VARCHAR(120)    NOT NULL,
  email         VARCHAR(160)    NOT NULL,
  password_hash VARCHAR(255)    NOT NULL,
  role          ENUM('admin', 'staff', 'doctor') NOT NULL DEFAULT 'staff',
  status        ENUM('pending', 'active', 'blocked', 'rejected') NOT NULL DEFAULT 'pending',
  photo_path    VARCHAR(255)    NULL,
  doctor_id     BIGINT UNSIGNED NULL,
  token_version INT UNSIGNED    NOT NULL DEFAULT 0,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,
  mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
  mfa_secret_encrypted TEXT NULL,
  mfa_pending_secret_encrypted TEXT NULL,
  mfa_pending_created_at DATETIME NULL,
  mfa_enrolled_at DATETIME NULL,
  mfa_last_used_step BIGINT UNSIGNED NULL,
  approved_by   BIGINT UNSIGNED NULL,
  approved_at   DATETIME        NULL,
  last_login_at DATETIME        NULL,
  created_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_doctor_id (doctor_id),
  KEY idx_users_status (status),
  KEY idx_users_role_status (role, status),
  CONSTRAINT fk_users_approver
    FOREIGN KEY (approved_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 2. departments — clinical departments
-- ---------------------------------------------------------------------
CREATE TABLE departments (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(100)    NOT NULL,
  code        VARCHAR(12)     NOT NULL,
  description VARCHAR(500)    NULL,
  location    VARCHAR(120)    NULL,
  phone       VARCHAR(30)     NULL,
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_departments_name (name),
  UNIQUE KEY uq_departments_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3. doctors — clinicians; archived rather than hard-deleted
-- ---------------------------------------------------------------------
CREATE TABLE doctors (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  doctor_code         VARCHAR(24)     NOT NULL,
  full_name           VARCHAR(120)    NOT NULL,
  license_number      VARCHAR(40)     NOT NULL,
  department_id       BIGINT UNSIGNED NOT NULL,
  specialization      VARCHAR(120)    NOT NULL,
  qualifications      VARCHAR(255)    NOT NULL,
  photo_path          VARCHAR(255)    NULL,
  email               VARCHAR(160)    NULL,
  phone               VARCHAR(30)     NOT NULL,
  availability_status ENUM('available', 'on_leave', 'unavailable') NOT NULL DEFAULT 'available',
  joined_date         DATE            NOT NULL,
  is_archived         TINYINT(1)      NOT NULL DEFAULT 0,
  archived_at         DATETIME        NULL,
  created_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_doctors_code (doctor_code),
  UNIQUE KEY uq_doctors_license (license_number),
  KEY idx_doctors_department (department_id),
  KEY idx_doctors_availability (availability_status, is_archived),
  KEY idx_doctors_name (full_name),
  CONSTRAINT fk_doctors_department
    FOREIGN KEY (department_id) REFERENCES departments (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_doctors_archive CHECK (is_archived IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A Doctor user account is linked to exactly one clinical doctor record.
ALTER TABLE users
  ADD CONSTRAINT fk_users_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctors (id)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------
-- 4. patients — demographic, clinical-summary and current-status records
-- ---------------------------------------------------------------------
CREATE TABLE patients (
  id                      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_code            VARCHAR(24)     NOT NULL,
  full_name               VARCHAR(120)    NOT NULL,
  date_of_birth           DATE            NOT NULL,
  gender                  ENUM('male', 'female', 'other') NOT NULL,
  phone                   VARCHAR(30)     NOT NULL,
  email                   VARCHAR(160)    NULL,
  address                 VARCHAR(300)    NOT NULL,
  blood_group             ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown') NOT NULL DEFAULT 'unknown',
  emergency_contact_name  VARCHAR(120)    NULL,
  emergency_contact_phone VARCHAR(30)     NULL,
  photo_path              VARCHAR(255)    NULL,
  allergies               VARCHAR(500)    NULL,
  existing_conditions     VARCHAR(1000)   NULL,
  medical_history         VARCHAR(2000)   NULL,
  clinical_version        INT UNSIGNED    NOT NULL DEFAULT 0,
  status                  ENUM('active', 'admitted', 'discharged', 'archived') NOT NULL DEFAULT 'active',
  archived_at             DATETIME        NULL,
  created_by              BIGINT UNSIGNED NULL,
  created_at              TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_patients_code (patient_code),
  KEY idx_patients_name (full_name),
  KEY idx_patients_phone (phone),
  KEY idx_patients_status (status),
  KEY idx_patients_created_at (created_at),
  CONSTRAINT fk_patients_creator
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 5. cabins — inpatient beds / rooms and their physical attributes
-- ---------------------------------------------------------------------
CREATE TABLE cabins (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  cabin_number VARCHAR(16)     NOT NULL,
  floor        INT             NOT NULL,
  cabin_type   ENUM('general', 'vip', 'icu') NOT NULL,
  daily_rate   DECIMAL(10, 2)  NOT NULL,
  status       ENUM('available', 'occupied', 'maintenance') NOT NULL DEFAULT 'available',
  notes        VARCHAR(255)    NULL,
  created_at   TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cabins_number (cabin_number),
  KEY idx_cabins_status (status),
  KEY idx_cabins_floor (floor, cabin_number),
  KEY idx_cabins_type (cabin_type),
  CONSTRAINT chk_cabins_rate CHECK (daily_rate >= 0),
  CONSTRAINT chk_cabins_floor CHECK (floor BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 6. appointments — outpatient consultations and their lifecycle
-- ---------------------------------------------------------------------
CREATE TABLE appointments (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  appointment_code VARCHAR(24)     NOT NULL,
  patient_id       BIGINT UNSIGNED NOT NULL,
  doctor_id        BIGINT UNSIGNED NOT NULL,
  department_id    BIGINT UNSIGNED NOT NULL,
  appointment_date DATE            NOT NULL,
  start_time       TIME            NOT NULL,
  end_time         TIME            NOT NULL,
  status           ENUM('scheduled', 'completed', 'cancelled', 'no_show') NOT NULL DEFAULT 'scheduled',
  reason           VARCHAR(255)    NOT NULL,
  notes            VARCHAR(500)    NULL,
  created_by       BIGINT UNSIGNED NULL,
  created_at       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_appointments_code (appointment_code),
  KEY idx_appointments_doctor_slot (doctor_id, appointment_date, status, start_time, end_time),
  KEY idx_appointments_patient (patient_id, appointment_date),
  KEY idx_appointments_date_status (appointment_date, status),
  KEY idx_appointments_department (department_id),
  CONSTRAINT fk_appointments_patient
    FOREIGN KEY (patient_id) REFERENCES patients (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_appointments_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctors (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_appointments_department
    FOREIGN KEY (department_id) REFERENCES departments (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_appointments_creator
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_appointments_time CHECK (end_time > start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 7. admissions — inpatient stays connecting patients, cabins and doctors
-- ---------------------------------------------------------------------
CREATE TABLE admissions (
  id                     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  admission_code         VARCHAR(24)     NOT NULL,
  patient_id             BIGINT UNSIGNED NOT NULL,
  cabin_id               BIGINT UNSIGNED NOT NULL,
  doctor_id              BIGINT UNSIGNED NOT NULL,
  admitted_at            DATETIME        NOT NULL,
  expected_discharge_date DATE           NULL,
  discharged_at          DATETIME        NULL,
  status                 ENUM('admitted', 'discharged') NOT NULL DEFAULT 'admitted',
  admission_reason       VARCHAR(255)    NOT NULL,
  notes                  VARCHAR(500)    NULL,
  discharge_notes        VARCHAR(500)    NULL,
  created_by             BIGINT UNSIGNED NULL,
  created_at             TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admissions_code (admission_code),
  KEY idx_admissions_patient_status (patient_id, status),
  KEY idx_admissions_cabin_status (cabin_id, status),
  KEY idx_admissions_doctor (doctor_id),
  KEY idx_admissions_admitted_at (admitted_at),
  CONSTRAINT fk_admissions_patient
    FOREIGN KEY (patient_id) REFERENCES patients (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_admissions_cabin
    FOREIGN KEY (cabin_id) REFERENCES cabins (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_admissions_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctors (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_admissions_creator
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_admissions_discharge CHECK (discharged_at IS NULL OR discharged_at >= admitted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 8. operations — scheduled surgical procedures
-- ---------------------------------------------------------------------
CREATE TABLE operations (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  operation_code  VARCHAR(24)     NOT NULL,
  patient_id      BIGINT UNSIGNED NOT NULL,
  doctor_id       BIGINT UNSIGNED NOT NULL,
  operation_name  VARCHAR(180)    NOT NULL,
  operation_date  DATE            NOT NULL,
  start_time      TIME            NOT NULL,
  end_time        TIME            NOT NULL,
  cost            DECIMAL(12, 2)  NOT NULL,
  status          ENUM('scheduled', 'completed', 'cancelled') NOT NULL DEFAULT 'scheduled',
  notes           VARCHAR(500)    NULL,
  created_by      BIGINT UNSIGNED NULL,
  created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_operations_code (operation_code),
  KEY idx_operations_doctor_slot (doctor_id, operation_date, status, start_time, end_time),
  KEY idx_operations_patient (patient_id, operation_date),
  KEY idx_operations_date_status (operation_date, status),
  CONSTRAINT fk_operations_patient
    FOREIGN KEY (patient_id) REFERENCES patients (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_operations_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctors (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_operations_creator
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_operations_time CHECK (end_time > start_time),
  CONSTRAINT chk_operations_cost CHECK (cost >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 9. invoices — billing headers. Totals are derived from invoice_items,
--    and payments are recorded in invoice_payments (no duplicated totals).
-- ---------------------------------------------------------------------
CREATE TABLE invoices (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  invoice_number VARCHAR(24)     NOT NULL,
  patient_id     BIGINT UNSIGNED NOT NULL,
  admission_id   BIGINT UNSIGNED NULL,
  status         ENUM('unpaid', 'paid') NOT NULL DEFAULT 'unpaid',
  issued_date    DATE            NOT NULL,
  due_date       DATE            NOT NULL,
  paid_at        DATETIME        NULL,
  notes          VARCHAR(500)    NULL,
  created_by     BIGINT UNSIGNED NULL,
  created_at     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoices_number (invoice_number),
  UNIQUE KEY uq_invoices_admission (admission_id),
  KEY idx_invoices_patient (patient_id),
  KEY idx_invoices_status_due (status, due_date),
  KEY idx_invoices_issued (issued_date),
  CONSTRAINT fk_invoices_patient
    FOREIGN KEY (patient_id) REFERENCES patients (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_invoices_admission
    FOREIGN KEY (admission_id) REFERENCES admissions (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_invoices_creator
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_invoices_due CHECK (due_date >= issued_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 10. invoice_items — itemised charges (cabin, operation, additional service)
-- ---------------------------------------------------------------------
CREATE TABLE invoice_items (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  invoice_id  BIGINT UNSIGNED NOT NULL,
  category    ENUM('cabin', 'operation', 'additional_service') NOT NULL,
  description VARCHAR(255)    NOT NULL,
  quantity    INT UNSIGNED    NOT NULL,
  unit_price  DECIMAL(12, 2)  NOT NULL,
  source_type ENUM('manual', 'admission', 'operation') NOT NULL DEFAULT 'manual',
  source_id   BIGINT UNSIGNED NULL,
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoice_items_source (invoice_id, category, source_type, source_id),
  KEY idx_invoice_items_invoice (invoice_id),
  CONSTRAINT fk_invoice_items_invoice
    FOREIGN KEY (invoice_id) REFERENCES invoices (id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT chk_invoice_items_quantity CHECK (quantity > 0),
  CONSTRAINT chk_invoice_items_price CHECK (unit_price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 11. invoice_payments — append-only payment history
-- ---------------------------------------------------------------------
CREATE TABLE invoice_payments (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  invoice_id     BIGINT UNSIGNED NOT NULL,
  amount         DECIMAL(12, 2)  NOT NULL,
  payment_method ENUM('cash', 'card', 'bank_transfer', 'insurance') NOT NULL,
  reference      VARCHAR(80)     NULL,
  received_by    BIGINT UNSIGNED NULL,
  paid_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoice_payments_invoice (invoice_id),
  KEY idx_invoice_payments_paid_at (paid_at),
  CONSTRAINT fk_invoice_payments_invoice
    FOREIGN KEY (invoice_id) REFERENCES invoices (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_invoice_payments_receiver
    FOREIGN KEY (received_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_invoice_payments_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 12. activity_logs — audit trail for significant system actions
-- ---------------------------------------------------------------------
CREATE TABLE activity_logs (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       BIGINT UNSIGNED NULL,
  `action`      VARCHAR(80)     NOT NULL,
  resource_type VARCHAR(50)     NOT NULL,
  resource_id   VARCHAR(64)     NULL,
  description   VARCHAR(255)    NOT NULL,
  ip_address    VARCHAR(45)     NULL,
  created_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_logs_user (user_id),
  KEY idx_activity_logs_action (action),
  KEY idx_activity_logs_resource (resource_type),
  KEY idx_activity_logs_created (created_at),
  CONSTRAINT fk_activity_logs_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 13. revoked_tokens — server-side JWT revocation list (access + refresh)
-- ---------------------------------------------------------------------
CREATE TABLE revoked_tokens (
  jti        VARCHAR(64)     NOT NULL,
  user_id    BIGINT UNSIGNED NOT NULL,
  token_type ENUM('access', 'refresh') NOT NULL,
  expires_at DATETIME        NOT NULL,
  revoked_at TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (jti),
  KEY idx_revoked_tokens_user (user_id),
  KEY idx_revoked_tokens_expiry (expires_at),
  CONSTRAINT fk_revoked_tokens_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 14. notifications — real, user-targeted system notifications
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  type       VARCHAR(40)     NOT NULL,
  title      VARCHAR(150)    NOT NULL,
  message       VARCHAR(300)    NOT NULL,
  link          VARCHAR(200)    NULL,
  resource_type VARCHAR(32)     NULL,
  resource_id   BIGINT UNSIGNED NULL,
  patient_id    BIGINT UNSIGNED NULL,
  is_read       TINYINT(1)      NOT NULL DEFAULT 0,
  created_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user_unread (user_id, is_read, created_at),
  KEY idx_notifications_resource (resource_type, resource_id),
  KEY idx_notifications_patient (patient_id),
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_notifications_patient
    FOREIGN KEY (patient_id) REFERENCES patients (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_notifications_read CHECK (is_read IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 15. consultations — clinical consultation notes (draft & finalized)
-- ---------------------------------------------------------------------
CREATE TABLE consultations (
  id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id            BIGINT UNSIGNED NOT NULL,
  doctor_id             BIGINT UNSIGNED NOT NULL,
  appointment_id        BIGINT UNSIGNED NULL,
  admission_id          BIGINT UNSIGNED NULL,
  consultation_at       DATETIME        NOT NULL,
  chief_complaint       VARCHAR(255)    NOT NULL,
  clinical_observations TEXT            NULL,
  diagnosis             TEXT            NULL,
  treatment_plan        TEXT            NULL,
  follow_up_date        DATE            NULL,
  additional_notes      TEXT            NULL,
  status                ENUM('draft', 'finalized') NOT NULL DEFAULT 'draft',
  finalized_at          DATETIME        NULL,
  created_by            BIGINT UNSIGNED NULL,
  created_at            TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_consultations_patient (patient_id, consultation_at),
  KEY idx_consultations_doctor (doctor_id, consultation_at),
  KEY idx_consultations_appointment (appointment_id),
  KEY idx_consultations_admission (admission_id),
  KEY idx_consultations_status (status),
  CONSTRAINT fk_consultations_patient
    FOREIGN KEY (patient_id) REFERENCES patients (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctors (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_appointment
    FOREIGN KEY (appointment_id) REFERENCES appointments (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_admission
    FOREIGN KEY (admission_id) REFERENCES admissions (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_creator
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 16. consultation_revisions — immutable amendment history for finalized notes
-- ---------------------------------------------------------------------
CREATE TABLE consultation_revisions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  consultation_id BIGINT UNSIGNED NOT NULL,
  version         INT UNSIGNED    NOT NULL,
  snapshot        JSON            NOT NULL,
  reason          VARCHAR(500)    NOT NULL,
  changed_by      BIGINT UNSIGNED NULL,
  changed_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_consultation_revisions_version (consultation_id, version),
  KEY idx_consultation_revisions_changed_by (changed_by),
  CONSTRAINT fk_consultation_revisions_consultation
    FOREIGN KEY (consultation_id) REFERENCES consultations (id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_consultation_revisions_user
    FOREIGN KEY (changed_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 17. patient_clinical_history — traceable clinical-summary changes
-- ---------------------------------------------------------------------
CREATE TABLE patient_clinical_history (
  id                           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id                   BIGINT UNSIGNED NOT NULL,
  version                      INT UNSIGNED    NOT NULL,
  previous_allergies           VARCHAR(500)    NULL,
  previous_existing_conditions VARCHAR(1000)   NULL,
  previous_medical_history     VARCHAR(2000)   NULL,
  new_allergies                VARCHAR(500)    NULL,
  new_existing_conditions      VARCHAR(1000)   NULL,
  new_medical_history          VARCHAR(2000)   NULL,
  changed_fields               JSON            NOT NULL,
  changed_by_user_id           BIGINT UNSIGNED NULL,
  changed_by_role              ENUM('admin', 'doctor') NOT NULL,
  doctor_id                    BIGINT UNSIGNED NULL,
  change_source                VARCHAR(40)     NOT NULL DEFAULT 'clinical_summary',
  changed_at                   TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_patient_clinical_history_version (patient_id, version),
  KEY idx_patient_clinical_history_user (changed_by_user_id),
  KEY idx_patient_clinical_history_doctor (doctor_id),
  CONSTRAINT fk_patient_clinical_history_patient
    FOREIGN KEY (patient_id) REFERENCES patients (id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_patient_clinical_history_user
    FOREIGN KEY (changed_by_user_id) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_patient_clinical_history_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctors (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 18. auth_challenges — short-lived restricted authentication challenges
-- ---------------------------------------------------------------------
CREATE TABLE auth_challenges (
  jti        VARCHAR(64)     NOT NULL,
  user_id    BIGINT UNSIGNED NOT NULL,
  purpose    ENUM('password_change', 'mfa_login', 'mfa_enrollment') NOT NULL,
  expires_at DATETIME        NOT NULL,
  attempts   TINYINT UNSIGNED NOT NULL DEFAULT 0,
  used_at    DATETIME        NULL,
  created_at TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (jti),
  KEY idx_auth_challenges_user_purpose (user_id, purpose),
  KEY idx_auth_challenges_expiry (expires_at),
  CONSTRAINT fk_auth_challenges_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 19. user_mfa_recovery_codes — hashed single-use MFA recovery codes
-- ---------------------------------------------------------------------
CREATE TABLE user_mfa_recovery_codes (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  code_hash  CHAR(64)        NOT NULL,
  used_at    DATETIME        NULL,
  created_at TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_mfa_recovery_code (user_id, code_hash),
  KEY idx_user_mfa_recovery_user (user_id),
  CONSTRAINT fk_user_mfa_recovery_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 20. password_reset_tokens — hashed single-use email reset tokens
-- ---------------------------------------------------------------------
CREATE TABLE password_reset_tokens (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      BIGINT UNSIGNED NOT NULL,
  token_hash   CHAR(64)        NOT NULL,
  expires_at   DATETIME        NOT NULL,
  used_at      DATETIME        NULL,
  requested_ip VARCHAR(45)     NULL,
  created_at   TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_password_reset_token_hash (token_hash),
  KEY idx_password_reset_user (user_id),
  KEY idx_password_reset_expiry (expires_at),
  CONSTRAINT fk_password_reset_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 21. email_change_tokens — hashed single-use email change confirmations
-- ---------------------------------------------------------------------
CREATE TABLE email_change_tokens (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      BIGINT UNSIGNED NOT NULL,
  new_email    VARCHAR(160)    NOT NULL,
  token_hash   CHAR(64)        NOT NULL,
  expires_at   DATETIME        NOT NULL,
  used_at      DATETIME        NULL,
  requested_ip VARCHAR(45)     NULL,
  created_at   TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_email_change_token_hash (token_hash),
  KEY idx_email_change_user (user_id),
  KEY idx_email_change_expiry (expires_at),
  CONSTRAINT fk_email_change_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
