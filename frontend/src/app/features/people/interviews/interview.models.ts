export type InterviewStatus = 'Scheduled' | 'Completed' | 'Cancelled';
export type InterviewMode = 'Online' | 'Onsite';
export type InterviewRecommendation = 'Proceed' | 'Hold' | 'Reject';
export type InterviewScheduleAction = 'Scheduled' | 'Rescheduled' | 'Cancelled';

/** Timestamps are ISO 8601 wire strings. Row versions are opaque strings. */
export interface InterviewListQuery {
  applicationId?: string | null;
  vacancyId?: string | null;
  status?: InterviewStatus | null;
  fromUtc?: string | null;
  toUtc?: string | null;
  page?: number;
  pageSize?: number;
}

export interface InterviewOperationResult<T> {
  success: boolean;
  code: string;
  message: string;
  data: T | null;
}

export interface InterviewScheduleItem {
  interviewId: string;
  applicationId: string;
  vacancyId: string;
  jobTitle: string;
  roundNumber: number;
  label: string;
  startsAtUtc: string;
  endsAtUtc: string;
  mode: InterviewMode;
  location: string;
  status: InterviewStatus;
}

export interface InterviewListResponse {
  items: readonly InterviewScheduleItem[];
  page: number;
  pageSize: number;
  totalCount: number;
}

interface InterviewScheduleRequest {
  label: string;
  startsAtUtc: string;
  endsAtUtc: string;
  mode: InterviewMode;
  location: string;
  interviewers?: string | null;
}

export interface ScheduleInterviewRequest extends InterviewScheduleRequest {
  roundNumber: number;
  applicationRowVersion: string;
}

export interface RescheduleInterviewRequest extends InterviewScheduleRequest {
  reason: string;
  rowVersion: string;
}

export interface CancelInterviewRequest {
  reason: string;
  rowVersion: string;
}

export interface InterviewCriterionResponse {
  vacancyCriterionId: string;
  label: string;
}

export interface InterviewRatingRequest {
  vacancyCriterionId: string;
  rating: number;
  evidenceComment: string;
}

export interface InterviewRatingResponse extends InterviewRatingRequest {
  criterionLabel: string;
}

export interface SaveInterviewFeedbackRequest {
  recommendation: InterviewRecommendation;
  summary: string;
  ratings: readonly InterviewRatingRequest[];
  rowVersion: string;
}

export interface InterviewFeedbackResponse {
  feedbackId: string;
  version: number;
  recommendation: InterviewRecommendation;
  summary: string;
  reviewerUserId: string;
  createdAtUtc: string;
  ratings: readonly InterviewRatingResponse[];
}

export interface CompleteInterviewRequest {
  feedbackVersion: number;
  rowVersion: string;
}

export interface InterviewHrDetails {
  candidateUserId: string;
  candidateName: string;
  interviewers: string | null;
  currentFeedbackVersion: number;
  criteria: readonly InterviewCriterionResponse[];
  currentFeedback: InterviewFeedbackResponse | null;
  rowVersion: string;
  applicationRowVersion: string;
}

export interface InterviewDetailsResponse {
  schedule: InterviewScheduleItem;
  createdAtUtc: string;
  completedAtUtc: string | null;
  cancelledAtUtc: string | null;
  hrDetails: InterviewHrDetails | null;
}

export interface InterviewScheduleHistoryItem {
  eventId: string;
  sequence: number;
  action: InterviewScheduleAction;
  previousStartsAtUtc: string | null;
  previousEndsAtUtc: string | null;
  previousMode: InterviewMode | null;
  previousLocation: string | null;
  newStartsAtUtc: string | null;
  newEndsAtUtc: string | null;
  newMode: InterviewMode | null;
  newLocation: string | null;
  reason: string | null;
  actorUserId: string | null;
  createdAtUtc: string;
}

export interface InterviewHistoryResponse {
  interviewId: string;
  scheduleHistory: readonly InterviewScheduleHistoryItem[];
  feedbackHistory: readonly InterviewFeedbackResponse[] | null;
}
