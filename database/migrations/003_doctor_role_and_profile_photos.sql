-- 003_doctor_role_and_profile_photos.sql
-- Non-destructive, idempotent migration:
--   * adds the Doctor role to users.role
--   * adds users.doctor_id (+ unique key + FK to doctors)
--   * adds users.photo_path and patients.photo_path
-- Existing rows and accounts are untouched.

SET @db := DATABASE();

-- 1. users.role ENUM includes 'doctor'
SET @needs_role := (
  SELECT COUNT(*) = 0 OR MAX(COLUMN_TYPE) NOT LIKE '%doctor%'
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
);
SET @sql := IF(@needs_role,
  "ALTER TABLE users MODIFY COLUMN role ENUM('admin', 'staff', 'doctor') NOT NULL DEFAULT 'staff'",
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. users.photo_path
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'photo_path') = 0,
  'ALTER TABLE users ADD COLUMN photo_path VARCHAR(255) NULL AFTER status',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. users.doctor_id
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'doctor_id') = 0,
  'ALTER TABLE users ADD COLUMN doctor_id BIGINT UNSIGNED NULL AFTER photo_path',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. unique index on users.doctor_id (one account per doctor record)
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND INDEX_NAME = 'uq_users_doctor_id') = 0,
  'ALTER TABLE users ADD UNIQUE KEY uq_users_doctor_id (doctor_id)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. foreign key users.doctor_id -> doctors.id
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'fk_users_doctor') = 0,
  'ALTER TABLE users ADD CONSTRAINT fk_users_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE SET NULL ON UPDATE CASCADE',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 6. patients.photo_path
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'patients' AND COLUMN_NAME = 'photo_path') = 0,
  'ALTER TABLE patients ADD COLUMN photo_path VARCHAR(255) NULL AFTER emergency_contact_phone',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
