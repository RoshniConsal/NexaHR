export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface AuthOperationResponse {
  success: boolean;
  message: string;
  errors?: string[];
}

export interface RegisterResponse extends AuthOperationResponse {
  userId?: string | null;
}

export interface EmailRequest {
  email: string;
}

export interface VerifyEmailRequest extends EmailRequest {
  token: string;
}

export interface ResetPasswordRequest extends VerifyEmailRequest {
  newPassword: string;
  confirmPassword: string;
}
