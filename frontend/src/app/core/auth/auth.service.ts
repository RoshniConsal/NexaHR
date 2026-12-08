import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Observable, catchError, defer, finalize, map, of,
  shareReplay, switchMap, tap, throwError, timeout
} from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { APP_ROLES, LoginResponse, UserProfile } from './auth.models';

const AUTH_REQUEST_TIMEOUT_MS = 15000;

@Injectable({ providedIn: 'root' })
export class AuthService {
  // Auth calls bypass the bearer interceptor to avoid refresh loops.
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly profileState = signal<UserProfile | null>(null);
  private session: LoginResponse | null = null;
  private sessionGeneration = 0;
  private refreshInFlight: Observable<string> | null = null;

  readonly profile = this.profileState.asReadonly();
  readonly isAuthenticated = computed(() => this.profileState() !== null);

  login(email: string, password: string): Observable<UserProfile> {
    return defer(() => {
      this.clear();

      const generation = this.sessionGeneration;
      let verified = false;

      return this.http.post<LoginResponse>(
        `${API_BASE_URL}/auth/login`,
        { email: email.trim(), password }
      ).pipe(
        timeout(AUTH_REQUEST_TIMEOUT_MS),
        switchMap(response => {
          this.ensureCurrentGeneration(generation);
          this.validateSession(response);

          return this.http.get<UserProfile>(`${API_BASE_URL}/me`, {
            headers: this.headers(response.accessToken)
          }).pipe(
            timeout(AUTH_REQUEST_TIMEOUT_MS),
            map(profile => ({ response, profile }))
          );
        }),
        map(({ response, profile }) => {
          this.ensureCurrentGeneration(generation);

          if (
            !profile.isActive ||
            !profile.emailConfirmed ||
            profile.userId !== response.userId ||
            profile.role !== response.roles[0]
          ) {
            throw new Error(
              'Account verification failed. Please sign in again.'
            );
          }

          this.session = response;
          this.persistRefreshToken();
          this.profileState.set(profile);
          verified = true;

          return profile;
        }),
        finalize(() => {
          if (!verified) this.clearIfCurrent(generation);
        })
      );
    });
  }

  getSessionGeneration(): number {
    return this.sessionGeneration;
  }

  accessToken(): Observable<string | null> {
    return defer(() => {
      if (!this.session || !this.isAuthenticated()) {
        return of(null);
      }

      const expires = Date.parse(this.session.expiresAtUtc);

      if (Number.isFinite(expires) && expires > Date.now() + 30000) {
        return of(this.session.accessToken);
      }

      return this.refresh();
    });
  }

  restore(): Observable<UserProfile | null> {
    return defer(() => {
      if (this.isAuthenticated()) return of(this.profile());

      let refreshToken: string | null = null;

      try {
        refreshToken = sessionStorage.getItem('hr360.refresh.v1');
      } catch {
        return of(null);
      }

      if (!refreshToken) return of(null);

      this.clear();

      const generation = this.sessionGeneration;
      let verified = false;

      return this.http.post<LoginResponse>(
        `${API_BASE_URL}/auth/refresh`,
        { refreshToken }
      ).pipe(
        timeout(AUTH_REQUEST_TIMEOUT_MS),
        switchMap(response => {
          this.ensureCurrentGeneration(generation);
          this.validateSession(response);

          return this.http.get<UserProfile>(`${API_BASE_URL}/me`, {
            headers: this.headers(response.accessToken)
          }).pipe(
            timeout(AUTH_REQUEST_TIMEOUT_MS),
            map(profile => ({ response, profile }))
          );
        }),
        map(({ response, profile }) => {
          this.ensureCurrentGeneration(generation);

          if (
            !profile.isActive ||
            !profile.emailConfirmed ||
            profile.userId !== response.userId ||
            profile.role !== response.roles[0]
          ) {
            throw new Error('Stored session is unavailable.');
          }

          this.session = response;
          this.persistRefreshToken();
          this.profileState.set(profile);
          verified = true;

          return profile;
        }),
        catchError(() => {
          this.clearIfCurrent(generation);
          return of(null);
        }),
        finalize(() => {
          if (!verified) this.clearIfCurrent(generation);
        })
      );
    });
  }

  private persistRefreshToken(): void {
    try {
      if (this.session) {
        sessionStorage.setItem(
          'hr360.refresh.v1',
          this.session.refreshToken
        );
      }
    } catch {
      // If browser storage is unavailable, keep memory-only login.
    }
  }

  logout(): Observable<void> {
    return defer(() => {
      const generation = this.sessionGeneration;

      if (!this.session) {
        this.clear();
        return of(undefined);
      }

      return this.accessToken().pipe(
        switchMap(token => {
          this.ensureCurrentGeneration(generation);

          if (!token) {
            return throwError(
              () => new Error('Server sign-out could not be confirmed.')
            );
          }

          return this.http.post<void>(
            `${API_BASE_URL}/auth/logout`,
            null,
            { headers: this.headers(token) }
          ).pipe(timeout(AUTH_REQUEST_TIMEOUT_MS));
        }),
        map(result => {
          this.ensureCurrentGeneration(generation);
          return result;
        }),
        finalize(() => this.clearIfCurrent(generation))
      );
    });
  }

  clear(): void {
    this.sessionGeneration++;
    this.refreshInFlight = null;

    try {
      sessionStorage.removeItem('hr360.refresh.v1');
    } catch {
      // Browser storage may be unavailable.
    }
    this.session = null;
    this.profileState.set(null);
  }

  private ensureCurrentGeneration(generation: number): void {
    if (generation !== this.sessionGeneration) {
      throw new Error('Session changed. Please sign in again.');
    }
  }

  private clearIfCurrent(generation: number): void {
    if (generation === this.sessionGeneration) {
      this.clear();
    }
  }

  private refresh(): Observable<string> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const previous = this.session;
    const generation = this.sessionGeneration;

    if (!previous || !this.isAuthenticated()) {
      return throwError(() => new Error('Please sign in.'));
    }

    this.refreshInFlight = this.http.post<LoginResponse>(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken: previous.refreshToken }
    ).pipe(
      timeout(AUTH_REQUEST_TIMEOUT_MS),
      tap(response => {
        this.ensureCurrentGeneration(generation);
        this.validateSession(response);

        if (
          this.session !== previous ||
          response.userId !== previous.userId ||
          response.roles[0] !== previous.roles[0]
        ) {
          throw new Error('Session changed. Please sign in again.');
        }

        // Replace the rotated refresh token immediately.
        this.session = response;
        this.persistRefreshToken();
      }),
      map(response => response.accessToken),
      catchError(error => {
        if (this.session === previous) {
          this.clearIfCurrent(generation);
        }
        return throwError(() => error);
      }),
      finalize(() => {
        if (generation === this.sessionGeneration) {
          this.refreshInFlight = null;
        }
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );

    return this.refreshInFlight;
  }

  private validateSession(response: LoginResponse): void {
    if (
      !response.success ||
      !response.accessToken ||
      !response.refreshToken ||
      !response.userId ||
      !Number.isFinite(Date.parse(response.expiresAtUtc)) ||
      response.roles?.length !== 1 ||
      !APP_ROLES.some(role => role === response.roles[0])
    ) {
      throw new Error('Invalid sign-in response.');
    }
  }

  private headers(token: string): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }
}
