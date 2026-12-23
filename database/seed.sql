-- =====================================================================
-- Medora HMS — Development demonstration data (100% fictional)
-- Apply with:  mysql -u root -p medora_hms < database/seed.sql
--
-- All dates are relative to CURDATE()/NOW() so the live demonstration
-- always has "today" appointments, upcoming operations and recent revenue.
-- Demo accounts (DEVELOPMENT ONLY):
--   admin@medora.health / Admin@12345       (system administrator)
--   staff@medora.health / Staff@12345       (hospital staff)
--   aisha.rahman@medora.health / Doctor@12345 (doctor, linked to DOC-1001)
-- Pending demo registration: priya.raman@medora.health / Demo@12345
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE notifications;
TRUNCATE TABLE revoked_tokens;
TRUNCATE TABLE activity_logs;
TRUNCATE TABLE invoice_payments;
TRUNCATE TABLE invoice_items;
TRUNCATE TABLE invoices;
TRUNCATE TABLE operations;
TRUNCATE TABLE admissions;
TRUNCATE TABLE appointments;
TRUNCATE TABLE cabins;
TRUNCATE TABLE patients;
TRUNCATE TABLE doctors;
TRUNCATE TABLE departments;
TRUNCATE TABLE users;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- Users (bcrypt hashes for the documented demo passwords only)
-- ---------------------------------------------------------------------
INSERT INTO users (id, full_name, email, password_hash, role, status, token_version, approved_by, approved_at, last_login_at, created_at, updated_at) VALUES
(1, 'Eleanor Whitfield', 'admin@medora.health', '$2a$10$fpaN9i6doa/Obot1ov4mOOHLMYfHYfcGFN5rP/XIkLBabVSGSiBrq', 'admin', 'active', 0, NULL, DATE_SUB(NOW(), INTERVAL 90 DAY), DATE_SUB(NOW(), INTERVAL 2 HOUR), DATE_SUB(NOW(), INTERVAL 95 DAY), DATE_SUB(NOW(), INTERVAL 2 HOUR)),
(2, 'Marcus Chen', 'staff@medora.health', '$2a$10$kat40FpYhMl74Cq8ba1BT.zQGw5sHz/H9VHMFrzkL.02OzpL2pU1y', 'staff', 'active', 0, NULL, DATE_SUB(NOW(), INTERVAL 80 DAY), DATE_SUB(NOW(), INTERVAL 35 MINUTE), DATE_SUB(NOW(), INTERVAL 85 DAY), DATE_SUB(NOW(), INTERVAL 35 MINUTE)),
(3, 'Priya Raman', 'priya.raman@medora.health', '$2a$10$HV5.7FhvRkXUDBfqSyHeTO.OJl6IDslouFIa4alPNaGM8iqAZgzC.', 'staff', 'pending', 0, NULL, NULL, NULL, DATE_SUB(NOW(), INTERVAL 4 HOUR), DATE_SUB(NOW(), INTERVAL 4 HOUR)),
(4, 'Daniel Okafor', 'daniel.okafor@medora.health', '$2a$10$HV5.7FhvRkXUDBfqSyHeTO.OJl6IDslouFIa4alPNaGM8iqAZgzC.', 'staff', 'pending', 0, NULL, NULL, NULL, DATE_SUB(NOW(), INTERVAL 2 HOUR), DATE_SUB(NOW(), INTERVAL 2 HOUR)),
(5, 'Sofia Alvarez', 'sofia.alvarez@medora.health', '$2a$10$HV5.7FhvRkXUDBfqSyHeTO.OJl6IDslouFIa4alPNaGM8iqAZgzC.', 'staff', 'blocked', 1, NULL, DATE_SUB(NOW(), INTERVAL 40 DAY), DATE_SUB(NOW(), INTERVAL 12 DAY), DATE_SUB(NOW(), INTERVAL 45 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
(6, 'Ethan Park', 'ethan.park@medora.health', '$2a$10$HV5.7FhvRkXUDBfqSyHeTO.OJl6IDslouFIa4alPNaGM8iqAZgzC.', 'staff', 'rejected', 0, NULL, NULL, NULL, DATE_SUB(NOW(), INTERVAL 30 DAY), DATE_SUB(NOW(), INTERVAL 29 DAY));
UPDATE users SET approved_by = 1 WHERE id IN (1, 2, 5);

-- ---------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------
INSERT INTO departments (id, name, code, description, location, phone, created_at, updated_at) VALUES
(1, 'Cardiology', 'CARD', 'Comprehensive heart and vascular care, from diagnostic imaging to interventional procedures and rhythm management.', 'Building A · Level 3', '+86 25 5550 1101', DATE_SUB(NOW(), INTERVAL 300 DAY), DATE_SUB(NOW(), INTERVAL 300 DAY)),
(2, 'Neurology', 'NEUR', 'Evaluation and treatment of stroke, migraine, epilepsy, movement disorders and other neurological conditions.', 'Building A · Level 4', '+86 25 5550 1102', DATE_SUB(NOW(), INTERVAL 300 DAY), DATE_SUB(NOW(), INTERVAL 300 DAY)),
(3, 'Orthopedics', 'ORTH', 'Musculoskeletal surgery, sports medicine, fracture care, joint replacement and rehabilitation planning.', 'Building B · Level 2', '+86 25 5550 1103', DATE_SUB(NOW(), INTERVAL 300 DAY), DATE_SUB(NOW(), INTERVAL 300 DAY)),
(4, 'Pediatrics', 'PEDI', 'Family-centred care for infants, children and adolescents, including paediatric cardiology and general paediatrics.', 'Building B · Level 1', '+86 25 5550 1104', DATE_SUB(NOW(), INTERVAL 300 DAY), DATE_SUB(NOW(), INTERVAL 300 DAY)),
(5, 'General Medicine', 'GENM', 'Adult primary and internal medicine, chronic disease management, geriatric assessment and preventive care.', 'Building A · Level 1', '+86 25 5550 1105', DATE_SUB(NOW(), INTERVAL 300 DAY), DATE_SUB(NOW(), INTERVAL 300 DAY)),
(6, 'Emergency & Critical Care', 'EMER', '24-hour emergency assessment and intensive care for critically unwell medical and surgical patients.', 'Building C · Ground Floor', '+86 25 5550 1106', DATE_SUB(NOW(), INTERVAL 300 DAY), DATE_SUB(NOW(), INTERVAL 300 DAY));

-- ---------------------------------------------------------------------
-- Doctors (one archived, one on leave and one unavailable for filter demos)
-- ---------------------------------------------------------------------
INSERT INTO doctors (id, doctor_code, full_name, license_number, department_id, specialization, qualifications, photo_path, email, phone, availability_status, joined_date, is_archived, archived_at, created_at, updated_at) VALUES
(1, 'DOC-1001', 'Aisha Rahman', 'LIC-CARD-1001', 1, 'Interventional Cardiology', 'MBBS, MD (Cardiology), FACC', '/uploads/doctors/demo-DOC-1001.png', 'aisha.rahman@medora.health', '+86 25 5550 2101', 'available', '2018-03-12', 0, NULL, DATE_SUB(NOW(), INTERVAL 280 DAY), DATE_SUB(NOW(), INTERVAL 280 DAY)),
(2, 'DOC-1002', 'Liam O''Connor', 'LIC-CARD-1002', 1, 'Electrophysiology', 'MBBS, MD, DM (Cardiology)', '/uploads/doctors/demo-DOC-1002.png', 'liam.oconnor@medora.health', '+86 25 5550 2102', 'available', '2020-07-01', 0, NULL, DATE_SUB(NOW(), INTERVAL 260 DAY), DATE_SUB(NOW(), INTERVAL 260 DAY)),
(3, 'DOC-1003', 'Mei-Ling Zhou', 'LIC-NEUR-1003', 2, 'Stroke Medicine', 'MBBS, MD (Neurology)', '/uploads/doctors/demo-DOC-1003.png', 'meiling.zhou@medora.health', '+86 25 5550 2103', 'available', '2017-09-18', 0, NULL, DATE_SUB(NOW(), INTERVAL 250 DAY), DATE_SUB(NOW(), INTERVAL 250 DAY)),
(4, 'DOC-1004', 'Arjun Mehta', 'LIC-ORTH-1004', 3, 'Orthopedic Surgery', 'MBBS, MS (Orthopaedics)', '/uploads/doctors/demo-DOC-1004.png', 'arjun.mehta@medora.health', '+86 25 5550 2104', 'available', '2016-01-25', 0, NULL, DATE_SUB(NOW(), INTERVAL 240 DAY), DATE_SUB(NOW(), INTERVAL 240 DAY)),
(5, 'DOC-1005', 'Hannah Brooks', 'LIC-ORTH-1005', 3, 'Sports Medicine', 'MBBS, MS (Ortho), Fellowship in Sports Medicine', '/uploads/doctors/demo-DOC-1005.png', 'hannah.brooks@medora.health', '+86 25 5550 2105', 'on_leave', '2021-04-05', 0, NULL, DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(6, 'DOC-1006', 'Sofia Lindqvist', 'LIC-PEDI-1006', 4, 'Pediatric Cardiology', 'MBBS, MD (Pediatrics)', '/uploads/doctors/demo-DOC-1006.png', 'sofia.lindqvist@medora.health', '+86 25 5550 2106', 'available', '2019-11-11', 0, NULL, DATE_SUB(NOW(), INTERVAL 190 DAY), DATE_SUB(NOW(), INTERVAL 190 DAY)),
(7, 'DOC-1007', 'Tariq Hassan', 'LIC-PEDI-1007', 4, 'General Pediatrics', 'MBBS, DCH, MD (Pediatrics)', '/uploads/doctors/demo-DOC-1007.png', 'tariq.hassan@medora.health', '+86 25 5550 2107', 'available', '2022-02-14', 0, NULL, DATE_SUB(NOW(), INTERVAL 150 DAY), DATE_SUB(NOW(), INTERVAL 150 DAY)),
(8, 'DOC-1008', 'Clara Bennett', 'LIC-GENM-1008', 5, 'Internal Medicine', 'MBBS, MD (Internal Medicine)', '/uploads/doctors/demo-DOC-1008.png', 'clara.bennett@medora.health', '+86 25 5550 2108', 'available', '2015-06-30', 0, NULL, DATE_SUB(NOW(), INTERVAL 290 DAY), DATE_SUB(NOW(), INTERVAL 290 DAY)),
(9, 'DOC-1009', 'Kenji Watanabe', 'LIC-EMER-1009', 6, 'Critical Care Medicine', 'MBBS, MD (Anaesthesiology), EDIC', '/uploads/doctors/demo-DOC-1009.png', 'kenji.watanabe@medora.health', '+86 25 5550 2109', 'available', '2018-08-20', 0, NULL, DATE_SUB(NOW(), INTERVAL 220 DAY), DATE_SUB(NOW(), INTERVAL 220 DAY)),
(10, 'DOC-1010', 'Ngozi Adeyemi', 'LIC-GENM-1010', 5, 'Geriatric Medicine', 'MBBS, MRCP (UK)', '/uploads/doctors/demo-DOC-1010.png', 'ngozi.adeyemi@medora.health', '+86 25 5550 2110', 'unavailable', '2014-03-03', 0, NULL, DATE_SUB(NOW(), INTERVAL 310 DAY), DATE_SUB(NOW(), INTERVAL 20 DAY)),
(11, 'DOC-1011', 'Oliver Grant', 'LIC-GENM-1011', 5, 'Internal Medicine', 'MBBS, MD (Internal Medicine)', '/uploads/doctors/demo-DOC-1011.png', 'oliver.grant@medora.health', '+86 25 5550 2111', 'unavailable', '2016-04-04', 1, DATE_SUB(NOW(), INTERVAL 10 DAY), DATE_SUB(NOW(), INTERVAL 280 DAY), DATE_SUB(NOW(), INTERVAL 10 DAY));

-- ---------------------------------------------------------------------
-- Demo Doctor user account (1:1 link to clinical doctor DOC-1001)
-- ---------------------------------------------------------------------
INSERT INTO users (id, full_name, email, password_hash, role, status, doctor_id, approved_by, approved_at, token_version, last_login_at, created_at, updated_at) VALUES
(7, 'Aisha Rahman', 'aisha.rahman@medora.health', '$2a$10$KbU7EWXNB3G/L5hq6eXebejNU3j1tJ.IDRfXpmb/3e7WN7CNlgR4i', 'doctor', 'active', 1, 1, DATE_SUB(NOW(), INTERVAL 75 DAY), 0, DATE_SUB(NOW(), INTERVAL 15 MINUTE), DATE_SUB(NOW(), INTERVAL 86 DAY), DATE_SUB(NOW(), INTERVAL 15 MINUTE));

-- ---------------------------------------------------------------------
-- Patients (18 fictional records; 6 currently admitted via seed admissions)
-- ---------------------------------------------------------------------
INSERT INTO patients (id, patient_code, full_name, date_of_birth, gender, phone, email, address, blood_group, emergency_contact_name, emergency_contact_phone, status, archived_at, created_by, created_at, updated_at) VALUES
(1, 'PT-2026-0001', 'Maya Thompson', '1989-04-16', 'female', '+86 138 0000 0101', 'maya.thompson@example.com', '18 Xuanwu Lane, Xuanwu District, Nanjing', 'O+', 'Daniel Thompson', '+86 138 0000 0102', 'active', NULL, 2, DATE_SUB(NOW(), INTERVAL 82 DAY), DATE_SUB(NOW(), INTERVAL 82 DAY)),
(2, 'PT-2026-0002', 'Chen Wei', '1968-11-02', 'male', '+86 138 0000 0201', 'chen.wei@example.com', '42 Qinhuai Road, Qinhuai District, Nanjing', 'A+', 'Li Na', '+86 138 0000 0202', 'discharged', NULL, 2, DATE_SUB(NOW(), INTERVAL 78 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY)),
(3, 'PT-2026-0003', 'Fatima Al-Sayed', '1957-06-21', 'female', '+86 138 0000 0301', 'fatima.alsayed@example.com', '7 Gulou Garden Court, Gulou District, Nanjing', 'B+', 'Yusuf Al-Sayed', '+86 138 0000 0302', 'admitted', NULL, 1, DATE_SUB(NOW(), INTERVAL 72 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
(4, 'PT-2026-0004', 'Lucas Ferreira', '1992-01-30', 'male', '+86 138 0000 0401', 'lucas.ferreira@example.com', '55 Jianye Avenue, Jianye District, Nanjing', 'O-', 'Beatriz Ferreira', '+86 138 0000 0402', 'discharged', NULL, 2, DATE_SUB(NOW(), INTERVAL 67 DAY), DATE_SUB(NOW(), INTERVAL 17 DAY)),
(5, 'PT-2026-0005', 'Aiko Tanaka', '1975-09-14', 'female', '+86 138 0000 0501', 'aiko.tanaka@example.com', '3 Xuanwu Lake View, Xuanwu District, Nanjing', 'A-', 'Kenji Tanaka', '+86 138 0000 0502', 'admitted', NULL, 1, DATE_SUB(NOW(), INTERVAL 62 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(6, 'PT-2026-0006', 'Samuel Osei', '1984-07-08', 'male', '+86 138 0000 0601', 'samuel.osei@example.com', '91 Pukou Park Road, Pukou District, Nanjing', 'B-', 'Akosua Osei', '+86 138 0000 0602', 'active', NULL, 2, DATE_SUB(NOW(), INTERVAL 56 DAY), DATE_SUB(NOW(), INTERVAL 56 DAY)),
(7, 'PT-2026-0007', 'Isabella Rossi', '1962-03-27', 'female', '+86 138 0000 0701', 'isabella.rossi@example.com', '12 Yuhuatai Terrace, Yuhuatai District, Nanjing', 'AB+', 'Marco Rossi', '+86 138 0000 0702', 'discharged', NULL, 2, DATE_SUB(NOW(), INTERVAL 50 DAY), DATE_SUB(NOW(), INTERVAL 31 DAY)),
(8, 'PT-2026-0008', 'Rahul Kapoor', '1990-12-05', 'male', '+86 138 0000 0801', 'rahul.kapoor@example.com', '29 Jiangning Science Park, Jiangning District, Nanjing', 'O+', 'Anika Kapoor', '+86 138 0000 0802', 'admitted', NULL, 1, DATE_SUB(NOW(), INTERVAL 44 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(9, 'PT-2026-0009', 'Emily Carter', '1996-05-19', 'female', '+86 138 0000 0901', 'emily.carter@example.com', '6 Qinhuai Riverside, Qinhuai District, Nanjing', 'A+', 'James Carter', '+86 138 0000 0902', 'active', NULL, 2, DATE_SUB(NOW(), INTERVAL 38 DAY), DATE_SUB(NOW(), INTERVAL 38 DAY)),
(10, 'PT-2026-0010', 'Mateo Garcia', '1954-10-11', 'male', '+86 138 0000 1001', 'mateo.garcia@example.com', '74 Gulou Square, Gulou District, Nanjing', 'B+', 'Lucia Garcia', '+86 138 0000 1002', 'discharged', NULL, 1, DATE_SUB(NOW(), INTERVAL 53 DAY), DATE_SUB(NOW(), INTERVAL 44 DAY)),
(11, 'PT-2026-0011', 'Zainab Hussain', '1979-02-23', 'female', '+86 138 0000 1101', 'zainab.hussain@example.com', '31 Jianye Garden, Jianye District, Nanjing', 'O+', 'Imran Hussain', '+86 138 0000 1102', 'admitted', NULL, 2, DATE_SUB(NOW(), INTERVAL 20 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
(12, 'PT-2026-0012', 'Noah Williams', '2000-08-17', 'male', '+86 138 0000 1201', 'noah.williams@example.com', '8 Xianlin College Town, Qixia District, Nanjing', 'A-', 'Sarah Williams', '+86 138 0000 1202', 'active', NULL, 2, DATE_SUB(NOW(), INTERVAL 13 DAY), DATE_SUB(NOW(), INTERVAL 13 DAY)),
(13, 'PT-2026-0013', 'Chloe Dubois', '2014-11-29', 'female', '+86 138 0000 1301', 'chloe.dubois@example.com', '15 Lakeview Villas, Xuanwu District, Nanjing', 'AB-', 'Camille Dubois', '+86 138 0000 1302', 'discharged', NULL, 2, DATE_SUB(NOW(), INTERVAL 65 DAY), DATE_SUB(NOW(), INTERVAL 57 DAY)),
(14, 'PT-2026-0014', 'Ibrahim Diallo', '1981-06-02', 'male', '+86 138 0000 1401', 'ibrahim.diallo@example.com', '60 Hexi Business District, Jianye District, Nanjing', 'B+', 'Aminata Diallo', '+86 138 0000 1402', 'admitted', NULL, 1, DATE_SUB(NOW(), INTERVAL 24 DAY), DATE_SUB(NOW(), INTERVAL 12 HOUR)),
(15, 'PT-2026-0015', 'Grace Kim', '1987-09-09', 'female', '+86 138 0000 1501', 'grace.kim@example.com', '21 Yuhuatai Software Park, Yuhuatai District, Nanjing', 'O+', 'Paul Kim', '+86 138 0000 1502', 'active', NULL, 2, DATE_SUB(NOW(), INTERVAL 16 DAY), DATE_SUB(NOW(), INTERVAL 16 DAY)),
(16, 'PT-2026-0016', 'Omar Farouk', '2017-02-11', 'male', '+86 138 0000 1601', 'omar.farouk@example.com', '5 Pukou Family Court, Pukou District, Nanjing', 'A+', 'Layla Farouk', '+86 138 0000 1602', 'admitted', NULL, 2, DATE_SUB(NOW(), INTERVAL 9 DAY), DATE_SUB(NOW(), INTERVAL 10 HOUR)),
(17, 'PT-2026-0017', 'Elena Petrova', '1971-12-19', 'female', '+86 138 0000 1701', 'elena.petrova@example.com', '48 Xuanwu Park Side, Xuanwu District, Nanjing', 'AB+', 'Mikhail Petrov', '+86 138 0000 1702', 'discharged', NULL, 2, DATE_SUB(NOW(), INTERVAL 80 DAY), DATE_SUB(NOW(), INTERVAL 71 DAY)),
(18, 'PT-2026-0018', 'David Nguyen', '1965-08-25', 'male', '+86 138 0000 1801', 'david.nguyen@example.com', '102 Qinhuai Garden, Qinhuai District, Nanjing', 'B-', 'Linh Nguyen', '+86 138 0000 1802', 'active', NULL, 2, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY));

-- ---------------------------------------------------------------------
-- Cabins (floors 1–3; 6 occupied, 10 available, 2 maintenance)
-- ---------------------------------------------------------------------
INSERT INTO cabins (id, cabin_number, floor, cabin_type, daily_rate, status, notes, created_at, updated_at) VALUES
(1, 'CAB-101', 1, 'general', 450.00, 'available', 'Garden-facing room', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 71 DAY)),
(2, 'CAB-102', 1, 'general', 450.00, 'occupied', NULL, DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 12 HOUR)),
(3, 'CAB-103', 1, 'general', 450.00, 'occupied', NULL, DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(4, 'CAB-104', 1, 'general', 450.00, 'available', 'Near nurses'' station', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 17 DAY)),
(5, 'CAB-105', 1, 'general', 420.00, 'maintenance', 'Plumbing inspection scheduled', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),
(6, 'CAB-106', 1, 'general', 450.00, 'available', NULL, DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 200 DAY)),
(7, 'CAB-201', 2, 'vip', 1200.00, 'occupied', 'Private suite with companion sofa bed', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(8, 'CAB-202', 2, 'vip', 1200.00, 'available', NULL, DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 200 DAY)),
(9, 'CAB-203', 2, 'vip', 1350.00, 'available', 'Corner suite with separate lounge', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 57 DAY)),
(10, 'CAB-204', 2, 'general', 480.00, 'available', 'Renovated room', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 44 DAY)),
(11, 'CAB-205', 2, 'general', 480.00, 'occupied', NULL, DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
(12, 'CAB-206', 2, 'general', 480.00, 'occupied', 'Paediatric-friendly room', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 10 HOUR)),
(13, 'CAB-301', 3, 'icu', 2200.00, 'occupied', 'Central monitoring', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
(14, 'CAB-302', 3, 'icu', 2200.00, 'available', 'Central monitoring', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 8 DAY)),
(15, 'CAB-303', 3, 'icu', 2400.00, 'available', 'Isolation-capable ICU room', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 31 DAY)),
(16, 'CAB-304', 3, 'icu', 2200.00, 'maintenance', 'Ventilator calibration in progress', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(17, 'CAB-305', 3, 'vip', 1500.00, 'available', 'Executive suite', DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 200 DAY)),
(18, 'CAB-306', 3, 'vip', 1400.00, 'available', NULL, DATE_SUB(NOW(), INTERVAL 200 DAY), DATE_SUB(NOW(), INTERVAL 200 DAY));

-- ---------------------------------------------------------------------
-- Admissions (IDs 1–6 active stays, IDs 7–12 discharged stays for billing)
-- ---------------------------------------------------------------------
INSERT INTO admissions (id, admission_code, patient_id, cabin_id, doctor_id, admitted_at, expected_discharge_date, discharged_at, status, admission_reason, notes, discharge_notes, created_by, created_at, updated_at) VALUES
(1, 'ADM-2026-0001', 3, 13, 9, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_ADD(CURDATE(), INTERVAL 3 DAY), NULL, 'admitted', 'Post-operative intensive monitoring following cardiac bypass', 'Telemetry and hourly urine output monitoring.', NULL, 1, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
(2, 'ADM-2026-0002', 5, 7, 1, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_ADD(CURDATE(), INTERVAL 2 DAY), NULL, 'admitted', 'Observation after cardiac catheterization', 'Access site checked every 4 hours.', NULL, 1, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(3, 'ADM-2026-0003', 8, 3, 4, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(CURDATE(), INTERVAL 3 DAY), NULL, 'admitted', 'Post-fracture traction and pain management', 'Awaiting theatre slot for definitive fixation.', NULL, 2, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(4, 'ADM-2026-0004', 11, 11, 8, DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_ADD(CURDATE(), INTERVAL 1 DAY), NULL, 'admitted', 'Community-acquired pneumonia', 'Responding to intravenous antibiotics.', NULL, 1, DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
(5, 'ADM-2026-0005', 14, 2, 3, DATE_SUB(NOW(), INTERVAL 12 HOUR), DATE_ADD(CURDATE(), INTERVAL 4 DAY), NULL, 'admitted', 'Transient ischaemic attack observation', 'Carotid Doppler and stroke work-up underway.', NULL, 2, DATE_SUB(NOW(), INTERVAL 12 HOUR), DATE_SUB(NOW(), INTERVAL 12 HOUR)),
(6, 'ADM-2026-0006', 16, 12, 7, DATE_SUB(NOW(), INTERVAL 10 HOUR), DATE_ADD(CURDATE(), INTERVAL 2 DAY), NULL, 'admitted', 'Acute asthma exacerbation', 'Nebulisers and pulse oximetry monitoring.', NULL, 2, DATE_SUB(NOW(), INTERVAL 10 HOUR), DATE_SUB(NOW(), INTERVAL 10 HOUR)),
(7, 'ADM-2026-0007', 2, 14, 1, DATE_SUB(NOW(), INTERVAL 12 DAY), DATE_SUB(CURDATE(), INTERVAL 9 DAY), DATE_SUB(NOW(), INTERVAL 8 DAY), 'discharged', 'Acute coronary syndrome', 'Admitted via emergency department.', 'Stabilised after percutaneous coronary intervention. Discharged with dual antiplatelet therapy and cardiology follow-up.', 2, DATE_SUB(NOW(), INTERVAL 12 DAY), DATE_SUB(NOW(), INTERVAL 8 DAY)),
(8, 'ADM-2026-0008', 4, 4, 4, DATE_SUB(NOW(), INTERVAL 20 DAY), DATE_SUB(CURDATE(), INTERVAL 18 DAY), DATE_SUB(NOW(), INTERVAL 17 DAY), 'discharged', 'Anterior cruciate ligament rupture — surgical repair', 'Pre-operative physiotherapy assessment completed.', 'Uneventful recovery. Weight-bearing as tolerated with crutches and outpatient physiotherapy.', 2, DATE_SUB(NOW(), INTERVAL 20 DAY), DATE_SUB(NOW(), INTERVAL 17 DAY)),
(9, 'ADM-2026-0009', 7, 15, 9, DATE_SUB(NOW(), INTERVAL 35 DAY), DATE_SUB(CURDATE(), INTERVAL 32 DAY), DATE_SUB(NOW(), INTERVAL 31 DAY), 'discharged', 'Severe respiratory distress', 'Required high-flow nasal oxygen for 48 hours.', 'Weaned to room air. Family educated on inhaler technique and warning signs.', 2, DATE_SUB(NOW(), INTERVAL 35 DAY), DATE_SUB(NOW(), INTERVAL 31 DAY)),
(10, 'ADM-2026-0010', 10, 10, 8, DATE_SUB(NOW(), INTERVAL 48 DAY), DATE_SUB(CURDATE(), INTERVAL 45 DAY), DATE_SUB(NOW(), INTERVAL 44 DAY), 'discharged', 'Hypertensive crisis', 'Blood pressure controlled with intravenous therapy.', 'Discharged with home blood-pressure diary and general medicine follow-up.', 1, DATE_SUB(NOW(), INTERVAL 48 DAY), DATE_SUB(NOW(), INTERVAL 44 DAY)),
(11, 'ADM-2026-0011', 13, 9, 6, DATE_SUB(NOW(), INTERVAL 60 DAY), DATE_SUB(CURDATE(), INTERVAL 58 DAY), DATE_SUB(NOW(), INTERVAL 57 DAY), 'discharged', 'Pericarditis evaluation', 'Paediatric cardiology review and serial inflammatory markers.', 'Symptoms resolved. Discharged with anti-inflammatory course and activity restriction advice.', 2, DATE_SUB(NOW(), INTERVAL 60 DAY), DATE_SUB(NOW(), INTERVAL 57 DAY)),
(12, 'ADM-2026-0012', 17, 1, 3, DATE_SUB(NOW(), INTERVAL 75 DAY), DATE_SUB(CURDATE(), INTERVAL 72 DAY), DATE_SUB(NOW(), INTERVAL 71 DAY), 'discharged', 'Migraine with aura — inpatient observation', 'Neurological observations stable overnight.', 'Pain-free at discharge. Preventive therapy initiated and neurology follow-up arranged.', 2, DATE_SUB(NOW(), INTERVAL 75 DAY), DATE_SUB(NOW(), INTERVAL 71 DAY));

-- ---------------------------------------------------------------------
-- Operations (5 completed, 3 scheduled, 1 cancelled)
-- ---------------------------------------------------------------------
INSERT INTO operations (id, operation_code, patient_id, doctor_id, operation_name, operation_date, start_time, end_time, cost, status, notes, created_by, created_at, updated_at) VALUES
(1, 'OP-2026-0001', 2, 1, 'Coronary angioplasty with stent', DATE_SUB(CURDATE(), INTERVAL 10 DAY), '09:00:00', '10:30:00', 18500.00, 'completed', 'Drug-eluting stent placed in the left anterior descending artery.', 2, DATE_SUB(NOW(), INTERVAL 11 DAY), DATE_SUB(NOW(), INTERVAL 10 DAY)),
(2, 'OP-2026-0002', 4, 4, 'Arthroscopic ACL reconstruction', DATE_SUB(CURDATE(), INTERVAL 18 DAY), '08:30:00', '10:00:00', 6200.00, 'completed', 'Hamstring autograft; procedure uncomplicated.', 2, DATE_SUB(NOW(), INTERVAL 19 DAY), DATE_SUB(NOW(), INTERVAL 18 DAY)),
(3, 'OP-2026-0003', 7, 9, 'Bronchoscopy with lavage', DATE_SUB(CURDATE(), INTERVAL 33 DAY), '11:00:00', '12:00:00', 1450.00, 'completed', 'Samples sent for microbiology and cytology.', 2, DATE_SUB(NOW(), INTERVAL 34 DAY), DATE_SUB(NOW(), INTERVAL 33 DAY)),
(4, 'OP-2026-0004', 10, 1, 'Implantable loop recorder insertion', DATE_SUB(CURDATE(), INTERVAL 46 DAY), '10:00:00', '11:00:00', 3200.00, 'completed', 'Device implanted and tested successfully.', 1, DATE_SUB(NOW(), INTERVAL 47 DAY), DATE_SUB(NOW(), INTERVAL 46 DAY)),
(5, 'OP-2026-0005', 13, 6, 'Pericardiocentesis', DATE_SUB(CURDATE(), INTERVAL 58 DAY), '09:00:00', '10:00:00', 2800.00, 'completed', 'Small effusion drained; fluid sent for analysis.', 2, DATE_SUB(NOW(), INTERVAL 59 DAY), DATE_SUB(NOW(), INTERVAL 58 DAY)),
(6, 'OP-2026-0006', 8, 4, 'Open reduction and internal fixation of tibial fracture', DATE_ADD(CURDATE(), INTERVAL 2 DAY), '08:00:00', '10:00:00', 7400.00, 'scheduled', 'Pre-operative checklist to be completed on admission day.', 2, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(7, 'OP-2026-0007', 5, 1, 'Elective coronary angiography', DATE_ADD(CURDATE(), INTERVAL 3 DAY), '09:00:00', '10:00:00', 4200.00, 'scheduled', 'Consent form signed and filed.', 1, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
(8, 'OP-2026-0008', 15, 4, 'Diagnostic knee arthroscopy', DATE_ADD(CURDATE(), INTERVAL 5 DAY), '11:00:00', '12:00:00', 3100.00, 'scheduled', 'Day-case procedure; patient to arrive two hours before start.', 2, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(9, 'OP-2026-0009', 12, 5, 'Meniscal repair', DATE_SUB(CURDATE(), INTERVAL 3 DAY), '10:00:00', '11:00:00', 4300.00, 'cancelled', 'Cancelled at patient request; to be rescheduled in the next clinic.' , 2, DATE_SUB(NOW(), INTERVAL 12 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY));

-- ---------------------------------------------------------------------
-- Appointments (6 today, upcoming, completed, cancelled and no-show)
-- ---------------------------------------------------------------------
INSERT INTO appointments (id, appointment_code, patient_id, doctor_id, department_id, appointment_date, start_time, end_time, status, reason, notes, created_by, created_at, updated_at) VALUES
(1, 'APT-2026-0001', 1, 1, 1, CURDATE(), '08:30:00', '09:00:00', 'completed', 'Follow-up after ECG review', 'Reassuring tracing; continue current medication.', 2, DATE_SUB(NOW(), INTERVAL 7 DAY), NOW()),
(2, 'APT-2026-0002', 6, 4, 3, CURDATE(), '09:00:00', '09:30:00', 'scheduled', 'Post-operative knee review', NULL, 2, DATE_SUB(NOW(), INTERVAL 6 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY)),
(3, 'APT-2026-0003', 9, 3, 2, CURDATE(), '10:00:00', '10:30:00', 'scheduled', 'Recurrent migraine assessment', NULL, 2, DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),
(4, 'APT-2026-0004', 12, 8, 5, CURDATE(), '11:00:00', '11:30:00', 'scheduled', 'Annual wellness consultation', NULL, 1, DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
(5, 'APT-2026-0005', 15, 4, 3, CURDATE(), '14:00:00', '14:30:00', 'scheduled', 'Knee pain evaluation', 'Bring previous imaging results.', 2, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
(6, 'APT-2026-0006', 18, 8, 5, CURDATE(), '15:30:00', '16:00:00', 'scheduled', 'Hypertension review', NULL, 2, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(7, 'APT-2026-0007', 2, 1, 1, DATE_ADD(CURDATE(), INTERVAL 1 DAY), '09:30:00', '10:00:00', 'scheduled', 'Post-discharge cardiology review', NULL, 2, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(8, 'APT-2026-0008', 4, 4, 3, DATE_ADD(CURDATE(), INTERVAL 4 DAY), '09:00:00', '09:30:00', 'scheduled', 'ACL rehabilitation progress check', NULL, 2, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(9, 'APT-2026-0009', 7, 9, 6, DATE_ADD(CURDATE(), INTERVAL 6 DAY), '10:00:00', '10:30:00', 'scheduled', 'Post-ICU respiratory follow-up', NULL, 2, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(10, 'APT-2026-0010', 17, 3, 2, DATE_ADD(CURDATE(), INTERVAL 7 DAY), '11:30:00', '12:00:00', 'scheduled', 'Migraine preventive therapy review', NULL, 2, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
(11, 'APT-2026-0011', 10, 8, 5, DATE_ADD(CURDATE(), INTERVAL 3 DAY), '09:30:00', '10:00:00', 'scheduled', 'Blood pressure optimisation', NULL, 1, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(12, 'APT-2026-0012', 13, 6, 4, DATE_ADD(CURDATE(), INTERVAL 8 DAY), '09:00:00', '09:30:00', 'scheduled', 'Paediatric cardiology review', NULL, 2, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(13, 'APT-2026-0013', 1, 2, 1, DATE_ADD(CURDATE(), INTERVAL 2 DAY), '14:00:00', '14:30:00', 'scheduled', 'Heart rhythm evaluation', 'Holter monitor results to be reviewed.', 2, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(14, 'APT-2026-0014', 6, 4, 3, DATE_ADD(CURDATE(), INTERVAL 9 DAY), '10:30:00', '11:00:00', 'scheduled', 'Suture removal and dressing review', NULL, 2, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(15, 'APT-2026-0015', 12, 3, 2, DATE_ADD(CURDATE(), INTERVAL 2 DAY), '15:00:00', '15:30:00', 'cancelled', 'Review of MRI findings', 'Cancelled by patient; follow-up to be rebooked.', 2, DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(16, 'APT-2026-0016', 2, 1, 1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), '09:00:00', '09:30:00', 'completed', 'Post-discharge check', NULL, 2, DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(17, 'APT-2026-0017', 12, 8, 5, DATE_SUB(CURDATE(), INTERVAL 1 DAY), '10:00:00', '10:30:00', 'completed', 'Medication review', NULL, 1, DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(18, 'APT-2026-0018', 9, 3, 2, DATE_SUB(CURDATE(), INTERVAL 2 DAY), '09:30:00', '10:00:00', 'completed', 'Neurology consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 6 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(19, 'APT-2026-0019', 4, 4, 3, DATE_SUB(CURDATE(), INTERVAL 2 DAY), '11:00:00', '11:30:00', 'completed', 'Post-operative wound check', NULL, 2, DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(20, 'APT-2026-0020', 13, 6, 4, DATE_SUB(CURDATE(), INTERVAL 2 DAY), '14:00:00', '14:30:00', 'completed', 'Paediatric cardiology follow-up', NULL, 2, DATE_SUB(NOW(), INTERVAL 6 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(21, 'APT-2026-0021', 1, 1, 1, DATE_SUB(CURDATE(), INTERVAL 4 DAY), '09:00:00', '09:30:00', 'completed', 'Cardiology consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 8 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),
(22, 'APT-2026-0022', 18, 8, 5, DATE_SUB(CURDATE(), INTERVAL 4 DAY), '10:00:00', '10:30:00', 'completed', 'General consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 9 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),
(23, 'APT-2026-0023', 6, 4, 3, DATE_SUB(CURDATE(), INTERVAL 6 DAY), '09:30:00', '10:00:00', 'completed', 'Orthopedic consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 10 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY)),
(24, 'APT-2026-0024', 15, 4, 3, DATE_SUB(CURDATE(), INTERVAL 7 DAY), '09:00:00', '09:30:00', 'completed', 'Knee assessment', NULL, 2, DATE_SUB(NOW(), INTERVAL 11 DAY), DATE_SUB(NOW(), INTERVAL 7 DAY)),
(25, 'APT-2026-0025', 12, 8, 5, DATE_SUB(CURDATE(), INTERVAL 9 DAY), '10:00:00', '10:30:00', 'no_show', 'Annual wellness consultation', 'Patient did not attend; no notice received.', 2, DATE_SUB(NOW(), INTERVAL 12 DAY), DATE_SUB(NOW(), INTERVAL 9 DAY)),
(26, 'APT-2026-0026', 1, 2, 1, DATE_SUB(CURDATE(), INTERVAL 11 DAY), '14:00:00', '14:30:00', 'completed', 'Palpitation assessment', NULL, 2, DATE_SUB(NOW(), INTERVAL 14 DAY), DATE_SUB(NOW(), INTERVAL 11 DAY)),
(27, 'APT-2026-0027', 9, 3, 2, DATE_SUB(CURDATE(), INTERVAL 13 DAY), '09:00:00', '09:30:00', 'completed', 'Migraine follow-up', NULL, 2, DATE_SUB(NOW(), INTERVAL 16 DAY), DATE_SUB(NOW(), INTERVAL 13 DAY)),
(28, 'APT-2026-0028', 2, 1, 1, DATE_SUB(CURDATE(), INTERVAL 15 DAY), '10:00:00', '10:30:00', 'completed', 'Cardiology review', NULL, 2, DATE_SUB(NOW(), INTERVAL 18 DAY), DATE_SUB(NOW(), INTERVAL 15 DAY)),
(29, 'APT-2026-0029', 17, 3, 2, DATE_SUB(CURDATE(), INTERVAL 19 DAY), '09:00:00', '09:30:00', 'completed', 'Neurology consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 22 DAY), DATE_SUB(NOW(), INTERVAL 19 DAY)),
(30, 'APT-2026-0030', 6, 4, 3, DATE_SUB(CURDATE(), INTERVAL 23 DAY), '11:00:00', '11:30:00', 'completed', 'Knee injury consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 26 DAY), DATE_SUB(NOW(), INTERVAL 23 DAY)),
(31, 'APT-2026-0031', 15, 4, 3, DATE_SUB(CURDATE(), INTERVAL 26 DAY), '09:30:00', '10:00:00', 'completed', 'Sports injury consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 29 DAY), DATE_SUB(NOW(), INTERVAL 26 DAY)),
(32, 'APT-2026-0032', 18, 8, 5, DATE_SUB(CURDATE(), INTERVAL 31 DAY), '10:00:00', '10:30:00', 'completed', 'General check-up', NULL, 2, DATE_SUB(NOW(), INTERVAL 34 DAY), DATE_SUB(NOW(), INTERVAL 31 DAY)),
(33, 'APT-2026-0033', 1, 1, 1, DATE_SUB(CURDATE(), INTERVAL 38 DAY), '09:00:00', '09:30:00', 'completed', 'Initial cardiology consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 41 DAY), DATE_SUB(NOW(), INTERVAL 38 DAY)),
(34, 'APT-2026-0034', 10, 8, 5, DATE_SUB(CURDATE(), INTERVAL 52 DAY), '14:00:00', '14:30:00', 'cancelled', 'Blood pressure review', 'Cancelled by clinic; patient rescheduled.', 1, DATE_SUB(NOW(), INTERVAL 55 DAY), DATE_SUB(NOW(), INTERVAL 51 DAY)),
(35, 'APT-2026-0035', 17, 3, 2, DATE_SUB(CURDATE(), INTERVAL 55 DAY), '10:30:00', '11:00:00', 'completed', 'Migraine consultation', NULL, 2, DATE_SUB(NOW(), INTERVAL 58 DAY), DATE_SUB(NOW(), INTERVAL 55 DAY));

-- ---------------------------------------------------------------------
-- Invoices (14 invoices: 9 paid, 5 unpaid of which 2 overdue)
-- ---------------------------------------------------------------------
INSERT INTO invoices (id, invoice_number, patient_id, admission_id, status, issued_date, due_date, paid_at, notes, created_by, created_at, updated_at) VALUES
(1, 'INV-2026-0001', 2, 7, 'paid', DATE_SUB(CURDATE(), INTERVAL 8 DAY), DATE_ADD(CURDATE(), INTERVAL 6 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY), 'Inpatient cardiac episode of care. Insurance claim settled.', 2, DATE_SUB(NOW(), INTERVAL 8 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY)),
(2, 'INV-2026-0002', 4, 8, 'paid', DATE_SUB(CURDATE(), INTERVAL 17 DAY), DATE_SUB(CURDATE(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 15 DAY), 'Includes outpatient physiotherapy pack.', 2, DATE_SUB(NOW(), INTERVAL 17 DAY), DATE_SUB(NOW(), INTERVAL 15 DAY)),
(3, 'INV-2026-0003', 7, 9, 'unpaid', DATE_SUB(CURDATE(), INTERVAL 31 DAY), DATE_SUB(CURDATE(), INTERVAL 17 DAY), NULL, 'Final inpatient account — family copy issued at discharge.', 2, DATE_SUB(NOW(), INTERVAL 31 DAY), DATE_SUB(NOW(), INTERVAL 31 DAY)),
(4, 'INV-2026-0004', 10, 10, 'paid', DATE_SUB(CURDATE(), INTERVAL 44 DAY), DATE_SUB(CURDATE(), INTERVAL 30 DAY), DATE_SUB(NOW(), INTERVAL 42 DAY), NULL, 1, DATE_SUB(NOW(), INTERVAL 44 DAY), DATE_SUB(NOW(), INTERVAL 42 DAY)),
(5, 'INV-2026-0005', 13, 11, 'unpaid', DATE_SUB(CURDATE(), INTERVAL 57 DAY), DATE_SUB(CURDATE(), INTERVAL 43 DAY), NULL, 'Guardian copy issued at discharge.', 2, DATE_SUB(NOW(), INTERVAL 57 DAY), DATE_SUB(NOW(), INTERVAL 57 DAY)),
(6, 'INV-2026-0006', 17, 12, 'paid', DATE_SUB(CURDATE(), INTERVAL 71 DAY), DATE_SUB(CURDATE(), INTERVAL 57 DAY), DATE_SUB(NOW(), INTERVAL 68 DAY), NULL, 2, DATE_SUB(NOW(), INTERVAL 71 DAY), DATE_SUB(NOW(), INTERVAL 68 DAY)),
(7, 'INV-2026-0007', 1, NULL, 'unpaid', DATE_SUB(CURDATE(), INTERVAL 2 DAY), DATE_ADD(CURDATE(), INTERVAL 12 DAY), NULL, 'Outpatient cardiology visit.', 2, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
(8, 'INV-2026-0008', 6, NULL, 'paid', DATE_SUB(CURDATE(), INTERVAL 16 DAY), DATE_SUB(CURDATE(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 8 DAY), NULL, 2, DATE_SUB(NOW(), INTERVAL 16 DAY), DATE_SUB(NOW(), INTERVAL 8 DAY)),
(9, 'INV-2026-0009', 9, NULL, 'unpaid', DATE_SUB(CURDATE(), INTERVAL 5 DAY), DATE_ADD(CURDATE(), INTERVAL 9 DAY), NULL, 'Imaging performed at external partner centre.', 2, DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
(10, 'INV-2026-0010', 12, NULL, 'paid', DATE_SUB(CURDATE(), INTERVAL 30 DAY), DATE_SUB(CURDATE(), INTERVAL 16 DAY), DATE_SUB(NOW(), INTERVAL 22 DAY), NULL, 1, DATE_SUB(NOW(), INTERVAL 30 DAY), DATE_SUB(NOW(), INTERVAL 22 DAY)),
(11, 'INV-2026-0011', 15, NULL, 'paid', DATE_SUB(CURDATE(), INTERVAL 35 DAY), DATE_SUB(CURDATE(), INTERVAL 21 DAY), DATE_SUB(NOW(), INTERVAL 28 DAY), NULL, 2, DATE_SUB(NOW(), INTERVAL 35 DAY), DATE_SUB(NOW(), INTERVAL 28 DAY)),
(12, 'INV-2026-0012', 18, NULL, 'unpaid', DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_ADD(CURDATE(), INTERVAL 13 DAY), NULL, 'Physiotherapy self-pay package.', 2, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(13, 'INV-2026-0013', 4, NULL, 'paid', DATE_SUB(CURDATE(), INTERVAL 7 DAY), DATE_ADD(CURDATE(), INTERVAL 7 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), 'Post-operative review and imaging.', 2, DATE_SUB(NOW(), INTERVAL 7 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(14, 'INV-2026-0014', 6, NULL, 'paid', DATE_SUB(CURDATE(), INTERVAL 3 DAY), DATE_ADD(CURDATE(), INTERVAL 11 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), NULL, 1, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY));

-- ---------------------------------------------------------------------
-- Invoice items (exact fixed-precision charges)
-- ---------------------------------------------------------------------
INSERT INTO invoice_items (invoice_id, category, description, quantity, unit_price, source_type, source_id, created_at) VALUES
-- INV-2026-0001: 5-day ICU stay + angioplasty + biomarker panel = 30,180.00
(1, 'cabin', 'Cabin CAB-302 (ICU) — 5 days × 2200.00/day', 5, 2200.00, 'admission', 7, DATE_SUB(NOW(), INTERVAL 8 DAY)),
(1, 'operation', 'Operation — Coronary angioplasty with stent (OP-2026-0001)', 1, 18500.00, 'operation', 1, DATE_SUB(NOW(), INTERVAL 8 DAY)),
(1, 'additional_service', 'Cardiac biomarker panel', 1, 680.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 8 DAY)),
-- INV-2026-0002: 4-day general cabin + ACL reconstruction + physiotherapy pack = 8,720.00
(2, 'cabin', 'Cabin CAB-104 (General) — 4 days × 450.00/day', 4, 450.00, 'admission', 8, DATE_SUB(NOW(), INTERVAL 17 DAY)),
(2, 'operation', 'Operation — Arthroscopic ACL reconstruction (OP-2026-0002)', 1, 6200.00, 'operation', 2, DATE_SUB(NOW(), INTERVAL 17 DAY)),
(2, 'additional_service', 'Physiotherapy session pack', 4, 180.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 17 DAY)),
-- INV-2026-0003: 5-day ICU stay + respiratory therapy = 13,050.00 (overdue)
(3, 'cabin', 'Cabin CAB-303 (ICU) — 5 days × 2400.00/day', 5, 2400.00, 'admission', 9, DATE_SUB(NOW(), INTERVAL 31 DAY)),
(3, 'additional_service', 'Respiratory therapy sessions', 3, 350.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 31 DAY)),
-- INV-2026-0004: 5-day general cabin + IV protocol = 2,820.00
(4, 'cabin', 'Cabin CAB-204 (General) — 5 days × 480.00/day', 5, 480.00, 'admission', 10, DATE_SUB(NOW(), INTERVAL 44 DAY)),
(4, 'additional_service', 'IV antihypertensive protocol', 1, 420.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 44 DAY)),
-- INV-2026-0005: 4-day VIP cabin + echocardiogram = 6,050.00 (overdue)
(5, 'cabin', 'Cabin CAB-203 (VIP) — 4 days × 1350.00/day', 4, 1350.00, 'admission', 11, DATE_SUB(NOW(), INTERVAL 57 DAY)),
(5, 'additional_service', 'Echocardiogram', 1, 650.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 57 DAY)),
-- INV-2026-0006: 5-day general cabin + neuro observation = 2,630.00
(6, 'cabin', 'Cabin CAB-101 (General) — 5 days × 450.00/day', 5, 450.00, 'admission', 12, DATE_SUB(NOW(), INTERVAL 71 DAY)),
(6, 'additional_service', 'Neuro observation package', 1, 380.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 71 DAY)),
-- INV-2026-0007: outpatient cardiology = 275.00
(7, 'additional_service', 'Cardiology consultation', 1, 180.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 2 DAY)),
(7, 'additional_service', 'ECG (12-lead)', 1, 95.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 2 DAY)),
-- INV-2026-0008: orthopedic consultation + radiograph = 370.00
(8, 'additional_service', 'Orthopedic consultation', 1, 150.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 16 DAY)),
(8, 'additional_service', 'Bilateral knee radiograph', 1, 220.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 16 DAY)),
-- INV-2026-0009: neurology consultation + MRI = 1,180.00
(9, 'additional_service', 'Neurology consultation', 1, 200.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 5 DAY)),
(9, 'additional_service', 'Brain MRI with contrast', 1, 980.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 5 DAY)),
-- INV-2026-0010: general medicine consultation + CBC = 205.00
(10, 'additional_service', 'General medicine consultation', 1, 140.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 30 DAY)),
(10, 'additional_service', 'Complete blood count', 1, 65.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 30 DAY)),
-- INV-2026-0011: follow-up + dressing = 230.00
(11, 'additional_service', 'General medicine follow-up', 1, 140.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 35 DAY)),
(11, 'additional_service', 'Wound dressing', 1, 90.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 35 DAY)),
-- INV-2026-0012: physiotherapy sessions = 480.00
(12, 'additional_service', 'Physiotherapy session', 3, 160.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 1 DAY)),
-- INV-2026-0013: post-operative review + radiograph = 370.00
(13, 'additional_service', 'Orthopedic follow-up consultation', 1, 160.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 7 DAY)),
(13, 'additional_service', 'Post-operative knee radiograph', 1, 210.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 7 DAY)),
-- INV-2026-0014: physiotherapy sessions = 320.00
(14, 'additional_service', 'Physiotherapy session', 2, 160.00, 'manual', NULL, DATE_SUB(NOW(), INTERVAL 3 DAY));

-- ---------------------------------------------------------------------
-- Payments (matching the nine paid invoices)
-- ---------------------------------------------------------------------
INSERT INTO invoice_payments (invoice_id, amount, payment_method, reference, received_by, paid_at, created_at) VALUES
(1, 30180.00, 'insurance', 'CLM-884120', 2, DATE_SUB(NOW(), INTERVAL 6 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY)),
(2, 8720.00, 'card', 'CARD-4921', 2, DATE_SUB(NOW(), INTERVAL 15 DAY), DATE_SUB(NOW(), INTERVAL 15 DAY)),
(4, 2820.00, 'cash', NULL, 1, DATE_SUB(NOW(), INTERVAL 42 DAY), DATE_SUB(NOW(), INTERVAL 42 DAY)),
(6, 2630.00, 'bank_transfer', 'TRF-77190', 2, DATE_SUB(NOW(), INTERVAL 68 DAY), DATE_SUB(NOW(), INTERVAL 68 DAY)),
(8, 370.00, 'card', 'CARD-5102', 2, DATE_SUB(NOW(), INTERVAL 8 DAY), DATE_SUB(NOW(), INTERVAL 8 DAY)),
(10, 205.00, 'cash', NULL, 1, DATE_SUB(NOW(), INTERVAL 22 DAY), DATE_SUB(NOW(), INTERVAL 22 DAY)),
(11, 230.00, 'card', 'CARD-5033', 2, DATE_SUB(NOW(), INTERVAL 28 DAY), DATE_SUB(NOW(), INTERVAL 28 DAY)),
(13, 370.00, 'card', 'CARD-5290', 2, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),
(14, 320.00, 'cash', NULL, 1, DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY));

-- ---------------------------------------------------------------------
-- Activity logs (audit trail matching the seeded history)
-- ---------------------------------------------------------------------
INSERT INTO activity_logs (id, user_id, `action`, resource_type, resource_id, description, ip_address, created_at) VALUES
(1, 2, 'auth.login', 'auth', '2', 'Marcus Chen signed in successfully', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 35 MINUTE)),
(2, 1, 'auth.login', 'auth', '1', 'Eleanor Whitfield signed in successfully', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 HOUR)),
(3, 3, 'user.registered', 'user', '3', 'New staff account requested by Priya Raman (priya.raman@medora.health)', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 4 HOUR)),
(4, 4, 'user.registered', 'user', '4', 'New staff account requested by Daniel Okafor (daniel.okafor@medora.health)', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 HOUR)),
(5, 2, 'admission.created', 'admission', '5', 'Ibrahim Diallo (PT-2026-0014) admitted to cabin CAB-102 under Dr. Mei-Ling Zhou — ADM-2026-0005', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 12 HOUR)),
(6, 2, 'auth.logout', 'auth', '2', 'Marcus Chen signed out', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 1 DAY)),
(7, 1, 'invoice.paid', 'invoice', '13', 'Invoice INV-2026-0013 paid in full (370.00) via card', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 1 DAY)),
(8, 2, 'appointment.created', 'appointment', '7', 'Appointment APT-2026-0007 booked for Chen Wei with Dr. Aisha Rahman on the next clinic day at 09:30', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 1 DAY)),
(9, 1, 'cabin.status_changed', 'cabin', '16', 'Cabin CAB-304 marked as maintenance', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 1 DAY)),
(10, 2, 'invoice.created', 'invoice', '12', 'Invoice INV-2026-0012 issued to David Nguyen for 480.00 (1 charge line)', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 1 DAY)),
(11, 2, 'doctor.availability_changed', 'doctor', '5', 'Dr. Hannah Brooks availability changed from available to on_leave', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 DAY)),
(12, 1, 'doctor.updated', 'doctor', '6', 'Doctor record for Sofia Lindqvist (DOC-1006) updated', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 8 DAY)),
(13, 1, 'patient.created', 'patient', '18', 'Patient David Nguyen registered with ID PT-2026-0018', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 DAY)),
(14, 2, 'operation.scheduled', 'operation', '8', 'Operation OP-2026-0008 (Diagnostic knee arthroscopy) scheduled for Grace Kim with Dr. Arjun Mehta', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 DAY)),
(15, 2, 'patient.updated', 'patient', '1', 'Patient record for Maya Thompson (PT-2026-0001) updated', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 4 DAY)),
(16, 1, 'appointment.created', 'appointment', '15', 'Appointment APT-2026-0015 booked for Noah Williams with Dr. Mei-Ling Zhou', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 4 DAY)),
(17, 2, 'appointment.cancelled', 'appointment', '15', 'Appointment APT-2026-0015 cancelled', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 DAY)),
(18, 1, 'user.blocked', 'user', '5', 'Account Sofia Alvarez (sofia.alvarez@medora.health) blocked and all sessions revoked', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 5 DAY)),
(19, 2, 'admission.discharged', 'admission', '7', 'Chen Wei (PT-2026-0002) discharged from cabin CAB-302; cabin released — ADM-2026-0007', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 6 DAY)),
(20, 2, 'invoice.paid', 'invoice', '1', 'Invoice INV-2026-0001 paid in full (30180.00) via insurance', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 6 DAY)),
(21, 2, 'invoice.created', 'invoice', '7', 'Invoice INV-2026-0007 issued to Maya Thompson for 275.00 (2 charge lines)', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 DAY)),
(22, 2, 'operation.completed', 'operation', '1', 'Operation OP-2026-0001 (Coronary angioplasty with stent) marked as completed', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 10 DAY)),
(23, 1, 'operation.scheduled', 'operation', '7', 'Operation OP-2026-0007 (Elective coronary angiography) scheduled for Aiko Tanaka with Dr. Aisha Rahman', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 3 DAY)),
(24, 1, 'admission.created', 'admission', '2', 'Aiko Tanaka (PT-2026-0005) admitted to cabin CAB-201 under Dr. Aisha Rahman — ADM-2026-0002', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 2 DAY)),
(25, 1, 'user.approved', 'user', '2', 'Registration for Marcus Chen (staff@medora.health) approved', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 80 DAY)),
(26, 2, 'department.created', 'department', '1', 'Department Cardiology (CARD) created', '127.0.0.1', DATE_SUB(NOW(), INTERVAL 300 DAY));

