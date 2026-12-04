import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_BASE_URL } from '../../../core/config/api.config';
import { CompleteOnboardingTaskRequest, EmployeeOnboardingResponse, OnboardingCompletionResponse, OnboardingPage, OnboardingQuery } from './onboarding.models';

@Injectable({ providedIn: 'root' })
export class OnboardingApiService {
  private readonly http = inject(HttpClient);

  list(query: OnboardingQuery = {}) {
    let params = new HttpParams().set('page', query.page ?? 1).set('pageSize', query.pageSize ?? 20);
    for (const key of ['employeeId', 'departmentId', 'status', 'ownerRole'] as const) {
      const value = query[key];
      if (value) params = params.set(key, value);
    }
    return this.http.get<OnboardingPage>(API_BASE_URL + '/onboarding', { params });
  }

  getEmployee(employeeId: string) {
    return this.http.get<EmployeeOnboardingResponse>(
      API_BASE_URL + '/employees/' + encodeURIComponent(employeeId) + '/onboarding',
    );
  }

  complete(taskId: string, request: CompleteOnboardingTaskRequest) {
    return this.http.put<OnboardingCompletionResponse>(
      API_BASE_URL + '/onboarding-tasks/' + encodeURIComponent(taskId) + '/completion', request,
    );
  }
}
