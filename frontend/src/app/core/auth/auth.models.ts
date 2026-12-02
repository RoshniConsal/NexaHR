export const APP_ROLES = [
  'CEO', 'HRManager', 'Candidate', 'Employee'
] as const;

export type AppRole = typeof APP_ROLES[number];

export interface LoginResponse {
  success: boolean;
  message: string;
  userId: string;
  fullName: string;
  email: string;
  roles: string[];
  accessToken: string;
  refreshToken: string;
  expiresAtUtc: string;
}

export interface UserProfile {
  userId: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  role: AppRole;
  emailConfirmed: boolean;
  isActive: boolean;
}
