-- 007_notification_patient_context.sql
-- Non-destructive, idempotent migration:
--   * records the original patient context for each notification so Doctor
--     notification visibility can verify the original patient remains within
--     the doctor's current authorized care relationships, even if an
--     appointment/operation is later reassigned to another patient.
-- Existing notifications are preserved with patient_id NULL and are treated
-- as unverified historical notification context for Doctor accounts only;
-- administrator/staff notifications are unaffected.

SET @db := DATABASE();

-- 1. notifications.patient_id
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'patient_id') = 0,
  'ALTER TABLE notifications ADD COLUMN patient_id BIGINT UNSIGNED NULL AFTER resource_id',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. index for patient-scoped notification visibility checks
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND INDEX_NAME = 'idx_notifications_patient') = 0,
  'ALTER TABLE notifications ADD INDEX idx_notifications_patient (patient_id)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. foreign key notifications.patient_id -> patients.id
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND CONSTRAINT_NAME = 'fk_notifications_patient') = 0,
  'ALTER TABLE notifications ADD CONSTRAINT fk_notifications_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE SET NULL ON UPDATE CASCADE',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
