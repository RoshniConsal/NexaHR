import { Component, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { InterviewHrDetails, InterviewRecommendation, SaveInterviewFeedbackRequest } from './interview.models';

const recommendations: readonly InterviewRecommendation[] = ['Proceed', 'Hold', 'Reject'];

export function validRecommendation(value: string): value is InterviewRecommendation {
  return recommendations.some((recommendation) => recommendation === value);
}

export function validRating(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= 5;
}

@Component({
  selector: 'app-interview-feedback-form',
  imports: [ReactiveFormsModule],
  templateUrl: './interview-feedback-form.html',
  styleUrl: './interview-screens.scss',
})
export class InterviewFeedbackForm {
  private readonly builder = inject(FormBuilder).nonNullable;
  readonly details = input.required<InterviewHrDetails>();
  readonly submitting = input(false);
  readonly blocked = input(false);
  readonly saveFeedback = output<Omit<SaveInterviewFeedbackRequest, 'rowVersion'>>();
  readonly recommendations = recommendations;
  readonly scores = [1, 2, 3, 4, 5];
  readonly validation = signal('');
  readonly form = this.builder.group({
    recommendation: '',
    summary: '',
    ratings: this.builder.array<ReturnType<InterviewFeedbackForm['ratingGroup']>>([]),
  });

  ngOnInit(): void {
    const { criteria, currentFeedback } = this.details();
    this.form.patchValue({
      recommendation: currentFeedback?.recommendation ?? '',
      summary: currentFeedback?.summary ?? '',
    });
    const ratings = new Map(currentFeedback?.ratings.map((rating) => [rating.vacancyCriterionId, rating]));
    for (const criterion of criteria) {
      const previous = ratings.get(criterion.vacancyCriterionId);
      this.form.controls.ratings.push(this.ratingGroup(previous?.rating ?? null, previous?.evidenceComment ?? ''));
    }
  }

  submit(): void {
    if (this.submitting() || this.blocked()) return;
    const { recommendation, summary, ratings } = this.form.getRawValue();
    const comment = summary.trim();
    if (!validRecommendation(recommendation)) {
      this.validation.set('Select an overall recommendation.');
      return;
    }
    if (!comment || comment.length > 5000) {
      this.validation.set('Enter a summary of up to 5000 characters.');
      return;
    }

    const submitted: SaveInterviewFeedbackRequest['ratings'][number][] = [];
    for (const [index, criterion] of this.details().criteria.entries()) {
      const rating = ratings[index]?.rating ?? null;
      const evidenceComment = ratings[index]?.evidenceComment.trim() ?? '';
      if (!validRating(rating) || !evidenceComment || evidenceComment.length > 2000) {
        this.validation.set(`Provide a score from 1 to 5 and evidence of up to 2000 characters for ${criterion.label}.`);
        return;
      }
      submitted.push({ vacancyCriterionId: criterion.vacancyCriterionId, rating, evidenceComment });
    }
    this.validation.set('');
    this.saveFeedback.emit({ recommendation, summary: comment, ratings: submitted });
  }

  private ratingGroup(rating: number | null, evidenceComment: string) {
    return this.builder.group({ rating: this.builder.control<number | null>(rating), evidenceComment });
  }
}
