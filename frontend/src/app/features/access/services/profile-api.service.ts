import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import {
  MyProfileResponse,
  UpdateMyProfileRequest,
  UpdateMyProfileResponse,
} from '../models/profile.models';

@Injectable({ providedIn: 'root' })
export class ProfileApiService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = `${API_BASE_URL}/me`;

  getMyProfile(): Observable<MyProfileResponse> {
    return this.http.get<MyProfileResponse>(
      this.endpoint,
    );
  }

  updateMyProfile(
    request: UpdateMyProfileRequest,
  ): Observable<UpdateMyProfileResponse> {
    const body: UpdateMyProfileRequest = {};

    if (request.fullName !== undefined) {
      body.fullName = request.fullName;
    }

    if (request.phoneNumber !== undefined) {
      body.phoneNumber = request.phoneNumber;
    }

    return this.http.patch<UpdateMyProfileResponse>(
      this.endpoint,
      body,
    );
  }
}
