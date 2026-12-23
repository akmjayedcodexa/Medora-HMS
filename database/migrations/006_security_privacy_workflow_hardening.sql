-- 006_security_privacy_workflow_hardening.sql
-- Non-destructive, idempotent migration:
--   * adds notification resource metadata used for authorization checks
--   * adds optimistic clinical-summary versioning to patients
--   * creates patient_clinical_history for traceable clinical-summary changes
-- Existing records, uploads, IDs and relationships are preserved.

SET @db := DATABASE();

-- 1. notifications.resource_type
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'resource_type') = 0,
  'ALTER TABLE notifications ADD COLUMN resource_type VARCHAR(32) NULL AFTER link',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. notifications.resource_id
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'resource_id') = 0,
  'ALTER TABLE notifications ADD COLUMN resource_id BIGINT UNSIGNED NULL AFTER resource_type',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. index for resource-scoped notification authorization
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND INDEX_NAME = 'idx_notifications_resource') = 0,
  'ALTER TABLE notifications ADD INDEX idx_notifications_resource (resource_type, resource_id)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. patients.clinical_version (optimistic concurrency for clinical summaries)
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'clinical_version') = 0,
  'ALTER TABLE patients ADD COLUMN clinical_version INT UNSIGNED NOT NULL DEFAULT 0 AFTER medical_history',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. patient_clinical_history — immutable audit of clinical-summary changes
CREATE TABLE IF NOT EXISTS patient_clinical_history (
  id                         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id                 BIGINT UNSIGNED NOT NULL,
  version                    INT UNSIGNED    NOT NULL,
  previous_allergies         VARCHAR(500)    NULL,
  previous_existing_conditions VARCHAR(1000) NULL,
  previous_medical_history   VARCHAR(2000)   NULL,
  new_allergies              VARCHAR(500)    NULL,
  new_existing_conditions    VARCHAR(1000)  NULL,
  new_medical_history        VARCHAR(2000)  NULL,
  changed_fields             JSON            NOT NULL,
  changed_by_user_id         BIGINT UNSIGNED NULL,
  changed_by_role            ENUM('admin', 'doctor') NOT NULL,
  doctor_id                  BIGINT UNSIGNED NULL,
  change_source              VARCHAR(40)     NOT NULL DEFAULT 'clinical_summary',
  changed_at                 TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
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
