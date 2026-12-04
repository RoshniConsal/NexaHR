export type ApplicationWorkEmailVerificationStatus = 'Pending' | 'Confirmed';

export interface RequestApplicationWorkEmailVerificationRequest {
  workEmail: string;
  offerVersionId: string;
  applicationRowVersion: string;
}

export interface ApplicationWorkEmailVerificationResponse {
  verificationId: string;
  applicationId: string;
  offerVersionId: string;
  status: ApplicationWorkEmailVerificationStatus;
  createdAtUtc: string;
  expiresAtUtc: string;
  confirmedAtUtc: string | null;
}

export interface ConfirmApplicationWorkEmailVerificationRequest {
  token: string;
}

export interface ConfirmApplicationWorkEmailVerificationResponse {
  applicationId: string;
  verified: true;
}

export interface ActivateEmployeeRequest {
  offerVersionId: string;
  workEmailVerificationId: string;
  employeeNumber: string;
  departmentId: string;
  designation: string;
  /** DateOnly in YYYY-MM-DD format. */
  joiningDate: string;
  applicationRowVersion: string;
  /** Token from the accepted issued version, distinct from the offer-level token. */
  offerVersionRowVersion: string;
}

export interface EmployeeActivationResponse {
  activationId: string;
  applicationId: string;
  offerVersionId: string;
  employeeId: string;
  userId: string;
  employeeNumber: string;
  applicationStage: 'Hired';
  role: 'Employee';
  joiningDate: string;
  activatedAtUtc: string;
  allocatedOpeningNumber: number;
  onboardingTaskCount: number;
  isReplay: boolean;
}

/** Service failures from the activation controller. */
export interface ActivationErrorResponse {
  errorCode: string | null;
  message: string | null;
}

/** Model-binding failures use ASP.NET validation problem details. */
export interface ActivationValidationProblem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors: Readonly<Record<string, readonly string[]>>;
}
