-- 002_seed_demo_doctor_photos.sql
-- Assigns the bundled fictional demonstration portraits to the seeded demo
-- doctors where no photo has been set yet. Non-destructive and idempotent:
-- existing custom photos are never overwritten.

UPDATE doctors
SET photo_path = CASE doctor_code
  WHEN 'DOC-1001' THEN '/uploads/doctors/demo-DOC-1001.png'
  WHEN 'DOC-1002' THEN '/uploads/doctors/demo-DOC-1002.png'
  WHEN 'DOC-1003' THEN '/uploads/doctors/demo-DOC-1003.png'
  WHEN 'DOC-1004' THEN '/uploads/doctors/demo-DOC-1004.png'
  WHEN 'DOC-1005' THEN '/uploads/doctors/demo-DOC-1005.png'
  WHEN 'DOC-1006' THEN '/uploads/doctors/demo-DOC-1006.png'
  WHEN 'DOC-1007' THEN '/uploads/doctors/demo-DOC-1007.png'
  WHEN 'DOC-1008' THEN '/uploads/doctors/demo-DOC-1008.png'
  WHEN 'DOC-1009' THEN '/uploads/doctors/demo-DOC-1009.png'
  WHEN 'DOC-1010' THEN '/uploads/doctors/demo-DOC-1010.png'
  WHEN 'DOC-1011' THEN '/uploads/doctors/demo-DOC-1011.png'
  ELSE photo_path
END
WHERE doctor_code IN (
  'DOC-1001', 'DOC-1002', 'DOC-1003', 'DOC-1004', 'DOC-1005', 'DOC-1006',
  'DOC-1007', 'DOC-1008', 'DOC-1009', 'DOC-1010', 'DOC-1011'
)
  AND photo_path IS NULL;
