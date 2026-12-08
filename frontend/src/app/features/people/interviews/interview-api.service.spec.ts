import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { InterviewApiService } from './interview-api.service';
import {
  InterviewDetailsResponse,
  InterviewFeedbackResponse,
  InterviewHistoryResponse,
  InterviewListResponse,
  InterviewOperationResult,
  ScheduleInterviewRequest,
} from './interview.models';

describe('InterviewApiService', () => {
  const root = '/api/v1/interviews';
  const applicationId = '11111111-1111-4111-8111-111111111111';
  const interviewId = '22222222-2222-4222-8222-222222222222';
  const vacancyId = '33333333-3333-4333-8333-333333333333';
  const criterionId = '44444444-4444-4444-8444-444444444444';
  const detailUrl = `${root}/${interviewId}`;
  const rowVersion = 'AB+/AAAAAAE=';
  const applicationRowVersion = 'AB+/AAAAAAI=';
  const schedule: ScheduleInterviewRequest = {
    label: 'Technical interview',
    startsAtUtc: '2030-01-03T09:30:00+05:30',
    endsAtUtc: '2030-01-03T10:00:00+05:30',
    mode: 'Online',
    location: 'https://meeting.example.test/round-2',
    interviewers: null,
    roundNumber: 2,
    applicationRowVersion,
  };
  const candidateDetails: InterviewDetailsResponse = {
    schedule: {
      applicationId,
      interviewId,
      vacancyId,
      jobTitle: 'Test role',
      label: schedule.label,
      roundNumber: schedule.roundNumber,
      startsAtUtc: '2030-01-03T04:00:00Z',
      endsAtUtc: '2030-01-03T04:30:00Z',
      mode: schedule.mode,
      location: schedule.location,
      status: 'Scheduled',
    },
    createdAtUtc: '2030-01-01T10:00:00Z',
    completedAtUtc: null,
    cancelledAtUtc: null,
    hrDetails: null,
  };
  const ratings = [{ vacancyCriterionId: criterionId, rating: 4, evidenceComment: 'Test evidence' }];
  const feedback: InterviewFeedbackResponse = {
    feedbackId: '55555555-5555-4555-8555-555555555555',
    version: 3,
    recommendation: 'Proceed',
    summary: 'Test feedback',
    reviewerUserId: '66666666-6666-4666-8666-666666666666',
    createdAtUtc: '2030-01-03T05:00:00Z',
    ratings: [{ ...ratings[0], criterionLabel: 'Test criterion' }],
  };
  const hrDetails: InterviewDetailsResponse = {
    ...candidateDetails,
    hrDetails: {
      candidateUserId: '77777777-7777-4777-8777-777777777777',
      candidateName: 'Test Candidate',
      interviewers: null,
      currentFeedbackVersion: 0,
      criteria: [{ vacancyCriterionId: criterionId, label: 'Test criterion' }],
      currentFeedback: null,
      rowVersion,
      applicationRowVersion,
    },
  };
  let api: InterviewApiService;
  let http: HttpTestingController;

  function envelope<T>(data: T): InterviewOperationResult<T> {
    return { success: true, code: 'Success', message: 'Test response', data };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(InterviewApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists interviews with every supported filter and returns the paginated envelope', async () => {
    const query = {
      applicationId,
      vacancyId,
      status: candidateDetails.schedule.status,
      fromUtc: schedule.startsAtUtc,
      toUtc: schedule.endsAtUtc,
      page: 2,
      pageSize: 10,
    };
    const result = firstValueFrom(api.list(query));
    const req = http.expectOne({ method: 'GET', url: root + '?page=2&pageSize=10'
      + `&applicationId=${applicationId}&vacancyId=${vacancyId}&status=Scheduled`
      + '&fromUtc=2030-01-03T09:30:00%2B05:30&toUtc=2030-01-03T10:00:00%2B05:30' });
    const response = envelope<InterviewListResponse>({
      items: [candidateDetails.schedule], page: 2, pageSize: 10, totalCount: 11,
    });
    req.flush(response);
    expect(await result).toEqual(response);
  });

  it('uses default pagination and omits absent or null filters', async () => {
    const result = firstValueFrom(api.list({ vacancyId: null, fromUtc: null }));
    const req = http.expectOne({ method: 'GET', url: root + '?page=1&pageSize=20' });
    const response = envelope<InterviewListResponse>({ items: [], page: 1, pageSize: 20, totalCount: 0 });
    req.flush(response);
    expect(await result).toEqual(response);
  });

  it('schedules by application ID with the exact application concurrency token', async () => {
    const result = firstValueFrom(api.schedule(applicationId, schedule));
    const req = http.expectOne({ method: 'POST', url: `/api/v1/applications/${applicationId}/interviews` });
    expect(req.request.body).toEqual(schedule);
    const response = envelope(hrDetails);
    req.flush(response);
    expect(await result).toEqual(response);
  });

  it('reads candidate-safe details with null HR-only fields', async () => {
    const result = firstValueFrom(api.getDetails(interviewId));
    const response = envelope(candidateDetails);
    http.expectOne({ method: 'GET', url: detailUrl }).flush(response);
    expect(await result).toEqual(response);
  });

  it('reschedules with the exact interview concurrency token and schedule fields', async () => {
    const body = {
      label: schedule.label,
      startsAtUtc: '2030-01-04T04:00:00Z',
      endsAtUtc: '2030-01-04T04:30:00Z',
      mode: schedule.mode,
      location: schedule.location,
      reason: 'Updated availability',
      rowVersion,
    };
    const result = firstValueFrom(api.reschedule(interviewId, body));
    const req = http.expectOne({ method: 'POST', url: `${detailUrl}/reschedules` });
    expect(req.request.body).toEqual(body);
    const response = envelope(hrDetails);
    req.flush(response);
    expect(await result).toEqual(response);
  });

  it('cancels with the exact reason and interview concurrency token', async () => {
    const body = { reason: 'Test cancellation', rowVersion };
    const result = firstValueFrom(api.cancel(interviewId, body));
    const req = http.expectOne({ method: 'POST', url: `${detailUrl}/cancellations` });
    expect(req.request.body).toEqual(body);
    const response = envelope(hrDetails);
    req.flush(response);
    expect(await result).toEqual(response);
  });

  it('saves feedback and preserves the returned feedback version', async () => {
    const body = { recommendation: feedback.recommendation, summary: feedback.summary, ratings, rowVersion };
    const result = firstValueFrom(api.saveFeedback(interviewId, body));
    const req = http.expectOne({ method: 'PUT', url: `${detailUrl}/feedback` });
    expect(req.request.body).toEqual(body);
    const response = envelope({
      ...hrDetails,
      hrDetails: { ...hrDetails.hrDetails, currentFeedback: feedback, currentFeedbackVersion: feedback.version },
    });
    req.flush(response);
    expect(await result).toEqual(response);
  });

  it('completes using the exact feedback version and interview concurrency token', async () => {
    const body = { feedbackVersion: feedback.version, rowVersion };
    const result = firstValueFrom(api.complete(interviewId, body));
    const req = http.expectOne({ method: 'POST', url: `${detailUrl}/completion` });
    expect(req.request.body).toEqual(body);
    const response = envelope(hrDetails);
    req.flush(response);
    expect(await result).toEqual(response);
  });

  it('reads candidate-safe history with nullable feedback and redacted event fields', async () => {
    const result = firstValueFrom(api.getHistory(interviewId));
    const response = envelope<InterviewHistoryResponse>({
      interviewId,
      feedbackHistory: null,
      scheduleHistory: [{
        eventId: '88888888-8888-4888-8888-888888888888',
        sequence: 1,
        action: 'Scheduled',
        previousStartsAtUtc: null,
        previousEndsAtUtc: null,
        previousMode: null,
        previousLocation: null,
        newStartsAtUtc: candidateDetails.schedule.startsAtUtc,
        newEndsAtUtc: candidateDetails.schedule.endsAtUtc,
        newMode: schedule.mode,
        newLocation: null,
        reason: null,
        actorUserId: null,
        createdAtUtc: candidateDetails.createdAtUtc,
      }],
    });
    http.expectOne({ method: 'GET', url: `${detailUrl}/history` }).flush(response);
    expect(await result).toEqual(response);
  });

  const errors = [
    { status: 400, statusText: 'Bad Request', code: 'ValidationError' },
    { status: 403, statusText: 'Forbidden', code: 'Forbidden' },
    { status: 404, statusText: 'Not Found', code: 'NotFound' },
    { status: 409, statusText: 'Conflict', code: 'Conflict' },
  ];

  for (const { status, statusText, code } of errors) {
    it(`propagates HTTP ${status} and its envelope without retrying the mutation`, async () => {
      const result = firstValueFrom(api.complete(interviewId, { feedbackVersion: 3, rowVersion }));
      const observedError = expect(result).rejects.toMatchObject({ status, error: {
        success: false, code, message: 'Test error', data: null,
      } });
      http.expectOne({ method: 'POST', url: `${detailUrl}/completion` }).flush(
        { success: false, code, message: 'Test error', data: null },
        { status, statusText },
      );
      await observedError;
      http.expectNone(`${detailUrl}/completion`);
    });
  }

  it('preserves ASP.NET model-binding validation details', async () => {
    const result = firstValueFrom(api.schedule(applicationId, schedule));
    const body = { status: 400, errors: { Mode: ['Test validation message'] } };
    const observedError = expect(result).rejects.toMatchObject({ status: 400, error: body });
    http.expectOne(`/api/v1/applications/${applicationId}/interviews`).flush(
      body,
      { status: 400, statusText: 'Bad Request' },
    );
    await observedError;
  });

  it('propagates a network failure without retrying the mutation', async () => {
    const result = firstValueFrom(api.cancel(interviewId, { reason: 'Test cancellation', rowVersion }));
    const observedError = expect(result).rejects.toBeInstanceOf(HttpErrorResponse);
    http.expectOne({ method: 'POST', url: `${detailUrl}/cancellations` }).error(new ProgressEvent('error'));
    await observedError;
    await expect(result).rejects.toMatchObject({ status: 0 });
    http.expectNone(`${detailUrl}/cancellations`);
  });
});