-- ---------------------------------------------------------------------
-- Notifications (real events for the demo accounts)
-- ---------------------------------------------------------------------
INSERT INTO notifications (id, user_id, type, title, message, link, is_read, created_at) VALUES
(1, 1, 'account_request', 'New account approval request', 'Priya Raman (priya.raman@medora.health) has requested staff access and is awaiting review.', '/admin/users', 0, DATE_SUB(NOW(), INTERVAL 4 HOUR)),
(2, 1, 'account_request', 'New account approval request', 'Daniel Okafor (daniel.okafor@medora.health) has requested staff access and is awaiting review.', '/admin/users', 0, DATE_SUB(NOW(), INTERVAL 2 HOUR)),
(3, 1, 'patient_admitted', 'Patient admitted', 'Ibrahim Diallo was admitted to cabin CAB-102 under Dr. Mei-Ling Zhou.', '/admissions', 0, DATE_SUB(NOW(), INTERVAL 12 HOUR)),
(4, 1, 'patient_admitted', 'Patient admitted', 'Aiko Tanaka was admitted to cabin CAB-201 under Dr. Aisha Rahman.', '/admissions', 1, DATE_SUB(NOW(), INTERVAL 2 DAY)),
(5, 1, 'invoice_paid', 'Payment received', 'Invoice INV-2026-0001 was paid in full (30180.00, insurance).', '/billing?invoice=1', 1, DATE_SUB(NOW(), INTERVAL 6 DAY)),
(6, 2, 'invoice_paid', 'Payment received', 'Invoice INV-2026-0013 was paid in full (370.00, card).', '/billing?invoice=13', 0, DATE_SUB(NOW(), INTERVAL 1 DAY)),
(7, 2, 'invoice_created', 'Invoice issued', 'Invoice INV-2026-0012 for 480.00 was issued to David Nguyen.', '/billing?invoice=12', 0, DATE_SUB(NOW(), INTERVAL 1 DAY)),
(8, 2, 'operation_scheduled', 'Operation scheduled', 'Elective coronary angiography for Aiko Tanaka with Dr. Aisha Rahman in 3 days at 09:00.', '/operations', 0, DATE_SUB(NOW(), INTERVAL 3 DAY)),
(9, 2, 'patient_admitted', 'Patient admitted', 'Fatima Al-Sayed was admitted to cabin CAB-301 under Dr. Kenji Watanabe.', '/admissions', 1, DATE_SUB(NOW(), INTERVAL 3 DAY)),
(10, 2, 'invoice_paid', 'Payment received', 'Invoice INV-2026-0014 was paid in full (320.00, cash).', '/billing?invoice=14', 0, DATE_SUB(NOW(), INTERVAL 2 DAY));
