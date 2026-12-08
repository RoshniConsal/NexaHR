import { Injectable, inject } from '@angular/core';
import {
  HttpClient,
  HttpParams,
} from '@angular/common/http';
import { Observable } from 'rxjs';

import {
  API_BASE_URL,
} from '../../../core/config/api.config';

import type {
  AttendancePageResponse,
  AttendanceQuery,
  AttendanceSessionResponse,
  ClockInRequest,
  ClockOutRequest,
} from './attendance.models';

import type {
  EmployeeDirectoryResult,
} from './attendance-identity.models';

@Injectable({ providedIn: 'root' })
export class AttendanceApiService {
  private readonly http = inject(HttpClient);

  private readonly base =
    `${API_BASE_URL}/attendance`;

  clockIn(
    request: ClockInRequest,
  ): Observable<AttendanceSessionResponse> {
    return this.http.post<AttendanceSessionResponse>(
      `${this.base}/clock-in`,
      request,
    );
  }

  clockOut(
    request: ClockOutRequest,
  ): Observable<AttendanceSessionResponse> {
    return this.http.post<AttendanceSessionResponse>(
      `${this.base}/clock-out`,
      request,
    );
  }

  getAttendance(
    query: AttendanceQuery = {},
  ): Observable<AttendancePageResponse> {
    let params = new HttpParams();

    for (const [key, value] of Object.entries(query)) {
      if (
        value !== undefined
        && value !== null
        && value !== ''
      ) {
        params = params.set(key, String(value));
      }
    }

    return this.http.get<AttendancePageResponse>(
      this.base,
      { params },
    );
  }

  getAttendanceById(
    attendanceId: string,
  ): Observable<AttendanceSessionResponse> {
    return this.http.get<AttendanceSessionResponse>(
      `${this.base}/${encodeURIComponent(attendanceId)}`,
    );
  }

  getEmployeeDirectory(
    page: number,
    pageSize = 100,
  ): Observable<EmployeeDirectoryResult> {
    return this.http.get<EmployeeDirectoryResult>(
      `${API_BASE_URL}/employees`,
      {
        params: new HttpParams()
          .set('page', page)
          .set('pageSize', pageSize),
      },
    );
  }
}
