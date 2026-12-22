-- 001_add_doctor_photo.sql
-- Non-destructive migration: adds doctors.photo_path only when the column is missing.
-- Existing rows and data are untouched.

SET @photo_col_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'doctors'
    AND COLUMN_NAME = 'photo_path'
);

SET @photo_sql := IF(
  @photo_col_exists = 0,
  'ALTER TABLE doctors ADD COLUMN photo_path VARCHAR(255) NULL AFTER qualifications',
  'DO 0'
);

PREPARE photo_stmt FROM @photo_sql;
EXECUTE photo_stmt;
DEALLOCATE PREPARE photo_stmt;
