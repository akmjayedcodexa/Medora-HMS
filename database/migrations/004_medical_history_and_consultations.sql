-- 004_medical_history_and_consultations.sql
-- Non-destructive, idempotent migration:
--   * adds optional medical-summary fields to patients
--   * creates consultations and consultation_revisions tables
-- Existing patient records are preserved; no clinical data is fabricated.

SET @db := DATABASE();

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'allergies') = 0,
  'ALTER TABLE patients ADD COLUMN allergies VARCHAR(500) NULL AFTER photo_path',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'existing_conditions') = 0,
  'ALTER TABLE patients ADD COLUMN existing_conditions VARCHAR(1000) NULL AFTER allergies',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'medical_history') = 0,
  'ALTER TABLE patients ADD COLUMN medical_history VARCHAR(2000) NULL AFTER existing_conditions',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS consultations (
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
    FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_appointment
    FOREIGN KEY (appointment_id) REFERENCES appointments (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_admission
    FOREIGN KEY (admission_id) REFERENCES admissions (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_consultations_creator
    FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS consultation_revisions (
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
    FOREIGN KEY (consultation_id) REFERENCES consultations (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_consultation_revisions_user
    FOREIGN KEY (changed_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
