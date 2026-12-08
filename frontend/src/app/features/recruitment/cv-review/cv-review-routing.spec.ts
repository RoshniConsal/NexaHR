
import { of as notificationOf } from 'rxjs';
import { NotificationApiService } from '../../access/services/notification-api.service';

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouteReuseStrategy } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../../app.routes';
import type { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { VacancyRouteReuseStrategy } from '../vacancies/vacancy-route-reuse.strategy';

const ID = '11111111-1111-4111-8111-111111111111';
const DETAILS = `/workspace/recruitment/applications/${ID}`;
const REVIEW = `${DETAILS}/cv-review`;
const API = `/api/v1/applications/${ID}`;
const OTHER = '22222222-2222-4222-8222-222222222222';

function loadDraftWorkspace(http: HttpTestingController, id: string): void {
  const base = `/api/v1/applications/${id}`;
  http.expectOne(`${base}/cv-review`).flush({
    applicationId: id,
    vacancyId: ID,
    applicationVacancyRevisionId: ID,
    reviewVacancyRevisionId: ID,
    applicationRowVersion: 'AAAAAAAAAAE=',
    stage: 'Applied',
    jobTitle: 'Test role',
    appliedAtUtc: '2026-12-02T12:00:00Z',
    document: {
      documentId: ID,
      version: 1,
      originalFileName: 'cv.pdf',
      scanStatus: 'Clean',
      uploadedAtUtc: '2026-12-02T12:00:00Z',
    },
    profileDefaults: {
      candidateUserId: ID,
      fullName: null,
      email: null,
      phoneNumber: null,
      skills: null,
      education: null,
      source: 'CandidateProfile',
    },
    duplicateFlags: {
      duplicateEmailFlag: false,
      duplicatePhoneFlag: false,
      source: 'ApplicationSubmission',
    },
    latestReview: null,
    latestExtraction: null,
  });
  http.expectOne(`${base}/extractions`).flush([]);
}

describe('CV Review route', () => {
  const profile = signal<UserProfile | null>(null);

  function signIn(role: AppRole): void {
    profile.set({
      userId: ID,
      fullName: 'Test user',
      email: 'test@example.test',
      phoneNumber: null,
      role,
      isActive: true,
      emailConfirmed: true,
    });
  }

  beforeEach(() => {
    profile.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: RouteReuseStrategy, useClass: VacancyRouteReuseStrategy },
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: NotificationApiService,
          useValue: {
            getNotifications: () => notificationOf({
              items: [],
              page: 1,
              pageSize: 1,
              totalCount: 0,
              unreadCount: 0,
            }),
          },
        },
        { provide: AuthService, useValue: { profile, isAuthenticated: () => profile() !== null } },
      ],
    });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it.each(['Candidate', 'CEO', 'Employee'] as const)('denies direct access to %s', async (role) => {
    signIn(role);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(REVIEW);
    expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    TestBed.inject(HttpTestingController).expectNone(`${API}/cv-review`);
  });

  it('requires sign-in for direct access', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(REVIEW);
    expect(TestBed.inject(Router).url).toBe('/login');
    TestBed.inject(HttpTestingController).expectNone(`${API}/cv-review`);
  });

  it('loads the lazy workspace for HR and requests workspace data', async () => {
    signIn('HRManager');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(REVIEW);
    expect(TestBed.inject(Router).url).toBe(REVIEW);
    expect(
      harness.routeNativeElement?.querySelector('app-cv-review-workspace h1')?.textContent,
    ).toBe('CV Review');
    TestBed.inject(HttpTestingController)
      .expectOne({ method: 'GET', url: `${API}/cv-review` })
      .flush(null, { status: 503, statusText: 'Unavailable' });
  });

  it('links the HR application details action to the workspace for the loaded application', async () => {
    signIn('HRManager');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(DETAILS);

    const http = TestBed.inject(HttpTestingController);
    http.expectOne(API).flush({
      applicationId: ID,
      documentId: ID,
      vacancyId: ID,
      vacancyRevisionId: ID,
      candidateUserId: ID,
      candidateName: 'Test candidate',
      jobTitle: 'Test job',
      stage: 'Applied',
      appliedAtUtc: '2026-12-02T12:00:00Z',
    });
    http
      .expectOne(`${API}/timeline`)
      .flush({ applicationId: ID, currentStage: 'Applied', events: [] });
    harness.detectChanges();

    const action = harness.routeNativeElement?.querySelector<HTMLAnchorElement>(
      `a[href="${REVIEW}"]`,
    );
    expect(action?.textContent?.trim()).toBe('CV Review');
    await harness.navigateByUrl(action!.getAttribute('href')!);
    expect(TestBed.inject(Router).url).toBe(REVIEW);
    http.expectOne(`${API}/cv-review`).flush(null, { status: 503, statusText: 'Unavailable' });
  });
  it('protects unsaved edits on same-route application changes and clears them after explicit navigation', async () => {
    signIn('HRManager');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(REVIEW);
    const http = TestBed.inject(HttpTestingController);
    loadDraftWorkspace(http, ID);
    harness.detectChanges();

    const name = harness.routeNativeElement?.querySelector<HTMLInputElement>(
      'app-cv-review-draft-editor input',
    );
    expect(name).toBeTruthy();
    name!.value = 'Private edited name';
    name!.dispatchEvent(new Event('input', { bubbles: true }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const otherRoute = `/workspace/recruitment/applications/${OTHER}/cv-review`;
    try {
      await harness.navigateByUrl(otherRoute);
      expect(confirm).toHaveBeenCalledOnce();
      expect(TestBed.inject(Router).url).toBe(REVIEW);
      http.expectNone(`/api/v1/applications/${OTHER}/cv-review`);

      confirm.mockReturnValue(true);
      await harness.navigateByUrl(otherRoute);
      loadDraftWorkspace(http, OTHER);
      harness.detectChanges();
      expect(TestBed.inject(Router).url).toBe(otherRoute);
      const newName = harness.routeNativeElement?.querySelector<HTMLInputElement>(
        'app-cv-review-draft-editor input',
      );
      expect(newName?.value).toBe('');
    } finally {
      confirm.mockRestore();
    }
  });
});
