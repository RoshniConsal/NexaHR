import type { UserProfile } from '../../../core/auth/auth.models';

export interface MyProfileResponse extends UserProfile {
  createdAtUtc: string;
  updatedAtUtc: string | null;
}

export interface UpdateMyProfileRequest {
  fullName?: string | null;
  phoneNumber?: string | null;
}

export interface UpdateMyProfileResponse {
  success: boolean;
  message: string;
  profile: MyProfileResponse | null;
  errors: string[];
}
