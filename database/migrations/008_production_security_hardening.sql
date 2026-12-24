-- 008_production_security_hardening.sql
-- Non-destructive, idempotent production security migration:
--   * temporary-password enforcement on users
--   * TOTP MFA state, encrypted secret columns and replay protection
--   * single-use recovery code hashes
--   * single-use password reset token hashes
--   * short-lived, replay-protected authentication challenges
-- Existing users default to no forced password change and MFA disabled, so
-- existing accounts continue to work without a forced migration reset.

SET @db := DATABASE();

-- 1. users.must_change_password
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'must_change_password') = 0,
  'ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER token_version',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. users.mfa_enabled
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_enabled') = 0,
  'ALTER TABLE users ADD COLUMN mfa_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER must_change_password',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. users.mfa_secret_encrypted
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_secret_encrypted') = 0,
  'ALTER TABLE users ADD COLUMN mfa_secret_encrypted TEXT NULL AFTER mfa_enabled',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. users.mfa_pending_secret_encrypted
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_pending_secret_encrypted') = 0,
  'ALTER TABLE users ADD COLUMN mfa_pending_secret_encrypted TEXT NULL AFTER mfa_secret_encrypted',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. users.mfa_pending_created_at
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_pending_created_at') = 0,
  'ALTER TABLE users ADD COLUMN mfa_pending_created_at DATETIME NULL AFTER mfa_pending_secret_encrypted',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 6. users.mfa_enrolled_at
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_enrolled_at') = 0,
  'ALTER TABLE users ADD COLUMN mfa_enrolled_at DATETIME NULL AFTER mfa_pending_created_at',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 7. users.mfa_last_used_step (TOTP replay protection)
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_last_used_step') = 0,
  'ALTER TABLE users ADD COLUMN mfa_last_used_step BIGINT UNSIGNED NULL AFTER mfa_enrolled_at',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 8. auth_challenges — short-lived restricted pre-authentication challenges
CREATE TABLE IF NOT EXISTS auth_challenges (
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

-- 9. user_mfa_recovery_codes — hashed single-use recovery codes
CREATE TABLE IF NOT EXISTS user_mfa_recovery_codes (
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

-- 10. password_reset_tokens — hashed single-use email reset tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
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
