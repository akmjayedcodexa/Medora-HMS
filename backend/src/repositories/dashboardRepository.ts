import { RowDataPacket } from 'mysql2/promise';
import { pool, queryRows } from '../config/db';

export async function getDashboardMetrics(from: string, to: string) {
  const rows = await queryRows<
    RowDataPacket & {
      totalPatients: number;
      totalDoctors: number;
      todaysAppointments: number;
      admittedPatients: number;
      availableCabins: number;
      occupiedCabins: number;
      maintenanceCabins: number;
      upcomingOperations: number;
      outstandingPayments: string;
      collectedRevenue: string;
    }
  >(
    pool,
    `SELECT
       (SELECT COUNT(*) FROM patients WHERE status <> 'archived') AS totalPatients,
       (SELECT COUNT(*) FROM doctors WHERE is_archived = 0) AS totalDoctors,
       (SELECT COUNT(*) FROM appointments WHERE appointment_date = CURDATE() AND status <> 'cancelled') AS todaysAppointments,
       (SELECT COUNT(*) FROM admissions WHERE status = 'admitted') AS admittedPatients,
       (SELECT COUNT(*) FROM cabins WHERE status = 'available') AS availableCabins,
       (SELECT COUNT(*) FROM cabins WHERE status = 'occupied') AS occupiedCabins,
       (SELECT COUNT(*) FROM cabins WHERE status = 'maintenance') AS maintenanceCabins,
       (SELECT COUNT(*) FROM operations WHERE status = 'scheduled' AND TIMESTAMP(operation_date, start_time) >= NOW()) AS upcomingOperations,
       (SELECT CAST(COALESCE(SUM(COALESCE(t.total, 0) - COALESCE(pay.paid, 0)), 0) AS DECIMAL(12,2))
          FROM invoices inv
          LEFT JOIN (SELECT invoice_id, SUM(quantity * unit_price) AS total FROM invoice_items GROUP BY invoice_id) t ON t.invoice_id = inv.id
          LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM invoice_payments GROUP BY invoice_id) pay ON pay.invoice_id = inv.id
          WHERE inv.status = 'unpaid') AS outstandingPayments,
       (SELECT CAST(COALESCE(SUM(amount), 0) AS DECIMAL(12,2)) FROM invoice_payments
          WHERE paid_at >= ? AND paid_at < DATE_ADD(?, INTERVAL 1 DAY)) AS collectedRevenue`,
    [`${from} 00:00:00`, to],
  );
  return rows[0];
}

export async function getPatientRegistrationCounts(from: string, to: string) {
  return queryRows<RowDataPacket & { date: string; count: number }>(
    pool,
    `SELECT DATE(created_at) AS date, COUNT(*) AS count
     FROM patients
     WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
     GROUP BY DATE(created_at) ORDER BY date ASC`,
    [`${from} 00:00:00`, to],
  );
}

export async function getAppointmentTrend(from: string, to: string) {
  return queryRows<RowDataPacket & { date: string; total: number; completed: number; cancelled: number }>(
    pool,
    `SELECT appointment_date AS date, COUNT(*) AS total,
            COALESCE(SUM(status = 'completed'), 0) AS completed,
            COALESCE(SUM(status = 'cancelled'), 0) AS cancelled
     FROM appointments
     WHERE appointment_date BETWEEN ? AND ?
     GROUP BY appointment_date ORDER BY appointment_date ASC`,
    [from, to],
  );
}

export async function getRevenueTrend(from: string, to: string) {
  return queryRows<RowDataPacket & { date: string; collected: string }>(
    pool,
    `SELECT DATE(paid_at) AS date, CAST(SUM(amount) AS DECIMAL(12,2)) AS collected
     FROM invoice_payments
     WHERE paid_at >= ? AND paid_at < DATE_ADD(?, INTERVAL 1 DAY)
     GROUP BY DATE(paid_at) ORDER BY date ASC`,
    [`${from} 00:00:00`, to],
  );
}

