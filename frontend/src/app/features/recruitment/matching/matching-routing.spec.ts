
import { of as notificationOf } from 'rxjs';
import { NotificationApiService } from '../../access/services/notification-api.service';

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../../app.routes';
import type { UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { application, blank, ID, OTHER, profile, workspace } from './matching-test-data';

const base = '/workspace/recruitment';
const match = `${base}/applications/${ID}/matching`;
const catalogue = `${base}/skill-catalogue`;
const app = `/api/v1/applications/${ID}`;

describe('HRManager matching routes', () => {
  const active = signal<UserProfile | null>(null);
  beforeEach(() => {
    active.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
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
        {
          provide: AuthService,
          useValue: { profile: active, isAuthenticated: () => active() !== null },
        },
      ],
    });
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it.each(['Candidate', 'CEO', 'Employee'] as const)(
    'blocks both workspaces for %s',
    async (role) => {
      active.set({ ...profile, role });
      const harness = await RouterTestingHarness.create();
      for (const path of [match, catalogue]) {
        await harness.navigateByUrl(path);
        expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      }
    },
  );

  it('redirects anonymous access to sign-in', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(match);
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('loads matching for HR and links to the lazy catalogue workspace', async () => {
    active.set(profile);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(match);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(app).flush(application);
    http.expectOne(`${app}/cv-review`).flush(workspace);
    http.expectOne(`${app}/matches`).flush([]);
    http.expectOne('/api/v1/skill-catalogue').flush(blank);
    harness.detectChanges();
    const link = harness.routeNativeElement?.querySelector<HTMLAnchorElement>(
      `a[href="${catalogue}"]`,
    );
    expect(link?.textContent?.trim()).toBe('Skill catalogue');
    await harness.navigateByUrl(link!.getAttribute('href')!);
    http.expectOne('/api/v1/skill-catalogue').flush(blank);
    harness.detectChanges();
    expect(
      harness.routeNativeElement?.querySelector('app-skill-catalogue-workspace h1')?.textContent,
    ).toBe('Skill catalogue');
  });
  it('uses the actual route guard to protect an unpublished catalogue draft', async () => {
    active.set(profile);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(catalogue);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/v1/skill-catalogue').flush(blank);
    harness.detectChanges();
    const button = (name: string) =>
      [...harness.routeNativeElement!.querySelectorAll('button')].find(
        (item) => item.textContent?.trim() === name,
      )!;
    button('Edit catalogue draft').click();
    harness.detectChanges();
    button('Add canonical skill').click();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      await harness.navigateByUrl(match);
      expect(confirm).toHaveBeenCalledOnce();
      expect(TestBed.inject(Router).url).toBe(catalogue);
      http.expectNone(app);
    } finally {
      confirm.mockRestore();
    }
  });

  it('shows the matching action from the existing HR application details page', async () => {
    active.set(profile);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`${base}/applications/${ID}`);
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne(app)
      .flush({ ...application, candidateUserId: OTHER, appliedAtUtc: '2026-12-02T12:00:00Z' });
    http
      .expectOne(`${app}/timeline`)
      .flush({ applicationId: ID, currentStage: 'Shortlisted', events: [] });
    harness.detectChanges();
    expect(
      harness.routeNativeElement?.querySelector(`a[href="${match}"]`)?.textContent?.trim(),
    ).toBe('Matching');
  });
});
