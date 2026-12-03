import { Injectable, inject } from '@angular/core';

import {
  HttpClient,
  HttpParams,
} from '@angular/common/http';

import {
  API_BASE_URL,
} from '../../../core/config/api.config';

import type {
  WorkCalendar,
  CalendarVersion,
  CalendarImpact,
  CalendarImpactRequest,
  CalendarChange,
  UpdateCalendarRequest,
  Holiday,
  CreateHolidayRequest,
  UpdateHolidayRequest,
  DeleteHolidayRequest,
} from './calendar.models';

@Injectable({ providedIn: 'root' })
export class CalendarApiService {
  private readonly http = inject(HttpClient);

  private readonly calendarUrl =
    `${API_BASE_URL}/work-calendar`;

  private readonly holidaysUrl =
    `${API_BASE_URL}/holidays`;

  getCalendar(businessDate?: string) {
    let params = new HttpParams();

    if (businessDate) {
      params = params.set('businessDate', businessDate);
    }

    return this.http.get<WorkCalendar>(
      this.calendarUrl,
      { params },
    );
  }

  updateCalendar(request: UpdateCalendarRequest) {
    return this.http.put<CalendarChange>(
      this.calendarUrl,
      request,
    );
  }

  getVersions() {
    return this.http.get<CalendarVersion[]>(
      `${this.calendarUrl}/versions`,
    );
  }

  previewImpact(request: CalendarImpactRequest) {
    return this.http.post<CalendarImpact>(
      `${this.calendarUrl}/impact-preview`,
      request,
    );
  }

  getHolidays(year: number) {
    return this.http.get<Holiday[]>(
      this.holidaysUrl,
      { params: { year } },
    );
  }

  createHoliday(request: CreateHolidayRequest) {
    return this.http.post<CalendarChange>(
      this.holidaysUrl,
      request,
    );
  }

  updateHoliday(
    id: string,
    request: UpdateHolidayRequest,
  ) {
    return this.http.patch<CalendarChange>(
      `${this.holidaysUrl}/${encodeURIComponent(id)}`,
      request,
    );
  }

  deleteHoliday(
    id: string,
    request: DeleteHolidayRequest,
  ) {
    return this.http.delete<CalendarChange>(
      `${this.holidaysUrl}/${encodeURIComponent(id)}`,
      { body: request },
    );
  }
}
