-- 005_seed_demo_doctor_account.sql
-- Non-destructive, idempotent: adds the documented development-only Doctor
-- demo login, linked 1:1 to seeded doctor DOC-1001. Skips silently if that
-- doctor already has a linked account, the email is already in use, or the
-- doctor record is missing/archived. Existing accounts are never modified.

INSERT INTO users (
  full_name, email, password_hash, role, status, doctor_id,
  approved_by, approved_at, token_version, last_login_at, created_at, updated_at
)
SELECT
  d.full_name,
  'aisha.rahman@medora.health',
  '$2a$10$KbU7EWXNB3G/L5hq6eXebejNU3j1tJ.IDRfXpmb/3e7WN7CNlgR4i',
  'doctor',
  'active',
  d.id,
  (SELECT u.id FROM users u WHERE u.role = 'admin' AND u.status = 'active' ORDER BY u.id LIMIT 1),
  DATE_SUB(NOW(), INTERVAL 75 DAY),
  0,
  DATE_SUB(NOW(), INTERVAL 15 MINUTE),
  DATE_SUB(NOW(), INTERVAL 86 DAY),
  DATE_SUB(NOW(), INTERVAL 15 MINUTE)
FROM doctors d
WHERE d.doctor_code = 'DOC-1001'
  AND d.is_archived = 0
  AND NOT EXISTS (
    SELECT 1 FROM users u WHERE u.doctor_id = d.id OR u.email = 'aisha.rahman@medora.health'
  )
LIMIT 1;
