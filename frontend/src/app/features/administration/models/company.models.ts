export interface CompanySettingsResponse {
  companyName: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  businessTimeZone: string;
  isConfigured: boolean;
  updatedAtUtc: string | null;
  rowVersion: string | null;
}

export interface UpdateCompanySettingsRequest {
  companyName: string;
  supportEmail?: string | null;
  supportPhone?: string | null;
  rowVersion?: string | null;
}

export interface CompanySettingsOperationResponse {
  success: boolean;
  code: string;
  message: string;
  settings: CompanySettingsResponse | null;
}

export interface SupportContactResponse {
  isConfigured: boolean;
  supportEmail: string | null;
  supportPhone: string | null;
  message: string;
}
