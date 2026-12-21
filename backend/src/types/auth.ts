export type UserRole = 'admin' | 'staff';
export type UserStatus = 'pending' | 'active' | 'blocked' | 'rejected';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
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
  lastLoginAt: string | null;
  createdAt: string;
}
