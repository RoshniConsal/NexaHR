import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HttpEvent, HttpResponse } from '@angular/common/http';

import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../../app.routes';
import { AuthService } from '../../../core/auth/auth.service';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';

import { navigationForRole } from '../../../core/layout/workspace-navigation';

import { MyCv } from './my-cv';
import { CvDocumentService } from './cv-document.service';
import { CvDocumentOperationResponse } from './cv-document.models';
import { cvNavigationGuard } from './cv-navigation.guard';

const CV_PATH = '/workspace/recruitment/my-cv';
const VACANCY_PATH = '/workspace/recruitment/vacancies';
const DENIED = '/workspace/access-denied';

const ID = '11111111-1111-4111-8111-111111111111';

describe('Candidate CV routing and session isolation', () => {
  const profile = signal<UserProfile | null>(null);
  const authenticated = signal(false);

  const service = {
    list: vi.fn(),
    upload: vi.fn(),
    getDetails: vi.fn(),
    getContent: vi.fn(),
  };

  function signIn(role: AppRole): void {
    profile.set({
      userId: 'candidate-routing-test',
      fullName: 'Verification User',
      email: 'verification@example.test',
      phoneNumber: null,
      role,
      emailConfirmed: true,
      isActive: true,
    });

    authenticated.set(true);
  }

  beforeEach(() => {
    profile.set(null);
    authenticated.set(false);

    vi.clearAllMocks();

    service.list.mockReturnValue(
      of({
        items: [],
        page: 1,
        pageSize: 20,
        totalCount: 0,
      }),
    );

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
            logout: () => {
              profile.set(null);
              authenticated.set(false);
              return of(undefined);
            },
          },
        },
        {
          provide: CvDocumentService,
          useValue: service,
        },
      ],
    });
  });

  it('allows Candidate access to My CV', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl(CV_PATH);

    expect(TestBed.inject(Router).url).toBe(CV_PATH);

    expect(harness.routeNativeElement?.textContent).toContain('My CV');

    expect(service.list).toHaveBeenCalled();
  });

  it('redirects Candidate recruitment root to My CV', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/workspace/recruitment');

    expect(TestBed.inject(Router).url).toBe(CV_PATH);
  });

  it('blocks anonymous direct My CV access', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl(CV_PATH);

    expect(TestBed.inject(Router).url).toBe('/login');
    expect(service.list).not.toHaveBeenCalled();
  });

  for (const role of ['HRManager', 'CEO', 'Employee'] as const) {
    it(`blocks ${role} from Candidate My CV`, async () => {
      signIn(role);

      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl(CV_PATH);

      expect(TestBed.inject(Router).url).toBe(DENIED);
      expect(service.list).not.toHaveBeenCalled();
    });

    it(`hides My CV sidebar from ${role}`, () => {
      expect(navigationForRole(role).some((item) => item.path === CV_PATH)).toBe(false);
    });
  }

  it('shows My CV in Candidate sidebar', () => {
    expect(navigationForRole('Candidate').some((item) => item.path === CV_PATH)).toBe(true);
  });

  for (const path of [
    VACANCY_PATH,
    `${VACANCY_PATH}/new`,
    `${VACANCY_PATH}/${ID}`,
    `${VACANCY_PATH}/${ID}/edit`,
  ]) {
    it(`blocks Candidate from ${path}`, async () => {
      signIn('Candidate');

      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe(DENIED);
    });
  }

  it('blocks Employee from recruitment vacancies', async () => {
    signIn('Employee');

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl(VACANCY_PATH);

    expect(TestBed.inject(Router).url).toBe(DENIED);
  });

  for (const path of [`${VACANCY_PATH}/new`, `${VACANCY_PATH}/${ID}/edit`]) {
    it(`blocks CEO from HR mutation screen ${path}`, async () => {
      signIn('CEO');

      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe(DENIED);
    });
  }

  it('blocks an inactive Candidate account', async () => {
    signIn('Candidate');

    profile.update((value) => ({
      ...value!,
      isActive: false,
    }));

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl(CV_PATH);

    expect(TestBed.inject(Router).url).toBe('/login');
    expect(service.list).not.toHaveBeenCalled();
  });

  it('blocks an unverified Candidate account', async () => {
    signIn('Candidate');

    profile.update((value) => ({
      ...value!,
      emailConfirmed: false,
    }));

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl(CV_PATH);

    expect(TestBed.inject(Router).url).toBe('/login');
    expect(service.list).not.toHaveBeenCalled();
  });

  it('does not allow ordinary navigation during upload', async () => {
    signIn('Candidate');

    const fixture = TestBed.createComponent(MyCv);
    fixture.detectChanges();

    fixture.componentInstance.uploading.set(true);

    expect(fixture.componentInstance.canLeave()).toBe(false);

    fixture.destroy();
  });

  it('does not trap logout during an upload', () => {
    signIn('Candidate');

    const fixture = TestBed.createComponent(MyCv);
    fixture.detectChanges();

    fixture.componentInstance.uploading.set(true);

    authenticated.set(false);
    profile.set(null);

    expect(fixture.componentInstance.canLeave()).toBe(true);

    fixture.destroy();
  });

  it('cancels a pending upload when the session ends', () => {
    signIn('Candidate');

    const pending = new Subject<HttpEvent<CvDocumentOperationResponse>>();

    service.upload.mockReturnValue(pending);

    const fixture = TestBed.createComponent(MyCv);
    fixture.detectChanges();

    const component = fixture.componentInstance;

    component.selectedFile.set(
      new File(['synthetic test'], 'verification.pdf', {
        type: 'application/pdf',
      }),
    );

    component.upload(document.createElement('input'));

    expect(component.uploading()).toBe(true);
    expect(pending.observed).toBe(true);

    authenticated.set(false);
    profile.set(null);

    fixture.detectChanges();
    TestBed.tick();

    expect(pending.observed).toBe(false);
    expect(component.uploading()).toBe(false);
    expect(component.selectedFile()).toBeNull();
    expect(component.documents()).toEqual([]);

    fixture.destroy();
  });

  it('rejects an upload response after identity changes', () => {
    signIn('Candidate');

    const pending = new Subject<HttpEvent<CvDocumentOperationResponse>>();

    service.upload.mockReturnValue(pending);

    const fixture = TestBed.createComponent(MyCv);
    fixture.detectChanges();

    const component = fixture.componentInstance;

    component.selectedFile.set(
      new File(['synthetic test'], 'verification.pdf', {
        type: 'application/pdf',
      }),
    );

    component.upload(document.createElement('input'));

    profile.update((value) => ({
      ...value!,
      userId: 'another-candidate',
    }));

    pending.next(
      new HttpResponse<CvDocumentOperationResponse>({
        status: 201,
        body: {
          success: false,
          code: 'test',
          message: 'Unexpected old session response',
          document: null,
        },
      }),
    );

    pending.complete();

    expect(component.uploadMessage()).toBe('');
    expect(component.uploadUncertain()).toBe(false);

    fixture.detectChanges();
    TestBed.tick();

    expect(component.selectedFile()).toBeNull();

    fixture.destroy();
  });

  it('blocks uncertainty acknowledgement on older pages', () => {
    signIn('Candidate');

    const fixture = TestBed.createComponent(MyCv);
    fixture.detectChanges();

    const component = fixture.componentInstance;

    component.uploadUncertain.set(true);
    component.page.set(2);

    component.acknowledgeUploadUncertainty(document.createElement('input'));

    expect(component.uploadUncertain()).toBe(true);

    fixture.destroy();
  });

  it('allows acknowledgement after successful first-page review', () => {
    signIn('Candidate');

    const fixture = TestBed.createComponent(MyCv);
    fixture.detectChanges();

    const component = fixture.componentInstance;

    component.uploadUncertain.set(true);
    component.page.set(1);

    component.acknowledgeUploadUncertainty(document.createElement('input'));

    expect(component.uploadUncertain()).toBe(false);

    fixture.destroy();
  });

  it('delegates navigation protection to the CV component', () => {
    const canLeave = vi.fn().mockReturnValue(false);

    const result = cvNavigationGuard(
      { canLeave } as unknown as MyCv,
      {} as Parameters<typeof cvNavigationGuard>[1],
      {} as Parameters<typeof cvNavigationGuard>[2],
      {} as Parameters<typeof cvNavigationGuard>[3],
    );

    expect(result).toBe(false);
    expect(canLeave).toHaveBeenCalledTimes(1);
  });
});