export async function getCabinOccupancyByType() {
  return queryRows<RowDataPacket & { cabinType: string; status: string; total: number }>(
    pool,
    'SELECT cabin_type AS cabinType, status, COUNT(*) AS total FROM cabins GROUP BY cabin_type, status',
  );
}

export async function getTodayAppointments() {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT a.id, a.appointment_code AS appointmentCode, a.start_time AS startTime, a.end_time AS endTime,
            a.status, a.reason, p.id AS patientId, p.full_name AS patientName, p.patient_code AS patientCode,
            d.full_name AS doctorName, dep.name AS departmentName
     FROM appointments a
     INNER JOIN patients p ON p.id = a.patient_id
     INNER JOIN doctors d ON d.id = a.doctor_id
     INNER JOIN departments dep ON dep.id = a.department_id
     WHERE a.appointment_date = CURDATE()
     ORDER BY a.start_time ASC, a.id ASC
     LIMIT 12`,
  );
}

export async function getUpcomingOperations() {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT o.id, o.operation_code AS operationCode, o.operation_name AS operationName,
            o.operation_date AS operationDate, o.start_time AS startTime, o.end_time AS endTime,
            o.status, o.cost, p.id AS patientId, p.full_name AS patientName, p.patient_code AS patientCode,
            d.full_name AS doctorName
     FROM operations o
     INNER JOIN patients p ON p.id = o.patient_id
     INNER JOIN doctors d ON d.id = o.doctor_id
     WHERE o.status = 'scheduled' AND TIMESTAMP(o.operation_date, o.start_time) >= NOW()
     ORDER BY o.operation_date ASC, o.start_time ASC
     LIMIT 6`,
  );
}

export async function getRecentAdmissions() {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT a.id, a.admission_code AS admissionCode, a.admitted_at AS admittedAt, a.discharged_at AS dischargedAt,
            a.status, p.id AS patientId, p.full_name AS patientName, p.patient_code AS patientCode,
            c.cabin_number AS cabinNumber, c.cabin_type AS cabinType, d.full_name AS doctorName
     FROM admissions a
     INNER JOIN patients p ON p.id = a.patient_id
     INNER JOIN cabins c ON c.id = a.cabin_id
     INNER JOIN doctors d ON d.id = a.doctor_id
     ORDER BY a.admitted_at DESC, a.id DESC
     LIMIT 6`,
  );
}

export async function getCabinOverview() {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT id, cabin_number AS cabinNumber, floor, cabin_type AS cabinType, daily_rate AS dailyRate, status
     FROM cabins ORDER BY floor ASC, cabin_number ASC`,
  );
}

export async function getRecentActivity() {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT l.id, l.\`action\`, l.resource_type AS resourceType, l.resource_id AS resourceId,
            l.description, l.created_at AS createdAt, u.full_name AS userName
     FROM activity_logs l
     LEFT JOIN users u ON u.id = l.user_id
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT 8`,
  );
}

/* ------------------------------------------------------------------ */
/* Doctor workspace aggregates (scoped to the authenticated doctor)    */
/* ------------------------------------------------------------------ */
const DOCTOR_PATIENT_SCOPE_SQL = `p.id IN (
  SELECT patient_id FROM appointments WHERE doctor_id = ? AND status <> 'cancelled'
  UNION SELECT patient_id FROM admissions WHERE doctor_id = ?
  UNION SELECT patient_id FROM operations WHERE doctor_id = ? AND status <> 'cancelled'
  UNION SELECT patient_id FROM consultations WHERE doctor_id = ?
)`;

