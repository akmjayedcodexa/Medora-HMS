-- 009_email_change_verification.sql
-- Non-destructive, idempotent migration:
--   * adds hashed, expiring, single-use email-change verification tokens
--   * preserves all existing users, doctors and relationships
-- Existing accounts keep their current email addresses until a verified change completes.

SET @db := DATABASE();

CREATE TABLE IF NOT EXISTS email_change_tokens (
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
