import { HttpErrorResponse, HttpResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { csvFilename, exportError } from './report-download';
import { ReportApiService } from './report-api.service';
import { AppliedReportFilters, ReportRequest, ReportResponse } from './report.models';
import { businessToday } from './report-view';
import { Reports } from './reports';
import { REPORTS_ROUTES } from './reports.routes';

describe('Reports contracts and workspace', () => {
  const root = '/api/v1/reports';
  const departmentId = '11111111-1111-4111-8111-111111111111';
  const vacancyId = '22222222-2222-4222-8222-222222222222';
  const asOfUtc = '2030-01-03T19:30:00Z';
  const filters: AppliedReportFilters = { fromDate: null, toDate: null, departmentId: null, vacancyId: null, stage: null, status: null };
  const metric = { key: 'totalApplications', label: 'Total applications', value: 21, status: 'available', definition: 'Applications matching the filters.' };
  const detailed: ReportResponse = {
    reportType: 'hiring', projection: 'detailed', asOfUtc, timeZone: 'Asia/Colombo', filters,
    metrics: [metric],
    columns: [
      { key: 'candidateName', label: 'Candidate', dataType: 'string' },
      { key: 'applicationId', label: 'Application ID', dataType: 'guid' },
      { key: 'appliedAtUtc', label: 'Applied at UTC', dataType: 'datetime' },
    ],
    rows: [{ candidateName: '<img src=x onerror=alert(1)>', applicationId: 'private-id', appliedAtUtc: asOfUtc }],
    page: 1, pageSize: 20, totalCount: 21,
  };
  const aggregate: ReportResponse = {
    ...detailed, projection: 'aggregate',
    columns: [
      { key: 'metric', label: 'Metric', dataType: 'string' }, { key: 'label', label: 'Label', dataType: 'string' },
      { key: 'value', label: 'Value', dataType: 'number' }, { key: 'definition', label: 'Definition', dataType: 'string' },
    ],
    rows: [{ metric: metric.key, label: metric.label, value: metric.value, definition: metric.definition }], totalCount: 1,
  };
  const profile = signal<UserProfile | null>(null);
  let http: HttpTestingController;

  function signIn(role: AppRole) {
    profile.set({ userId: 'user', fullName: 'Test User', email: 'user@example.test',
      phoneNumber: null, role, isActive: true, emailConfirmed: true });
  }

  function report(type: string) {
    return http.expectOne((req) => req.method === 'GET' && req.url === root + '/' + type);
  }

  function lookup(hr = true) {
    if (hr) http.expectOne((req) => req.url === '/api/v1/departments').flush({
      items: [{ departmentId, name: 'Operations', isArchived: false }], page: 1, pageSize: 100, totalCount: 1,
    });
    http.expectOne((req) => req.url === '/api/v1/vacancies').flush({
      items: [{ vacancyId, title: 'Associate', departmentName: 'Operations' }], page: 1, pageSize: 100, totalCount: 1,
    });
  }

  function click(harness: RouterTestingHarness, label: string) {
    const button = Array.from(harness.routeNativeElement!.querySelectorAll('button'))
      .find((element) => element.textContent?.trim() === label);
    if (!button) throw Error(`Missing ${label}`);
    button.click();
    harness.detectChanges();
  }

  beforeEach(() => {
    signIn('HRManager');
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([(request, next) =>
        next(request.clone({ setHeaders: { Authorization: 'Bearer test-session' } }))])),
      provideHttpClientTesting(),
      provideRouter([{ path: 'workspace/reports', children: REPORTS_ROUTES }]),
      { provide: AuthService, useValue: { profile, isAuthenticated: () => !!profile() } },
    ] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.expectNone((request) => request.url.endsWith('/export'));
    http.verify();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('gets the bare API-150 DTO with the verified filters, DateOnly strings and pagination', () => {
    const api = TestBed.inject(ReportApiService);
    const request: ReportRequest = { type: 'hiring', filters: { fromDate: '2030-01-01', toDate: '2030-01-03',
      departmentId, vacancyId, stage: 'UnderReview' } };
    api.getReport(request, { page: 2, pageSize: 100 }).subscribe((response) => expect(response).toEqual(detailed));
    const pending = report('hiring');
    for (const [key, value] of Object.entries({ ...request.filters, page: '2', pageSize: '100' })) {
      expect(pending.request.params.get(key)).toBe(value);
    }
    expect(pending.request.headers.has('Authorization')).toBe(true);
    expect(pending.request.params.keys().sort()).toEqual(['departmentId', 'fromDate', 'page', 'pageSize', 'stage', 'toDate', 'vacancyId']);
    pending.flush(detailed);
  });

  it('reads the CSV Blob and full download headers and omits pagination', () => {
    const api = TestBed.inject(ReportApiService);
    const csv = new Blob(['Report type,leave'], { type: 'text/csv; charset=utf-8' });
    const disposition = 'attachment; filename=nexahr-leave-detailed-20300103-193000.csv';
    let result: HttpResponse<Blob> | undefined;
    api.exportReport({ type: 'leave', filters: { departmentId, toDate: '2030-01-03', status: 'Approved' } })
      .subscribe((response) => result = response);
    const request = http.expectOne((req) => req.method === 'GET' && req.url === root + '/leave/export');
    expect(request.request.responseType).toBe('blob');
    expect(request.request.params.keys().sort()).toEqual(['departmentId', 'status', 'toDate']);
    expect(request.request.params.get('toDate')).toBe('2030-01-03');
    request.flush(csv, { headers: { 'Content-Type': csv.type, 'Content-Disposition': disposition, 'X-Content-Type-Options': 'nosniff' } });
    expect(result?.body).toBe(csv);
    expect(result?.headers.get('Content-Disposition')).toBe(disposition);
    expect(result?.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('renders detailed metrics and authorized cells safely, separates draft from applied filters, and paginates', async () => {
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    expect(harness.routeNativeElement?.textContent).toContain('Loading Hiring report');
    lookup();
    report('hiring').flush(detailed);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Detailed view');
    expect(harness.routeNativeElement?.textContent).toContain('Applied at (Colombo)');
    expect(harness.routeNativeElement?.textContent).toContain('4 Jan 2030');
    expect(harness.routeNativeElement?.textContent).toContain('Total applications');
    expect(harness.routeNativeElement?.textContent).toContain(detailed.rows[0]['candidateName']);
    expect(harness.routeNativeElement?.textContent).not.toContain('private-id');
    expect(harness.routeNativeElement?.querySelector('img')).toBeNull();
    workspace.form.patchValue({ departmentId, vacancyId, stage: 'UnderReview', fromDate: '2030-01-03' });
    expect(workspace.appliedSelection().filters).toEqual({});
    click(harness, 'Next');
    const next = report('hiring');
    expect(next.request.params.get('page')).toBe('2');
    expect(next.request.params.has('departmentId')).toBe(false);
    click(harness, 'Apply filters');
    expect(next.cancelled).toBe(true);
    const applied = report('hiring');
    expect(applied.request.params.get('page')).toBe('1');
    expect(applied.request.params.get('fromDate')).toBe('2030-01-03');
    expect(applied.request.params.get('stage')).toBe('UnderReview');
    applied.flush({ ...detailed, filters: { ...filters, departmentId, vacancyId, stage: 'UnderReview', fromDate: '2030-01-03' } });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Department · Operations');
    expect(harness.routeNativeElement?.textContent).toContain('Vacancy · Associate');
  });

  it('cancels stale reports across types, excludes unsupported fields and renders the available workforce composition', async () => {
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    const old = report('hiring');
    click(harness, 'Workforce');
    expect(old.cancelled).toBe(true);
    const baseline = report('workforce');
    expect(harness.routeNativeElement?.querySelector('input[type=date]')).toBeNull();
    workspace.form.patchValue({ fromDate: '2030-01-03', vacancyId, stage: 'Applied', departmentId, status: 'Active' });
    click(harness, 'Apply filters');
    expect(baseline.cancelled).toBe(true);
    const active = report('workforce');
    expect(active.request.params.keys().sort()).toEqual(['departmentId', 'page', 'pageSize', 'status']);
    active.flush({ ...detailed, reportType: 'workforce', rows: [], totalCount: 0,
      metrics: [{ ...metric, key: 'activeEmployees', value: 8 }, { ...metric, key: 'activeHr', value: 2 },
        { ...metric, key: 'activeHeadcount', value: 10 }] });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('meter')?.getAttribute('max')).toBe('10');
    expect(harness.routeNativeElement?.textContent).toContain('No rows match this selection.');
    click(harness, 'Leave');
    report('leave').flush({ ...detailed, reportType: 'leave', rows: [], totalCount: 0 });
    workspace.form.patchValue({ fromDate: '2030-01-03', toDate: '2030-01-01', status: 'Pending' });
    click(harness, 'Apply filters');
    expect(harness.routeNativeElement?.textContent).toContain('start date on or before');
    http.expectNone((req) => req.url === root + '/leave');
    workspace.form.controls.toDate.setValue('2030-01-05');
    click(harness, 'Apply filters');
    const leave = report('leave');
    expect(leave.request.params.get('status')).toBe('Pending');
    expect(leave.request.params.get('toDate')).toBe('2030-01-05');
    leave.flush({ ...detailed, reportType: 'leave', rows: [], totalCount: 0 });
  });

  it('enforces employee-day status dates and preserves input through an integration error and retry', async () => {
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    report('hiring').flush(detailed);
    click(harness, 'Attendance');
    report('attendance').flush({ ...detailed, reportType: 'attendance', rows: [], totalCount: 0 });
    workspace.form.controls.status.setValue('NotClockedIn');
    click(harness, 'Apply filters');
    http.expectNone((req) => req.url === root + '/attendance');
    expect(harness.routeNativeElement?.textContent).toContain('both dates to be today');
    click(harness, 'Use today in Colombo');
    click(harness, 'Apply filters');
    const today = report('attendance');
    expect(today.request.params.get('fromDate')).toBe(businessToday());
    expect(today.request.params.get('toDate')).toBe(businessToday());
    expect(today.request.params.get('status')).toBe('NotClockedIn');
    today.flush({ code: 'IntegrationPending', message: 'The attendance calendar is unavailable or invalid.' },
      { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('attendance calendar is unavailable');
    expect(workspace.form.controls.status.value).toBe('NotClockedIn');
    click(harness, 'Try again');
    expect(harness.routeNativeElement?.textContent).toContain('Loading Attendance report');
    report('attendance').flush({ ...detailed, reportType: 'attendance', rows: [], totalCount: 0 });
    click(harness, 'Reset filters');
    const reset = report('attendance');
    expect(reset.request.params.keys().sort()).toEqual(['page', 'pageSize']);
    reset.flush({ ...detailed, reportType: 'attendance', rows: [], totalCount: 0 });
  });

  it('renders only CEO aggregates, refuses unexpected columns or detail payloads, and avoids HR lookups', async () => {
    signIn('CEO');
    const harness = await RouterTestingHarness.create('/workspace/reports');
    lookup(false);
    http.expectNone((req) => req.url === '/api/v1/departments');
    expect(harness.routeNativeElement?.querySelector('[formControlName=departmentId]')).toBeNull();
    report('hiring').flush(detailed);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('private-id');
    expect(harness.routeNativeElement?.querySelector('table')).toBeNull();
    click(harness, 'Try again');
    report('hiring').flush({ ...aggregate, columns: [...aggregate.columns, detailed.columns[0]],
      rows: [{ ...aggregate.rows[0], candidateName: 'Unexpected candidate' }] });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Unexpected candidate');
    expect(harness.routeNativeElement?.querySelector('table')).toBeNull();
    click(harness, 'Try again');
    report('hiring').flush(aggregate);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Aggregate view');
    expect(harness.routeNativeElement?.querySelector('table')?.textContent).toContain('Total applications');
    expect(harness.routeNativeElement?.textContent).not.toContain('Candidate');
  });

  it('clears prior HR filters and suppresses detail content when the session switches to CEO', async () => {
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    report('hiring').flush(detailed);
    harness.detectChanges();
    workspace.form.controls.departmentId.setValue(departmentId);
    click(harness, 'Apply filters');
    const hrRequest = report('hiring');
    expect(hrRequest.request.params.get('departmentId')).toBe(departmentId);
    signIn('CEO');
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(hrRequest.cancelled).toBe(true);
    const ceoRequest = report('hiring');
    expect(ceoRequest.request.params.has('departmentId')).toBe(false);
    expect(workspace.form.controls.departmentId.value).toBe('');
    lookup(false);
    ceoRequest.flush({ code: 'Forbidden', message: 'Private service message' }, { status: 403, statusText: 'Forbidden' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('You do not have access to this report');
    expect(harness.routeNativeElement?.textContent).not.toContain('Private service message');
    expect(harness.routeNativeElement?.querySelector('table')).toBeNull();
  });


  function csvBlob(type: ReportResponse['reportType'], projection: ReportResponse['projection']) {
    return new Blob(['\ufeff', `"Report type","${type}"\r\n"Projection","${projection}"\r\n"Exported rows","0"\r\n\r\n"Header"\r\n`],
      { type: 'text/csv; charset=utf-8' });
  }

  function mockDownloads() {
    const urls = {
      createObjectURL: vi.fn((_blob: Blob) => 'blob:report-csv'),
      revokeObjectURL: vi.fn((_url: string) => undefined),
    };
    vi.stubGlobal('URL', Object.assign(class extends URL {}, urls));
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    return { ...urls, clicked };
  }

  function exportRequest(type: string) {
    return http.expectOne((req) => req.method === 'GET' && req.url === root + '/' + type + '/export');
  }

  it('exports successful applied filters from a later page, excludes draft input and preserves the original CSV Blob', async () => {
    const downloads = mockDownloads();
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    expect(harness.routeNativeElement?.textContent).not.toContain('Export CSV');
    workspace.downloadCsv();
    http.expectNone((req) => req.url.endsWith('/export'));
    lookup();
    report('hiring').flush(detailed);
    workspace.form.patchValue({ fromDate: '2030-01-02', toDate: '2030-01-03', departmentId, vacancyId, stage: 'Applied' });
    click(harness, 'Apply filters');
    const applied = { ...detailed, filters: { ...filters, fromDate: '2030-01-02',
      toDate: '2030-01-03', departmentId, vacancyId, stage: 'Applied' } };
    report('hiring').flush(applied);
    harness.detectChanges();
    click(harness, 'Next');
    report('hiring').flush({ ...applied, page: 2 });
    harness.detectChanges();
    workspace.form.patchValue({ fromDate: '2030-02-01', stage: 'Hired' });
    click(harness, 'Export CSV');
    workspace.downloadCsv();
    const result = exportRequest('hiring');
    expect(result.request.params.keys().sort()).toEqual(['departmentId', 'fromDate', 'stage', 'toDate', 'vacancyId']);
    expect(result.request.params.get('fromDate')).toBe('2030-01-02');
    expect(result.request.params.get('stage')).toBe('Applied');
    expect(harness.routeNativeElement?.textContent).toContain('Preparing the CSV export');
    const blob = csvBlob('hiring', 'detailed');
    result.flush(blob, { headers: { 'Content-Type': blob.type,
      'Content-Disposition': "attachment; filename=report.csv; filename*=UTF-8''Hiring%20%E2%80%93%20December.csv" } });
    await vi.waitFor(() => expect(downloads.clicked).toHaveLength(1));
    expect(downloads.createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
    expect(downloads.clicked[0].download).toBe('Hiring – December.csv');
    expect(downloads.clicked[0].isConnected).toBe(false);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('CSV download started.');
    await vi.waitFor(() => expect(downloads.revokeObjectURL).toHaveBeenCalledWith('blob:report-csv'), { timeout: 2000 });
  });

  it.each([
    ['Workforce', 'workforce'], ['Attendance', 'attendance'], ['Leave', 'leave'],
  ] as const)('exports the authorized CEO %s aggregate and rejects detailed CSV metadata', async (label, type) => {
    signIn('CEO');
    const downloads = mockDownloads();
    const harness = await RouterTestingHarness.create('/workspace/reports');
    lookup(false);
    report('hiring').flush(aggregate);
    const metricKey = type === 'workforce' ? 'activeEmployees' : type === 'attendance' ? 'attendanceSessions' : 'totalRequests';
    click(harness, label);
    report(type).flush({ ...aggregate, reportType: type, metrics: [{ ...metric, key: metricKey }],
      rows: [{ ...aggregate.rows[0], metric: metricKey }] });
    harness.detectChanges();
    click(harness, 'Export CSV');
    const wrong = csvBlob(type, 'detailed');
    exportRequest(type).flush(wrong, { headers: { 'Content-Type': wrong.type } });
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain('response could not be downloaded');
    });
    expect(downloads.clicked).toHaveLength(0);
    click(harness, 'Retry CSV export');
    const request = exportRequest(type);
    expect(request.request.params.keys()).toEqual([]);
    const csv = csvBlob(type, 'aggregate');
    request.flush(csv, { headers: { 'Content-Type': csv.type, 'Content-Disposition': 'attachment; filename=../../unsafe.csv' } });
    await vi.waitFor(() => expect(downloads.clicked).toHaveLength(1));
    expect(downloads.clicked[0].download).toBe('nexahr-' + type + '-report.csv');
    http.expectNone((req) => req.url === '/api/v1/departments');
  });

  it('rejects HTML and a mislabeled JSON success response and decodes row-limit and 503 Blob errors without retry', async () => {
    const downloads = mockDownloads();
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    report('hiring').flush(detailed);
    harness.detectChanges();
    workspace.form.controls.stage.setValue('Applied');
    const attempts = [
      { blob: new Blob(['<html>Sign in</html>'], { type: 'text/html' }), status: 200, message: 'response could not be downloaded' },
      { blob: new Blob(['{"code":"Invalid"}'], { type: 'text/csv' }), status: 200, message: 'response could not be downloaded' },
      { blob: new Blob(['{"code":"ValidationError","message":"Export exceeds the maximum row limit. Narrow the filters."}'],
        { type: 'application/json' }), status: 400, message: 'Export exceeds the maximum row limit' },
      { blob: new Blob(['{"code":"IntegrationPending","message":"The attendance calendar is unavailable."}'],
        { type: 'application/json' }), status: 503, message: 'The attendance calendar is unavailable.' },
    ];
    for (const attempt of attempts) {
      click(harness, 'Export CSV');
      exportRequest('hiring').flush(attempt.blob, {
        status: attempt.status, statusText: 'Response', headers: { 'Content-Type': attempt.blob.type },
      });
      await vi.waitFor(() => {
        harness.detectChanges();
        expect(harness.routeNativeElement?.textContent).toContain(attempt.message);
      });
      http.expectNone((req) => req.url.endsWith('/export'));
      expect(workspace.form.controls.stage.value).toBe('Applied');
      expect(workspace.appliedSelection().filters).toEqual({});
      expect(harness.routeNativeElement?.querySelector('table')).not.toBeNull();
    }
    expect(downloads.createObjectURL).not.toHaveBeenCalled();
  });

  it('cancels export on applied-filter changes and never downloads after a role change during Blob inspection', async () => {
    const downloads = mockDownloads();
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    report('hiring').flush(detailed);
    workspace.downloadCsv();
    const filteredOut = exportRequest('hiring');
    workspace.form.controls.stage.setValue('Applied');
    workspace.apply();
    expect(filteredOut.cancelled).toBe(true);
    report('hiring').flush({ ...detailed, filters: { ...filters, stage: 'Applied' } });
    workspace.downloadCsv();
    const blob = csvBlob('hiring', 'detailed');
    exportRequest('hiring').flush(blob, { headers: { 'Content-Type': blob.type } });
    signIn('CEO');
    workspace.downloadCsv();
    harness.detectChanges();
    await harness.fixture.whenStable();
    lookup(false);
    report('hiring').flush(aggregate);
    expect(downloads.clicked).toHaveLength(0);
    expect(workspace.exportFeedback()).toBeNull();
  });

  it('cancels an in-flight export when the report type changes', async () => {
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    report('hiring').flush(detailed);
    workspace.downloadCsv();
    const pending = exportRequest('hiring');
    workspace.select('leave');
    expect(pending.cancelled).toBe(true);
    report('leave').flush({ ...detailed, reportType: 'leave', rows: [], totalCount: 0 });
  });

  it('disables CSV when the backend filter echo differs from the applied request', async () => {
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    report('hiring').flush({ ...detailed, filters: { ...filters, stage: 'Hired' } });
    harness.detectChanges();
    expect(workspace.canExport()).toBe(false);
    workspace.downloadCsv();
  });

  it('parses safe attachment names and rejects traversal, controls, unsupported extensions and duplicate names', () => {
    expect(csvFilename('attachment; filename="monthly; export.csv"', 'leave')).toBe('monthly; export.csv');
    expect(csvFilename("attachment; filename=ordinary.csv; filename*=UTF-8''workforce%20%C3%A9.csv", 'workforce')).toBe('workforce é.csv');
    expect(csvFilename("attachment; filename*=UTF-8''..%2Fsecret.csv", 'hiring')).toBe('nexahr-hiring-report.csv');
    expect(csvFilename('attachment; filename="C:\\tmp\\report.csv"', 'attendance')).toBe('nexahr-attendance-report.csv');
    expect(csvFilename("attachment; filename*=UTF-8''line%0Dbreak.csv", 'leave')).toBe('nexahr-leave-report.csv');
    expect(csvFilename('attachment; filename=report.exe', 'leave')).toBe('nexahr-leave-report.csv');
    expect(csvFilename('attachment; filename=a.csv; filename=b.csv', 'leave')).toBe('nexahr-leave-report.csv');
  });


  it('cancels export when a different actor signs in with the same report role', async () => {
    const harness = await RouterTestingHarness.create();
    const workspace = await harness.navigateByUrl('/workspace/reports', Reports);
    lookup();
    report('hiring').flush(detailed);
    workspace.downloadCsv();
    const pending = exportRequest('hiring');
    profile.update((user) => user && ({ ...user, userId: 'other-hr' }));
    workspace.downloadCsv();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(pending.cancelled).toBe(true);
    expect(workspace.exportFeedback()).toBeNull();
    lookup();
    report('hiring').flush(detailed);
  });

  it('uses safe messages for unauthorized, forbidden and missing export responses', async () => {
    const blob = new Blob(['{"code":"NotFound","message":"The department filter was not found."}'],
      { type: 'application/json' });
    expect(await exportError(new HttpErrorResponse({ status: 401, error: blob }))).toBe('Sign in to view reports.');
    expect(await exportError(new HttpErrorResponse({ status: 403, error: blob }))).toBe('You do not have access to this report.');
    expect(await exportError(new HttpErrorResponse({ status: 404, error: blob }))).toContain('department filter was not found');
  });

});
