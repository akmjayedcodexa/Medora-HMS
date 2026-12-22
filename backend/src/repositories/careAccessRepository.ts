import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, pool, queryRows } from '../config/db';

/**
 * True when a doctor has a legitimate care relationship with a patient:
 * an appointment or operation that was not cancelled, any admission, or a
 * consultation note they authored. Discharged stays and past visits remain
 * historical care relationships.
 */
export async function doctorHasPatientAccess(doctorId: number, patientId: number, db: DbConnection = pool): Promise<boolean> {
  const rows = await queryRows<RowDataPacket & { allowed: number }>(
    db,
    `SELECT 1 AS allowed FROM (
       SELECT patient_id FROM appointments WHERE doctor_id = ? AND status <> 'cancelled'
       UNION
       SELECT patient_id FROM admissions WHERE doctor_id = ?
       UNION
       SELECT patient_id FROM operations WHERE doctor_id = ? AND status <> 'cancelled'
       UNION
       SELECT patient_id FROM consultations WHERE doctor_id = ?
     ) care_scope
     WHERE patient_id = ?
     LIMIT 1`,
    [doctorId, doctorId, doctorId, doctorId, patientId],
  );
  return rows.length > 0;
}
