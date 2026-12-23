import { api } from './api';
import type {
  Admission,
  AdmissionPayload,
  Appointment,
  AppointmentPayload,
  AppointmentStatus,
  Cabin,
  CabinPayload,
  CabinSummary,
  Department,
  Doctor,
  DoctorAvailability,
  DoctorDetail,
  ListResult,
  Operation,
  OperationPayload,
  PageMeta,
  Patient,
  PatientDetail,
  Consultation,
  ConsultationPayload,
  CreateConsultationPayload,
  AmendConsultationPayload,
  PatientSummary,
  ClinicalSummaryPayload,
} from '../types';

export const departmentsApi = {
  async list(search?: string) {
    const { data } = await api.get('/departments', { params: search ? { search } : {} });
    return data.data as Department[];
  },
  async create(payload: { name: string; code: string; description?: string | null; location?: string | null; phone?: string | null }) {
    const { data } = await api.post('/departments', payload);
    return data.data as Department;
  },
  async update(id: number, payload: { name: string; code: string; description?: string | null; location?: string | null; phone?: string | null }) {
    const { data } = await api.put(`/departments/${id}`, payload);
    return data.data as Department;
  },
  async remove(id: number) {
    await api.delete(`/departments/${id}`);
  },
};

export interface DoctorPayload {
  fullName: string;
  licenseNumber: string;
  departmentId: number;
  specialization: string;
  qualifications: string;
  email?: string | null;
  phone: string;
  joinedDate: string;
  availabilityStatus?: DoctorAvailability;
}

export interface DoctorPhotoOptions {
  /** Optional replacement photo (JPEG, PNG or WebP, max 2 MB). */
  photo?: File | null;
  /** Clear the current photo when no new file is attached. */
  removePhoto?: boolean;
}

/** Build a multipart body so the optional photo travels with the regular fields. */
function buildDoctorFormData(payload: Record<string, unknown>, options: DoctorPhotoOptions = {}): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null) continue;
    form.append(key, String(value));
  }
  if (options.photo) form.append('photo', options.photo, options.photo.name);
  if (options.removePhoto) form.append('removePhoto', 'true');
  return form;
}

export const doctorsApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/doctors', { params });
    return {
      data: data.data as Doctor[],
      meta: data.meta as PageMeta & { summary: { total: number; available: number; onLeave: number; archived: number } },
    };
  },
  async get(id: number) {
    const { data } = await api.get(`/doctors/${id}`);
    return data.data as DoctorDetail;
  },
  async create(payload: DoctorPayload, photo?: File | null) {
    const { data } = await api.post('/doctors', photo ? buildDoctorFormData({ ...payload }, { photo }) : payload);
    return data.data as DoctorDetail;
  },
  async update(id: number, payload: Omit<DoctorPayload, 'availabilityStatus'>, options: DoctorPhotoOptions = {}) {
    const useMultipart = Boolean(options.photo || options.removePhoto);
    const { data } = await api.put(
      `/doctors/${id}`,
      useMultipart ? buildDoctorFormData({ ...payload }, options) : payload,
    );
    return data.data as DoctorDetail;
  },
  async changeAvailability(id: number, availabilityStatus: DoctorAvailability) {
    const { data } = await api.patch(`/doctors/${id}/availability`, { availabilityStatus });
    return data.data as DoctorDetail;
  },
  async archive(id: number) {
    await api.delete(`/doctors/${id}`);
  },
  async restore(id: number) {
    const { data } = await api.patch(`/doctors/${id}/restore`);
    return data.data as DoctorDetail;
  },
};

export interface PatientPayload {
  fullName: string;
  dateOfBirth: string;
  gender: 'male' | 'female' | 'other';
  phone: string;
  email?: string | null;
  address: string;
  bloodGroup?: string;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  allergies?: string | null;
  existingConditions?: string | null;
  medicalHistory?: string | null;
  expectedClinicalVersion?: number;
}

export interface PatientPhotoOptions {
  photo?: File | null;
  removePhoto?: boolean;
}
function buildPatientFormData(payload: Record<string, unknown>, options: PatientPhotoOptions = {}): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null) continue;
    form.append(key, String(value));
  }
  if (options.photo) form.append('photo', options.photo, options.photo.name);
  if (options.removePhoto) form.append('removePhoto', 'true');
  return form;
}

