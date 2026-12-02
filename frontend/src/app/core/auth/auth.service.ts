import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Observable, catchError, finalize, map, of,
  shareReplay, switchMap, tap, throwError, timeout
} from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { APP_ROLES, LoginResponse, UserProfile } from './auth.models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  // Auth calls bypass the bearer interceptor to avoid refresh loops.
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly profileState = signal<UserProfile | null>(null);
  private session: LoginResponse | null = null;
  private refreshInFlight: Observable<string> | null = null;

  readonly profile = this.profileState.asReadonly();
  readonly isAuthenticated = computed(() => this.profileState() !== null);

  login(email: string, password: string): Observable<UserProfile> {
    this.clear();

    return this.http.post<LoginResponse>(
      `${API_BASE_URL}/auth/login`,
      { email: email.trim(), password }
    ).pipe(
      tap(response => {
        this.validateSession(response);
        this.session = response;
        this.persistRefreshToken();
      }),
      switchMap(response =>
        this.http.get<UserProfile>(`${API_BASE_URL}/me`, {
          headers: this.headers(response.accessToken)
        })
      ),
      tap(profile => {
        if (
          !profile.isActive ||
          !profile.emailConfirmed ||
          profile.userId !== this.session?.userId ||
          profile.role !== this.session?.roles[0]
        ) {
          throw new Error('Account verification failed. Please sign in again.');
        }

        this.profileState.set(profile);
      }),
      catchError(error => {
        this.clear();
        return throwError(() => error);
      })
    );
  }

  accessToken(): Observable<string | null> {
    if (!this.session) return of(null);

    const expires = Date.parse(this.session.expiresAtUtc);
    if (Number.isFinite(expires) && expires > Date.now() + 30000) {
      return of(this.session.accessToken);
    }

    return this.refresh();
  }


  restore(): Observable<UserProfile | null> {
    let refreshToken: string | null = null;

    try {
      refreshToken = sessionStorage.getItem('hr360.refresh.v1');
    } catch {
      return of(null);
    }

    if (!refreshToken) return of(null);

    return this.http.post<LoginResponse>(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken }
    ).pipe(
      timeout(15000),
      tap(response => {
        this.validateSession(response);
        this.session = response;
        this.persistRefreshToken();
      }),
      switchMap(response =>
        this.http.get<UserProfile>(`${API_BASE_URL}/me`, {
          headers: this.headers(response.accessToken)
        }).pipe(timeout(15000))
      ),
      tap(profile => {
        if (
          !profile.isActive ||
          !profile.emailConfirmed ||
          profile.userId !== this.session?.userId ||
          profile.role !== this.session?.roles[0]
        ) {
          throw new Error('Stored session is unavailable.');
        }

        this.profileState.set(profile);
      }),
      catchError(() => {
        this.clear();
        return of(null);
      })
    );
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
    if (!this.session) {
      this.clear();
      return of(undefined);
    }

    return this.accessToken().pipe(
      switchMap(token => {
        if (!token) return of(undefined);
        return this.http.post<void>(
          `${API_BASE_URL}/auth/logout`,
          null,
          { headers: this.headers(token) }
        );
      }),
      finalize(() => this.clear())
    );
  }

  clear(): void {
    try {
      sessionStorage.removeItem('hr360.refresh.v1');
    } catch {
      // Browser storage may be unavailable.
    }
    this.session = null;
    this.profileState.set(null);
  }

  private refresh(): Observable<string> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const previous = this.session;
    if (!previous) return throwError(() => new Error('Please sign in.'));

    this.refreshInFlight = this.http.post<LoginResponse>(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken: previous.refreshToken }
    ).pipe(
      tap(response => {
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
        if (this.session === previous) this.clear();
        return throwError(() => error);
      }),
      finalize(() => { this.refreshInFlight = null; }),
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
