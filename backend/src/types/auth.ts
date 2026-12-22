export type UserRole = 'admin' | 'staff' | 'doctor';
export type UserStatus = 'pending' | 'active' | 'blocked' | 'rejected';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  doctorId: number | null;
  tokenVersion: number;
  jti: string;
  tokenExpiresAt: number;
}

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
}
