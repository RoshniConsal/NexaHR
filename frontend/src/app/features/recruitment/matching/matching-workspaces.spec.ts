import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { MatchingWorkspace } from './matching-workspace';
import { SkillCatalogueWorkspace } from './skill-catalogue-workspace';
import {
  ACTOR,
  application,
  blank,
  CATALOGUE,
  ID,
  OTHER,
  profile,
  published,
  result,
  RUN,
  summary,
  workspace,
} from './matching-test-data';

const APP = `/api/v1/applications/${ID}`;
const MATCHES = `${APP}/matches`;
const CAT = '/api/v1/skill-catalogue';
const RESULT = `/api/v1/matches/${RUN}`;

describe('Matching and skill catalogue workspaces', () => {
  const active = signal<UserProfile | null>(null);
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let http: HttpTestingController;

  beforeEach(() => {
    active.set(profile);
    params = new BehaviorSubject(convertToParamMap({ applicationId: ID }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { profile: active, isAuthenticated: () => active() !== null },
        },
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function render<T>(fixture: ComponentFixture<T>): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function button<T>(fixture: ComponentFixture<T>, label: string): HTMLButtonElement {
    render(fixture);
    const host: HTMLElement = fixture.nativeElement;
    return [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;
  }

  function loadMatchContext({
    review = workspace,
    catalogue = published,
    history = [],
    context = application,
  }: {
    review?: Omit<typeof workspace, 'latestReview'> & {
      latestReview: typeof workspace.latestReview | null;
    };
    catalogue?: typeof published;
    history?: readonly (typeof summary)[];
    context?: typeof application;
  } = {}): void {
    http.expectOne({ method: 'GET', url: APP }).flush(context);
    http.expectOne({ method: 'GET', url: `${APP}/cv-review` }).flush(review);
    http.expectOne({ method: 'GET', url: CAT }).flush(catalogue);
    http.expectOne({ method: 'GET', url: MATCHES }).flush([...history]);
  }

  function makeMatch() {
    const fixture = TestBed.createComponent(MatchingWorkspace);
    fixture.detectChanges();
    return fixture;
  }

  function makeCatalogue(value = published) {
    const fixture = TestBed.createComponent(SkillCatalogueWorkspace);
    fixture.detectChanges();
    http.expectOne({ method: 'GET', url: CAT }).flush(value);
    return fixture;
  }

  function editCatalogue(fixture: ComponentFixture<SkillCatalogueWorkspace>): void {
    fixture.componentInstance.startDraft();
    fixture.componentInstance.addSkill();
    fixture.componentInstance.editName(fixture.componentInstance.draft()!.length - 1, 'C#');
    fixture.componentInstance.setReason('Human reviewed skills');
  }

  function publishCatalogue(fixture: ComponentFixture<SkillCatalogueWorkspace>) {
    fixture.componentInstance.publish(new Event('submit', { cancelable: true }));
    return http.expectOne({ method: 'PUT', url: CAT });
  }

  it('loads confirmed criteria and generates explicitly even on a Shortlisted application', () => {
    const fixture = makeMatch();
    expect(render(fixture)).toContain('Loading matching workspace');
    loadMatchContext();
    expect(render(fixture)).toContain('Shortlisted');
    expect(render(fixture)).toContain('Version 3 · Confirmed');
    expect(render(fixture)).toContain('Version 1');
    http.expectNone({ method: 'POST', url: MATCHES });
    button(fixture, 'Generate Match').click();
    fixture.componentInstance.generate();
    const post = http.expectOne({ method: 'POST', url: MATCHES });
    expect(fixture.componentInstance.canLeave()).toBe(false);
    post.flush(result, { status: 201, statusText: 'Created' });
    const page = render(fixture);
    for (const text of [
      '66.67%',
      '2 of 3',
      'Not Evidenced',
      'Insufficient evidence',
      '12 months',
      'Verify certification',
      'Requires human review',
    ]) {
      expect(page).toContain(text);
    }
    http.expectNone(`${APP}/stage-transitions`);
  });

  it('requires the latest review to be confirmed and a published catalogue', () => {
    const fixture = makeMatch();
    loadMatchContext({ review: { ...workspace, latestReview: null } });
    expect(button(fixture, 'Generate Match').disabled).toBe(true);
    expect(render(fixture)).toContain('Confirm the latest saved CV review');
    fixture.componentInstance.refresh();
    loadMatchContext({ catalogue: blank });
    expect(button(fixture, 'Generate Match').disabled).toBe(true);
    expect(render(fixture)).toContain('No published version');
    http.expectNone({ method: 'POST', url: MATCHES });
  });

  it('shows a null score as Not scored and a stale run as historical evidence', () => {
    const fixture = makeMatch();
    const notScored = {
      ...result,
      scoreStatus: 'NotScored',
      score: null,
      totalWeight: 0,
      matchedWeight: 0,
      isStale: true,
      staleReasons: ['rule_version_changed', 'new_backend_reason', 'catalogue_integrity_error'],
      criteria: [result.criteria[2]],
      evidence: [],
    };
    loadMatchContext({
      history: [
        {
          ...notScored,
          scoreStatus: 'NotScored',
          criteria: null,
          evidence: null,
          experienceAssessment: null,
        },
      ],
    });
    http.expectOne(RESULT).flush(notScored);
    const text = render(fixture);
    expect(text).toContain('Not scored');
    expect(text).not.toContain('0%');
    expect(text).toContain('Stale result');
    expect(text).toContain('Matching rule version changed');
    expect(text).toContain('A matching prerequisite or source changed');
    expect(text).not.toContain('new_backend_reason');
  });

  it('keeps history read-only and guards against a changed result identity', () => {
    const fixture = makeMatch();
    loadMatchContext({ history: [{ ...summary, id: OTHER, version: 2 }, summary] });
    const first = http.expectOne(`/api/v1/matches/${OTHER}`);
    fixture.componentInstance.inspect(RUN);
    expect(first.cancelled).toBe(true);
    http.expectOne(RESULT).flush({ ...result, applicationId: OTHER });
    expect(render(fixture)).toContain('server response could not be verified');
    expect(fixture.componentInstance.selected()).toBeNull();
    http.expectNone({ method: 'POST', url: MATCHES });
  });

  it('reconciles uncertain generation only after a successful history refresh', () => {
    const fixture = makeMatch();
    loadMatchContext();
    const component = fixture.componentInstance;
    component.generate();
    http.expectOne({ method: 'POST', url: MATCHES }).error(new ProgressEvent('error'));
    expect(render(fixture)).toContain('Refresh and review the matching history');
    component.generate();
    http.expectNone(MATCHES);
    component.refresh();
    http.expectOne(APP).flush(application);
    http.expectOne(`${APP}/cv-review`).flush(workspace);
    http.expectOne(CAT).flush(published);
    expect(component.canGenerate()).toBe(false);
    http.expectOne({ method: 'GET', url: MATCHES }).flush([summary]);
    http.expectOne(RESULT).flush(result);
    expect(render(fixture)).toContain('Matching history refreshed');
    expect(component.canGenerate()).toBe(true);
    http.expectNone({ method: 'POST', url: MATCHES });
  });

  it('shows actionable backend errors and clears private state on forbidden', () => {
    const fixture = makeMatch();
    loadMatchContext();
    fixture.componentInstance.generate();
    http
      .expectOne(MATCHES)
      .flush(
        { code: 'duplicate_skill_criteria', message: 'Hidden detail' },
        { status: 409, statusText: 'Conflict' },
      );
    expect(render(fixture)).toContain('duplicate skills or aliases');
    expect(render(fixture)).not.toContain('Hidden detail');
    fixture.componentInstance.refresh();
    const pending = http.expectOne(APP);
    http.expectOne(`${APP}/cv-review`).flush(null, { status: 403, statusText: 'Forbidden' });
    expect(pending.cancelled).toBe(true);
    expect(render(fixture)).toContain('does not have access');
    expect(fixture.componentInstance.application()).toBeNull();
    http.match(() => true).forEach((req) => expect(req.cancelled).toBe(true));
  });

  it('rejects stale application sources and cancels outstanding reads on param changes', () => {
    const fixture = makeMatch();
    const pending = http.match(() => true);
    params.next(convertToParamMap({ applicationId: OTHER }));
    expect(pending.every((req) => req.cancelled)).toBe(true);
    const base = `/api/v1/applications/${OTHER}`;
    http.expectOne(base).flush(application);
    http.expectOne(`${base}/cv-review`).flush({ ...workspace, applicationId: OTHER });
    http.expectOne(CAT).flush(published);
    http.expectOne(`${base}/matches`).flush([]);
    expect(render(fixture)).not.toContain('Private candidate');
    expect(fixture.componentInstance.canGenerate()).toBe(false);
  });

  it('cancels generation and clears candidate and CV state on same-user session replacement', () => {
    const fixture = makeMatch();
    loadMatchContext();
    fixture.componentInstance.generate();
    const pending = http.expectOne(MATCHES);
    active.set({ ...profile });
    render(fixture);
    TestBed.tick();
    expect(pending.cancelled).toBe(true);
    expect(fixture.componentInstance.application()).toBeNull();
    expect(render(fixture)).not.toContain('Private candidate');
  });

  it('renders version zero without default publication metadata and no seeded entries', () => {
    const fixture = makeCatalogue(blank);
    expect(render(fixture)).toContain('No catalogue has been published yet');
    expect(render(fixture)).not.toContain('00000000');
    expect(render(fixture)).not.toContain('0001');
    button(fixture, 'Edit catalogue draft').click();
    expect(fixture.componentInstance.draft()).toEqual([]);
  });

  it('offers search and metadata without publication controls to a read-only HR user', () => {
    const fixture = makeCatalogue({ ...published, canPublish: false });
    const component = fixture.componentInstance;
    expect(render(fixture)).toContain('read-only access');
    expect(render(fixture)).toContain('Structured Query Language');
    component.query.set('not a skill');
    expect(render(fixture)).toContain('No skills match');
    component.startDraft();
    component.publish(new Event('submit'));
    expect(component.draft()).toBeNull();
    expect(render(fixture)).not.toContain('Edit catalogue draft');
    http.expectNone({ method: 'PUT', url: CAT });
  });

  it('edits a detached draft and publishes only after confirmation with exact loaded version', () => {
    const dialog = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const fixture = makeCatalogue();
    editCatalogue(fixture);
    const component = fixture.componentInstance;
    component.addSynonym(1);
    component.editSynonym(1, 0, 'C Sharp');
    component.addSynonym(1);
    component.removeSynonym(1, 1);
    expect(component.catalogue()?.entries).toEqual(published.entries);
    component.publish(new Event('submit'));
    http.expectNone({ method: 'PUT', url: CAT });
    dialog.mockReturnValue(true);
    const request = publishCatalogue(fixture);
    component.publish(new Event('submit'));
    expect(request.request.body).toEqual({
      expectedVersion: 1,
      reviewReason: 'Human reviewed skills',
      entries: [...published.entries, { canonicalName: 'C#', synonyms: ['C Sharp'] }],
    });
    const versionTwo = {
      ...published.versionIndex[0],
      id: OTHER,
      version: 2,
      previousVersionId: CATALOGUE,
      contentSha256Hash: 'b'.repeat(64),
    };
    request.flush({
      ...published,
      ...versionTwo,
      entries: request.request.body.entries,
      reviewReason: 'Human reviewed skills',
      versionIndex: [versionTwo, ...published.versionIndex],
    });
    expect(render(fixture)).toContain('version 2 published');
    expect(component.draft()).toBeNull();
  });

  it('preserves a draft on conflict and requires explicit reconciliation against the refreshed version', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = makeCatalogue(blank);
    editCatalogue(fixture);
    const component = fixture.componentInstance;
    publishCatalogue(fixture).flush(
      { code: 'catalogue_version_conflict' },
      { status: 409, statusText: 'Conflict' },
    );
    expect(component.draft()?.[0].canonicalName).toBe('C#');
    expect(component.canPublish()).toBe(false);
    component.refresh();
    http.expectOne({ method: 'GET', url: CAT }).flush(published);
    expect(component.canPublish()).toBe(false);
    expect(render(fixture)).toContain('Keep my draft against version 1');
    component.reconcile(true);
    const second = publishCatalogue(fixture);
    expect(second.request.body.expectedVersion).toBe(1);
    expect(second.request.body.entries).toEqual([{ canonicalName: 'C#', synonyms: [] }]);
    second.flush({ code: 'invalid_catalogue' }, { status: 400, statusText: 'Bad Request' });
  });

  it('requires a content change after catalogue_no_change', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = makeCatalogue();
    const component = fixture.componentInstance;
    component.startDraft();
    component.setReason('Human reviewed skills');
    publishCatalogue(fixture).flush(
      { code: 'catalogue_no_change' },
      { status: 409, statusText: 'Conflict' },
    );
    expect(render(fixture)).toContain('normalized catalogue is unchanged');
    expect(component.canPublish()).toBe(false);
    component.setReason('Another review reason');
    expect(component.canPublish()).toBe(false);
    component.editName(0, 'SQL querying');
    expect(component.canPublish()).toBe(true);
  });

  it('treats an invalid publication response as uncertain and protects dirty and pending work', () => {
    const dialog = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const fixture = makeCatalogue(blank);
    editCatalogue(fixture);
    const component = fixture.componentInstance;
    expect(component.canLeave()).toBe(false);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    dialog.mockReturnValue(true);
    const request = publishCatalogue(fixture);
    expect(component.canLeave()).toBe(false);
    request.flush({
      ...published,
      publishedByUserId: ID,
      versionIndex: [{ ...published.versionIndex[0], publishedByUserId: ID }],
    });
    expect(component.canPublish()).toBe(false);
    expect(component.draft()?.[0].canonicalName).toBe('C#');
    expect(render(fixture)).toContain('server response could not be verified');
  });

  it('cancels publication and clears draft and metadata on sign-out', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = makeCatalogue(blank);
    editCatalogue(fixture);
    const pending = publishCatalogue(fixture);
    active.set(null);
    render(fixture);
    TestBed.tick();
    expect(pending.cancelled).toBe(true);
    expect(fixture.componentInstance.draft()).toBeNull();
    expect(fixture.componentInstance.catalogue()).toBeNull();
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });

  it('clears a draft when refreshed publication permission has been revoked', () => {
    const fixture = makeCatalogue();
    editCatalogue(fixture);
    fixture.componentInstance.refresh();
    http.expectOne(CAT).flush({ ...published, canPublish: false });
    expect(fixture.componentInstance.draft()).toBeNull();
    expect(render(fixture)).toContain('read-only access');
    expect(render(fixture)).toContain(ACTOR);
    expect(render(fixture)).not.toContain('Catalogue draft');
  });
});