export const patientsApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/patients', { params });
    return {
      data: data.data as Patient[],
      meta: data.meta as PageMeta & { summary: PatientSummary },
    };
  },
  async get(id: number) {
    const { data } = await api.get(`/patients/${id}`);
    return data.data as PatientDetail;
  },
  async create(payload: PatientPayload, options: PatientPhotoOptions = {}) {
    const body = options.photo ? buildPatientFormData({ ...payload }, options) : payload;
    const { data } = await api.post('/patients', body);
    return data.data as PatientDetail;
  },
  async update(id: number, payload: PatientPayload, options: PatientPhotoOptions = {}) {
    const body = options.photo || options.removePhoto ? buildPatientFormData({ ...payload }, options) : payload;
    const { data } = await api.put(`/patients/${id}`, body);
    return data.data as PatientDetail;
  },
  async updateClinicalSummary(id: number, payload: ClinicalSummaryPayload) {
    const { data } = await api.patch(`/patients/${id}/clinical-summary`, payload);
    return data.data as PatientDetail;
  },
  async archive(id: number) {
    await api.delete(`/patients/${id}`);
  },
  async restore(id: number) {
    const { data } = await api.patch(`/patients/${id}/restore`);
    return data.data as PatientDetail;
  },
};

export const appointmentsApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/appointments', { params });
    return {
      data: data.data as Appointment[],
      meta: data.meta as PageMeta & { summary: { scheduled: number; completed: number; cancelled: number; noShow: number } },
    };
  },
  async get(id: number) {
    const { data } = await api.get(`/appointments/${id}`);
    return data.data as Appointment;
  },
  async create(payload: AppointmentPayload) {
    const { data } = await api.post('/appointments', payload);
    return data.data as Appointment;
  },
  async update(id: number, payload: AppointmentPayload) {
    const { data } = await api.put(`/appointments/${id}`, payload);
    return data.data as Appointment;
  },
  async changeStatus(id: number, status: Exclude<AppointmentStatus, 'scheduled'>) {
    const { data } = await api.patch(`/appointments/${id}/status`, { status });
    return data.data as Appointment;
  },
};

export const cabinsApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/cabins', { params });
    return { data: data.data as Cabin[], meta: data.meta as PageMeta & { summary: CabinSummary } };
  },
  async get(id: number) {
    const { data } = await api.get(`/cabins/${id}`);
    return data.data as Cabin;
  },
  async create(payload: CabinPayload) {
    const { data } = await api.post('/cabins', payload);
    return data.data as Cabin;
  },
  async update(id: number, payload: CabinPayload) {
    const { data } = await api.put(`/cabins/${id}`, payload);
    return data.data as Cabin;
  },
  async changeStatus(id: number, status: 'available' | 'maintenance') {
    const { data } = await api.patch(`/cabins/${id}/status`, { status });
    return data.data as Cabin;
  },
  async remove(id: number) {
    await api.delete(`/cabins/${id}`);
  },
};

export const admissionsApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/admissions', { params });
    return {
      data: data.data as Admission[],
      meta: data.meta as PageMeta & { summary: { admitted: number; discharged: number } },
    };
  },
  async create(payload: AdmissionPayload) {
    const { data } = await api.post('/admissions', payload);
    return data.data as Admission;
  },
  async discharge(id: number, dischargeNotes?: string | null) {
    const { data } = await api.post(`/admissions/${id}/discharge`, { dischargeNotes: dischargeNotes || null });
    return data.data as Admission;
  },
};

export const operationsApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/operations', { params });
    return {
      data: data.data as Operation[],
      meta: data.meta as PageMeta & {
        summary: { scheduled: number; completed: number; cancelled: number; completedValue?: string };
      },
    };
  },
  async create(payload: OperationPayload) {
    const { data } = await api.post('/operations', payload);
    return data.data as Operation;
  },
  async update(id: number, payload: OperationPayload) {
    const { data } = await api.put(`/operations/${id}`, payload);
    return data.data as Operation;
  },
  async changeStatus(id: number, status: 'completed' | 'cancelled') {
    const { data } = await api.patch(`/operations/${id}/status`, { status });
    return data.data as Operation;
  },
};

export const consultationsApi = {
  async list(params: Record<string, unknown>) {
    const { data } = await api.get('/consultations', { params });
    return {
      data: data.data as Consultation[],
      meta: data.meta as PageMeta,
    };
  },
  async get(id: number) {
    const { data } = await api.get(`/consultations/${id}`);
    return data.data as Consultation;
  },
  async create(payload: CreateConsultationPayload) {
    const { data } = await api.post('/consultations', payload);
    return data.data as Consultation;
  },
  async update(id: number, payload: ConsultationPayload) {
    const { data } = await api.put(`/consultations/${id}`, payload);
    return data.data as Consultation;
  },
  async finalize(id: number) {
    const { data } = await api.post(`/consultations/${id}/finalize`);
    return data.data as Consultation;
  },
  async amend(id: number, payload: AmendConsultationPayload) {
    const { data } = await api.post(`/consultations/${id}/amend`, payload);
    return data.data as Consultation;
  },
};
