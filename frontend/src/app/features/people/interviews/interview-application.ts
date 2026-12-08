import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api.config';

/** The subset of API-074 used by interview workflows. */
export interface InterviewApplication {
  applicationId: string;
  jobTitle: string;
  departmentName: string;
  stage: string;
  candidateName: string | null;
  rowVersion: string | null;
}

export function getInterviewApplication(
  http: HttpClient,
  applicationId: string,
): Observable<InterviewApplication> {
  return http.get<InterviewApplication>(
    `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}`,
  );
}
