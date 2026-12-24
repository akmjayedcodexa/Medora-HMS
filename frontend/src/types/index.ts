export type UserRole = 'admin' | 'staff' | 'doctor';
export type UserStatus = 'pending' | 'active' | 'blocked' | 'rejected';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  [key: string]: unknown;
}

export interface ListResult<T> {
  data: T[];
  meta: PageMeta;
}

// ---------------------------------------------------------------------------
// Auth & users
// ---------------------------------------------------------------------------
export interface UserPublic {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  photoPath: string | null;
  doctorId: number | null;
  doctorName: string | null;
  doctorCode: string | null;
  doctorSpecialization: string | null;
  approvedBy: number | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  mfaEnrolledAt: string | null;
}

export interface AuthResponse {
  user: UserPublic;
  accessToken: string;
  passwordChangeRequired?: boolean;
}

export interface DemoAccountHint {
  label: string;
  email: string;
  password: string;
  detail: string;
}

export interface AuthConfigResponse {
  registrationEnabled: boolean;
  emailPasswordRecoveryEnabled: boolean;
}

export type LoginResponse =
  | AuthResponse
  | { mfaRequired: true; challengeToken: string; expiresAt: string }
  | { mfaEnrollmentRequired: true; enrollmentToken: string; expiresAt: string };

