import { DbConnection, pool } from '../config/db';
import { doctorHasPatientAccess } from '../repositories/careAccessRepository';
import { audit } from './auditService';

export interface CareActor {
  userId?: number | null;
  role?: 'admin' | 'staff' | 'doctor';
  doctorId?: number | null;
  ipAddress?: string | null;
}

export async function canDoctorAccessPatient(doctorId: number, patientId: number, db: DbConnection = pool): Promise<boolean> {
  return doctorHasPatientAccess(doctorId, patientId, db);
}

/** Record an authorization failure without writing sensitive clinical content. */
export async function recordPatientAccessDenied(actor: CareActor, patientId: number): Promise<void> {
  if (!actor.userId) return;
  try {
    await audit({
      userId: actor.userId,
      action: 'patient.access_denied',
      resourceType: 'patient',
      resourceId: patientId,
      description: `Doctor account denied access to patient record #${patientId} outside its authorized care relationships`,
      ipAddress: actor.ipAddress ?? null,
    });
  } catch {
    // Audit failures must never mask the authorization rejection.
  }
}