export async function getDoctorDashboardMetrics(doctorId: number) {
  const rows = await queryRows<
    RowDataPacket & {
      todayAppointments: number;
      assignedPatients: number;
      currentInpatients: number;
      upcomingOperations: number;
      draftConsultations: number;
    }
  >(
    pool,
    `SELECT
       (SELECT COUNT(*) FROM appointments WHERE doctor_id = ? AND appointment_date = CURDATE() AND status <> 'cancelled') AS todayAppointments,
       (SELECT COUNT(*) FROM patients p WHERE ${DOCTOR_PATIENT_SCOPE_SQL}) AS assignedPatients,
       (SELECT COUNT(*) FROM admissions WHERE doctor_id = ? AND status = 'admitted') AS currentInpatients,
       (SELECT COUNT(*) FROM operations WHERE doctor_id = ? AND status = 'scheduled' AND TIMESTAMP(operation_date, start_time) >= NOW()) AS upcomingOperations,
       (SELECT COUNT(*) FROM consultations WHERE doctor_id = ? AND status = 'draft') AS draftConsultations`,
    [doctorId, doctorId, doctorId, doctorId, doctorId, doctorId, doctorId, doctorId],
  );
  const row = rows[0];
  return {
    todayAppointments: Number(row?.todayAppointments ?? 0),
    assignedPatients: Number(row?.assignedPatients ?? 0),
    currentInpatients: Number(row?.currentInpatients ?? 0),
    upcomingOperations: Number(row?.upcomingOperations ?? 0),
    draftConsultations: Number(row?.draftConsultations ?? 0),
  };
}

export async function getDoctorTodayAppointments(doctorId: number) {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT a.id, a.appointment_code AS appointmentCode, a.appointment_date AS appointmentDate,
            a.start_time AS startTime, a.end_time AS endTime, a.status, a.reason,
            a.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName,
            p.photo_path AS patientPhotoPath
     FROM appointments a
     INNER JOIN patients p ON p.id = a.patient_id
     WHERE a.doctor_id = ? AND a.appointment_date = CURDATE() AND a.status <> 'cancelled'
     ORDER BY a.start_time ASC, a.id ASC LIMIT 20`,
    [doctorId],
  );
}

export async function getDoctorUpcomingOperations(doctorId: number) {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT o.id, o.operation_code AS operationCode, o.operation_name AS operationName,
            o.operation_date AS operationDate, o.start_time AS startTime, o.end_time AS endTime, o.status,
            o.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName,
            p.photo_path AS patientPhotoPath
     FROM operations o
     INNER JOIN patients p ON p.id = o.patient_id
     WHERE o.doctor_id = ? AND o.status = 'scheduled' AND TIMESTAMP(o.operation_date, o.start_time) >= NOW()
     ORDER BY o.operation_date ASC, o.start_time ASC LIMIT 5`,
    [doctorId],
  );
}

export async function getDoctorCurrentInpatients(doctorId: number) {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT a.id, a.admission_code AS admissionCode, a.admitted_at AS admittedAt,
            a.expected_discharge_date AS expectedDischargeDate, a.admission_reason AS admissionReason,
            a.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName,
            p.photo_path AS patientPhotoPath,
            c.cabin_number AS cabinNumber, c.cabin_type AS cabinType, c.floor
     FROM admissions a
     INNER JOIN patients p ON p.id = a.patient_id
     INNER JOIN cabins c ON c.id = a.cabin_id
     WHERE a.doctor_id = ? AND a.status = 'admitted'
     ORDER BY a.admitted_at DESC, a.id DESC LIMIT 8`,
    [doctorId],
  );
}

export async function getDoctorDraftConsultations(doctorId: number) {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT c.id, c.consultation_at AS consultationAt, c.chief_complaint AS chiefComplaint,
            c.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName,
            p.photo_path AS patientPhotoPath
     FROM consultations c
     INNER JOIN patients p ON p.id = c.patient_id
     WHERE c.doctor_id = ? AND c.status = 'draft'
     ORDER BY c.consultation_at DESC, c.id DESC LIMIT 5`,
    [doctorId],
  );
}

export async function getDoctorRecentPatients(doctorId: number) {
  return queryRows<RowDataPacket>(
    pool,
    `SELECT p.id, p.patient_code AS patientCode, p.full_name AS fullName, p.status,
            p.phone, p.photo_path AS photoPath
     FROM patients p
     WHERE ${DOCTOR_PATIENT_SCOPE_SQL}
     ORDER BY p.updated_at DESC, p.id DESC LIMIT 6`,
    [doctorId, doctorId, doctorId, doctorId],
  );
}