export interface MfaSetupResponse {
  manualKey: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

export interface UserListMeta extends PageMeta {
  counts: Record<UserStatus, number>;
}

// ---------------------------------------------------------------------------
// Departments & doctors
// ---------------------------------------------------------------------------
export interface Department {
  id: number;
  name: string;
  code: string;
  description: string | null;
  location: string | null;
  phone: string | null;
  doctorCount: number;
  createdAt: string;
  updatedAt: string;
}

export type DoctorAvailability = 'available' | 'on_leave' | 'unavailable';

export interface Doctor {
  id: number;
  doctorCode: string;
  fullName: string;
  licenseNumber: string;
  departmentId: number;
  departmentName: string;
  departmentCode: string;
  specialization: string;
  qualifications: string;
  /** Relative URL of the profile photo (served from /uploads/doctors) or null. */
  photoPath: string | null;
  email: string | null;
  phone: string;
  availabilityStatus: DoctorAvailability;
  joinedDate: string;
  isArchived: boolean;
  archivedAt: string | null;
  totalAppointments: number;
  totalOperations: number;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorStats {
  totalAppointments: number;
  completedAppointments: number;
  upcomingAppointments: number;
  totalOperations: number;
  scheduledOperations: number;
  activeAdmissions: number;
}

export interface DoctorScheduleAppointment {
  id: number;
  appointmentCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: string;
  reason: string;
  patientName: string;
  patientCode: string;
  patientId: number;
}

export interface DoctorScheduleOperation {
  id: number;
  operationCode: string;
  operationName: string;
  operationDate: string;
  startTime: string;
  endTime: string;
  status: string;
  patientName: string;
  patientCode: string;
  patientId: number;
}

export interface DoctorDetail extends Doctor {
  stats: DoctorStats;
  upcomingAppointments: DoctorScheduleAppointment[];
  upcomingOperations: DoctorScheduleOperation[];
}

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------
export type PatientStatus = 'active' | 'admitted' | 'discharged' | 'archived';
export type PatientGender = 'male' | 'female' | 'other';
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown';

export interface Patient {
  id: number;
  patientCode: string;
  fullName: string;
  dateOfBirth: string;
  gender: PatientGender;
  phone: string;
  email: string | null;
  address: string;
  bloodGroup: BloodGroup;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  photoPath: string | null;
  allergies: string | null;
  existingConditions: string | null;
  medicalHistory: string | null;
  clinicalVersion: number;
  status: PatientStatus;
  archivedAt: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface PatientAppointment {
  id: number;
  appointmentCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: 'scheduled' | 'completed' | 'cancelled' | 'no_show';
  reason: string;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  departmentId: number;
  departmentName: string;
}

export interface PatientAdmission {
  id: number;
  admissionCode: string;
  admittedAt: string;
  expectedDischargeDate: string | null;
  dischargedAt: string | null;
  status: 'admitted' | 'discharged';
  admissionReason: string;
  /** Clinical notes omitted for non-clinical staff responses. */
  notes?: string | null;
  dischargeNotes?: string | null;
  cabinId: number;
  cabinNumber: string;
  cabinType: 'general' | 'vip' | 'icu';
  floor: number;
  /** Present for admin/staff; omitted for Doctor responses. */
  dailyRate?: string;
  doctorId: number;
  doctorName: string;
  /** Financial links are present for admin/staff and omitted for Doctor responses. */
  invoiceId?: number | null;
  invoiceNumber?: string | null;
  invoiceStatus?: 'unpaid' | 'paid' | null;
}

export interface PatientOperation {
  id: number;
  operationCode: string;
  operationName: string;
  operationDate: string;
  startTime: string;
  endTime: string;
  /** Present for admin/staff; omitted for Doctor responses. */
  cost?: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  /** Clinical notes omitted for non-clinical staff responses. */
  notes?: string | null;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
}

export interface PatientDetail extends Patient {
  appointments: PatientAppointment[];
  admissions: PatientAdmission[];
  operations: PatientOperation[];
  invoices: Invoice[];
  consultations: Consultation[];
}

export interface ClinicalSummaryPayload {
  version: number;
  allergies?: string | null;
  existingConditions?: string | null;
  medicalHistory?: string | null;
}

// ---------------------------------------------------------------------------
// Consultation notes & clinical history
// ---------------------------------------------------------------------------
export type ConsultationStatus = 'draft' | 'finalized';

export interface ConsultationRevision {
  id: number;
  version: number;
  reason: string;
  changedBy: number | null;
  changedByName: string | null;
  changedAt: string;
  snapshot: {
    appointmentId?: number | null;
    admissionId?: number | null;
    consultationAt?: string;
    chiefComplaint?: string;
    clinicalObservations?: string | null;
    diagnosis?: string | null;
    treatmentPlan?: string | null;
    followUpDate?: string | null;
    additionalNotes?: string | null;
    status?: string;
    finalizedAt?: string | null;
  };
}

export interface Consultation {
  id: number;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  doctorPhotoPath: string | null;
  appointmentId: number | null;
  appointmentCode: string | null;
  admissionId: number | null;
  admissionCode: string | null;
  consultationAt: string;
  chiefComplaint: string;
  clinicalObservations: string | null;
  diagnosis: string | null;
  treatmentPlan: string | null;
  followUpDate: string | null;
  additionalNotes: string | null;
  status: ConsultationStatus;
  finalizedAt: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
  revisions?: ConsultationRevision[];
}

export interface ConsultationPayload {
  appointmentId?: number | null;
  admissionId?: number | null;
  consultationAt: string;
  chiefComplaint: string;
  clinicalObservations?: string | null;
  diagnosis?: string | null;
  treatmentPlan?: string | null;
  followUpDate?: string | null;
  additionalNotes?: string | null;
}

export interface CreateConsultationPayload extends ConsultationPayload {
  patientId: number;
  status?: ConsultationStatus;
}

export interface AmendConsultationPayload extends ConsultationPayload {
  amendmentReason: string;
}

export interface PatientSummary extends Record<string, number> {
  active: number;
  admitted: number;
  discharged: number;
  archived: number;
  totalRegistered: number;
}

// ---------------------------------------------------------------------------
// Appointments
// ---------------------------------------------------------------------------
export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled' | 'no_show';

export interface Appointment {
  id: number;
  appointmentCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhone: string;
  patientPhotoPath?: string | null;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  departmentId: number;
  departmentName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string;
  /** Omitted for non-clinical staff responses. */
  notes?: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentPayload {
  patientId: number;
  doctorId: number;
  appointmentDate: string;
  startTime: string;
  durationMinutes: number;
  reason: string;
  notes?: string | null;
}

// ---------------------------------------------------------------------------
// Cabins & admissions
// ---------------------------------------------------------------------------
export type CabinType = 'general' | 'vip' | 'icu';
export type CabinStatus = 'available' | 'occupied' | 'maintenance';

export interface Cabin {
  id: number;
  cabinNumber: string;
  floor: number;
  cabinType: CabinType;
  /** Present for admin/staff; omitted for Doctor responses. */
  dailyRate?: string;
  status: CabinStatus;
  notes: string | null;
  admissionCount: number;
  activeAdmissionCode: string | null;
  occupantName: string | null;
  occupiedSince: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CabinTypeSummary {
  cabinType: CabinType;
  total: number;
  available: number;
  occupied: number;
  maintenance: number;
}

export interface CabinSummary {
  total: number;
  available: number;
  occupied: number;
  maintenance: number;
  occupancyRate: number;
  byType: CabinTypeSummary[];
  floors: number[];
}

export interface CabinPayload {
  cabinNumber: string;
  floor: number;
  cabinType: CabinType;
  dailyRate: string;
  notes?: string | null;
  status?: 'available' | 'maintenance';
}

export interface Admission {
  id: number;
  admissionCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhone: string;
  patientPhotoPath?: string | null;
  cabinId: number;
  cabinNumber: string;
  cabinType: CabinType;
  floor: number;
  /** Present for admin/staff; omitted for Doctor responses. */
  dailyRate?: string;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  admittedAt: string;
  expectedDischargeDate: string | null;
  dischargedAt: string | null;
  status: 'admitted' | 'discharged';
  admissionReason: string;
  /** Clinical notes omitted for non-clinical staff responses. */
  notes?: string | null;
  dischargeNotes?: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  /** Financial links are present for admin/staff and omitted for Doctor responses. */
  invoiceId?: number | null;
  invoiceNumber?: string | null;
  invoiceStatus?: 'unpaid' | 'paid' | null;
}

export interface AdmissionPayload {
  patientId: number;
  cabinId: number;
  doctorId: number;
  expectedDischargeDate?: string | null;
  admissionReason: string;
  notes?: string | null;
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------
export type OperationStatus = 'scheduled' | 'completed' | 'cancelled';

export interface Operation {
  id: number;
  operationCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath?: string | null;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  operationName: string;
  operationDate: string;
  startTime: string;
  endTime: string;
  /** Present for admin/staff; omitted for Doctor responses. */
  cost?: string;
  status: OperationStatus;
  /** Clinical notes omitted for non-clinical staff responses. */
  notes?: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OperationPayload {
  patientId: number;
  doctorId: number;
  operationName: string;
  operationDate: string;
  startTime: string;
  durationMinutes: number;
  cost: string;
  notes?: string | null;
}

// ---------------------------------------------------------------------------
// Billing
// ---------------------------------------------------------------------------
export type InvoiceCategory = 'cabin' | 'operation' | 'additional_service';
export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'insurance';
export type BillingFilterStatus = 'unpaid' | 'paid' | 'overdue';

export interface InvoiceItem {
  id: number;
  invoiceId: number;
  category: InvoiceCategory;
  description: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  sourceType: 'manual' | 'admission' | 'operation';
  sourceId: number | null;
}

export interface InvoicePayment {
  id: number;
  invoiceId: number;
  amount: string;
  paymentMethod: PaymentMethod;
  reference: string | null;
  receivedBy: number | null;
  receivedByName: string | null;
  paidAt: string;
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath?: string | null;
  admissionId: number | null;
  admissionCode: string | null;
  status: 'unpaid' | 'paid';
  issuedDate: string;
  dueDate: string;
  paidAt: string | null;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDetail extends Invoice {
  patientPhone: string;
  patientEmail: string | null;
  patientAddress: string;
  admittedAt: string | null;
  dischargedAt: string | null;
  cabinNumber: string | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  items: InvoiceItem[];
  payments: InvoicePayment[];
}

export interface InvoiceItemPayload {
  category: InvoiceCategory;
  description: string;
  quantity: number;
  unitPrice: string;
}

export interface InvoiceCreatePayload {
  patientId: number;
  admissionId?: number | null;
  dueDate: string;
  notes?: string | null;
  includeCabinCharge: boolean;
  includeOperationCharges: boolean;
  items: InvoiceItemPayload[];
}

export interface InvoiceUpdatePayload {
  dueDate: string;
  notes?: string | null;
  items: InvoiceItemPayload[];
}

export interface InvoiceSummary {
  totalInvoices: number;
  totalBilled: string;
  totalCollected: string;
  totalOutstanding: string;
  unpaidCount: number;
  overdueCount: number;
}

export interface PaymentHistory {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  amount: string;
  paymentMethod: PaymentMethod;
  reference: string | null;
  receivedByName: string | null;
  paidAt: string;
}

// ---------------------------------------------------------------------------
// Audit, notifications and search
// ---------------------------------------------------------------------------
export interface ActivityLog {
  id: number;
  userId: number | null;
  userName: string | null;
  userEmail: string | null;
  userRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  description: string;
  ipAddress: string | null;
  userPhotoPath?: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface SearchHit {
  id: number;
  title: string;
  subtitle: string;
  link: string;
  photoKind?: 'patient' | 'doctor';
  photoPath?: string | null;
  entityId?: number;
}

export interface GlobalSearchResults {
  patients: SearchHit[];
  doctors: SearchHit[];
  invoices: SearchHit[];
  cabins: SearchHit[];
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
export interface DashboardMetrics {
  totalPatients: number;
  totalDoctors: number;
  todaysAppointments: number;
  admittedPatients: number;
  availableCabins: number;
  occupiedCabins: number;
  maintenanceCabins: number;
  totalCabins: number;
  upcomingOperations: number;
  outstandingPayments: string;
  collectedRevenue: string;
}

export interface DashboardAppointment {
  id: number;
  appointmentCode: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string;
  patientId: number;
  patientName: string;
  patientCode: string;
  doctorName: string;
  departmentName: string;
}

export interface DashboardOperation {
  id: number;
  operationCode: string;
  operationName: string;
  operationDate: string;
  startTime: string;
  endTime: string;
  status: OperationStatus;
  cost: string;
  patientId: number;
  patientName: string;
  patientCode: string;
  doctorName: string;
}

export interface DashboardAdmission {
  id: number;
  admissionCode: string;
  admittedAt: string;
  dischargedAt: string | null;
  status: 'admitted' | 'discharged';
  patientId: number;
  patientName: string;
  patientCode: string;
  cabinNumber: string;
  cabinType: CabinType;
  doctorName: string;
}

export interface DashboardCabin {
  id: number;
  cabinNumber: string;
  floor: number;
  cabinType: CabinType;
  dailyRate: string;
  status: CabinStatus;
}

export interface DashboardActivity {
  id: number;
  action: string;
  resourceType: string;
  resourceId: string | null;
  description: string;
  createdAt: string;
  userName: string | null;
}

export interface DashboardData {
  range: { from: string; to: string; days: number };
  metrics: DashboardMetrics;
  charts: {
    patientRegistrations: { date: string; count: number }[];
    appointments: { date: string; total: number; completed: number; cancelled: number }[];
    revenue: { date: string; collected: string }[];
    cabinOccupancy: { cabinType: CabinType; total: number; available: number; occupied: number; maintenance: number }[];
  };
  todayAppointments: DashboardAppointment[];
  upcomingOperations: DashboardOperation[];
  recentAdmissions: DashboardAdmission[];
  cabins: DashboardCabin[];
  recentActivity: DashboardActivity[];
}

// ---------------------------------------------------------------------------
// Doctor workspace dashboard
// ---------------------------------------------------------------------------
export interface DoctorDashboardMetrics {
  todayAppointments: number;
  assignedPatients: number;
  currentInpatients: number;
  upcomingOperations: number;
  draftConsultations: number;
}

export interface DoctorDashboardAppointment {
  id: number;
  appointmentCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
}

export interface DoctorDashboardOperation {
  id: number;
  operationCode: string;
  operationName: string;
  operationDate: string;
  startTime: string;
  endTime: string;
  status: OperationStatus;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
}

export interface DoctorDashboardInpatient {
  id: number;
  admissionCode: string;
  admittedAt: string;
  expectedDischargeDate: string | null;
  admissionReason: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
  cabinNumber: string;
  cabinType: CabinType;
  floor: number;
}

export interface DoctorDashboardDraft {
  id: number;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
  consultationAt: string;
  chiefComplaint: string;
}

export interface DoctorDashboardPatient {
  id: number;
  patientCode: string;
  fullName: string;
  status: PatientStatus;
  phone: string;
  photoPath: string | null;
}

export interface DoctorDashboardData {
  doctor: {
    id: number;
    doctorCode: string;
    fullName: string;
    licenseNumber: string;
    departmentId: number;
    departmentName: string;
    departmentCode: string;
    specialization: string;
    qualifications: string;
    photoPath: string | null;
    availabilityStatus: DoctorAvailability;
    joinedDate: string;
  };
  metrics: DoctorDashboardMetrics;
  todayAppointments: DoctorDashboardAppointment[];
  upcomingOperations: DoctorDashboardOperation[];
  currentInpatients: DoctorDashboardInpatient[];
  draftConsultations: DoctorDashboardDraft[];
  recentPatients: DoctorDashboardPatient[];
}
