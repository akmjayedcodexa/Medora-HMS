import * as repo from '../repositories/dashboardRepository';
import { AppError } from '../utils/AppError';
import { addDaysISO, calendarDaysBetween, todayISO } from '../utils/schedule';
import { DashboardQuery } from '../validators/dashboardValidators';
import * as doctorRepo from '../repositories/doctorRepository';

export interface ResolvedRange {
  from: string;
  to: string;
  days: number;
}

function enumerateDates(from: string, to: string): string[] {
  const dates: string[] = [];
  const total = calendarDaysBetween(from, to);
  for (let i = 0; i <= total; i += 1) dates.push(addDaysISO(from, i));
  return dates;
}

export function resolveDashboardRange(query: DashboardQuery, now: Date = new Date()): ResolvedRange {
  const today = todayISO(now);
  const to = query.to ?? today;
  let from: string;
  if (query.from) {
    from = query.from;
  } else {
    const span = query.range === '7d' ? 7 : query.range === '90d' ? 90 : 30;
    from = addDaysISO(to, -(span - 1));
  }
  if (from > to) {
    throw AppError.unprocessable('The start date must be on or before the end date.', [
      { field: 'from', message: '"from" must be on or before "to".' },
    ]);
  }
  const days = calendarDaysBetween(from, to) + 1;
  if (days > 366) {
    throw AppError.unprocessable('Date ranges longer than 366 days are not supported.', [
      { field: 'from', message: 'Choose a range of 366 days or fewer.' },
    ]);
  }
  return { from, to, days };
}

/**
 * Aggregate the executive dashboard exclusively from live database records.
 * Empty tables yield zero metrics and zero-filled series; the frontend shows
 * empty states whenever a series has no underlying records.
 */
export async function getDashboard(query: DashboardQuery) {
  const range = resolveDashboardRange(query);
  const { from, to } = range;

  const [
    metricRow,
    registrationRows,
    appointmentRows,
    revenueRows,
    occupancyRows,
    todayAppointments,
    upcomingOperations,
    recentAdmissions,
    cabins,
    recentActivity,
  ] = await Promise.all([
    repo.getDashboardMetrics(from, to),
    repo.getPatientRegistrationCounts(from, to),
    repo.getAppointmentTrend(from, to),
    repo.getRevenueTrend(from, to),
    repo.getCabinOccupancyByType(),
    repo.getTodayAppointments(),
    repo.getUpcomingOperations(),
    repo.getRecentAdmissions(),
    repo.getCabinOverview(),
    repo.getRecentActivity(),
  ]);

  const dates = enumerateDates(from, to);
  const registrationMap = new Map(registrationRows.map((row) => [row.date, Number(row.count)]));
  const appointmentMap = new Map(appointmentRows.map((row) => [row.date, row]));
  const revenueMap = new Map(revenueRows.map((row) => [row.date, String(row.collected)]));

  const patientRegistrations = dates.map((date) => ({ date, count: registrationMap.get(date) ?? 0 }));
  const appointmentsTrend = dates.map((date) => {
    const row = appointmentMap.get(date);
    return {
      date,
      total: Number(row?.total ?? 0),
      completed: Number(row?.completed ?? 0),
      cancelled: Number(row?.cancelled ?? 0),
    };
  });
  const revenueTrend = dates.map((date) => ({ date, collected: revenueMap.get(date) ?? '0.00' }));

  const typeOrder = ['general', 'vip', 'icu'] as const;
  const cabinOccupancy = typeOrder.map((cabinType) => {
    const entry = { cabinType, total: 0, available: 0, occupied: 0, maintenance: 0 };
    for (const row of occupancyRows) {
      if (row.cabinType === cabinType) entry[row.status as 'available' | 'occupied' | 'maintenance'] += Number(row.total);
    }
    entry.total = entry.available + entry.occupied + entry.maintenance;
    return entry;
  });

  const availableCabins = Number(metricRow?.availableCabins ?? 0);
  const occupiedCabins = Number(metricRow?.occupiedCabins ?? 0);
  const maintenanceCabins = Number(metricRow?.maintenanceCabins ?? 0);

  return {
    range,
    metrics: {
      totalPatients: Number(metricRow?.totalPatients ?? 0),
      totalDoctors: Number(metricRow?.totalDoctors ?? 0),
      todaysAppointments: Number(metricRow?.todaysAppointments ?? 0),
      admittedPatients: Number(metricRow?.admittedPatients ?? 0),
      availableCabins,
      occupiedCabins,
      maintenanceCabins,
      totalCabins: availableCabins + occupiedCabins + maintenanceCabins,
      upcomingOperations: Number(metricRow?.upcomingOperations ?? 0),
      outstandingPayments: String(metricRow?.outstandingPayments ?? '0.00'),
      collectedRevenue: String(metricRow?.collectedRevenue ?? '0.00'),
    },
    charts: {
      patientRegistrations,
      appointments: appointmentsTrend,
      revenue: revenueTrend,
      cabinOccupancy,
    },
    todayAppointments,
    upcomingOperations,
    recentAdmissions,
    cabins,
    recentActivity,
  };
}

/** Dedicated, database-driven workspace for a Doctor user (scoped to the linked doctor). */
export async function getDoctorDashboard(doctorId: number) {
  const doctor = await doctorRepo.findDoctorById(doctorId);
  if (!doctor) throw AppError.forbidden('Your account is not linked to a valid clinical doctor record.', 'DOCTOR_LINK_INVALID');
  const [metricsRow, todayAppointments, upcomingOperations, currentInpatients, draftConsultations, recentPatients] = await Promise.all([
    repo.getDoctorDashboardMetrics(doctorId),
    repo.getDoctorTodayAppointments(doctorId),
    repo.getDoctorUpcomingOperations(doctorId),
    repo.getDoctorCurrentInpatients(doctorId),
    repo.getDoctorDraftConsultations(doctorId),
    repo.getDoctorRecentPatients(doctorId),
  ]);
  return {
    doctor: {
      id: doctor.id,
      doctorCode: doctor.doctorCode,
      fullName: doctor.fullName,
      licenseNumber: doctor.licenseNumber,
      departmentId: doctor.departmentId,
      departmentName: doctor.departmentName,
      departmentCode: doctor.departmentCode,
      specialization: doctor.specialization,
      qualifications: doctor.qualifications,
      photoPath: doctor.photoPath,
      availabilityStatus: doctor.availabilityStatus,
      joinedDate: doctor.joinedDate,
    },
    metrics: metricsRow,
    todayAppointments,
    upcomingOperations,
    currentInpatients,
    draftConsultations,
    recentPatients,
  };
}
