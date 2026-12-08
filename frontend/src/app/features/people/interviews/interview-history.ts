import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Subject, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { InterviewApiService } from './interview-api.service';
import { colomboDate, colomboTime, interviewView } from './interview-view';

@Component({
  selector: 'app-interview-history',
  templateUrl: './interview-history.html',
  styleUrl: './interview-screens.scss',
})
export class InterviewHistory {
  private readonly api = inject(InterviewApiService);
  private readonly refresh = new Subject<void>();
  private readonly profile = inject(AuthService).profile;
  readonly interviewId = input.required<string>();
  readonly isHr = computed(() => this.profile()?.role === 'HRManager');
  readonly date = colomboDate;
  readonly time = colomboTime;
  readonly view = toSignal(toObservable(this.interviewId).pipe(
    switchMap((id) => this.refresh.pipe(
      startWith(undefined),
      switchMap(() => interviewView(this.api.getHistory(id))),
    )),
  ), { initialValue: { state: 'loading' } });

  reload(): void {
    this.refresh.next();
  }
}
