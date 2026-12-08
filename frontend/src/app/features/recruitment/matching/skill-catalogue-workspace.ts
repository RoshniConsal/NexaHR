import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { sameId, sameNullableId } from '../cv-review/cv-review-lifecycle';
import type { SkillCatalogueEntry, SkillCatalogueResponse } from './matching.models';
import { SkillCatalogueService } from './matching.service';
import { errorCode, INVALID_RESPONSE, requestError } from './matching.validation';
import { RecruitmentSession } from './recruitment-session';
import { catalogueFingerprint, validateCatalogue } from './skill-catalogue.validation';

@Component({
  selector: 'app-skill-catalogue-workspace',
  imports: [DatePipe, RouterLink],
  templateUrl: './skill-catalogue-workspace.html',
  styleUrl: './matching.scss',
})
export class SkillCatalogueWorkspace extends RecruitmentSession implements OnInit, OnDestroy {
  private readonly service = inject(SkillCatalogueService);
  readonly catalogue = signal<SkillCatalogueResponse | null>(null);
  readonly draft = signal<readonly SkillCatalogueEntry[] | null>(null);
  readonly query = signal('');
  readonly reason = signal('');
  readonly loading = signal(false);
  readonly publishing = signal(false);
  readonly refreshRequired = signal(false);
  readonly reconcileRequired = signal(false);
  readonly noChangeEntries = signal<string | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  private readonly showValidation = signal(false);
  private base: SkillCatalogueResponse | null = null;

  readonly dirty = computed(() => {
    const draft = this.draft();
    return (
      draft !== null &&
      (this.reason() !== '' ||
        catalogueFingerprint(draft) !== catalogueFingerprint(this.catalogue()?.entries ?? []))
    );
  });

  readonly filtered = computed(() => {
    const search = this.query().trim().toLowerCase();
    return (this.catalogue()?.entries ?? []).filter(
      (item) =>
        item.canonicalName.toLowerCase().includes(search) ||
        item.synonyms.some((alias) => alias.toLowerCase().includes(search)),
    );
  });

  private readonly validation = computed(() =>
    validateCatalogue(this.catalogue()?.version ?? -1, this.reason(), this.draft() ?? []),
  );
  readonly errors = computed(() => (this.showValidation() ? this.validation().errors : []));
  readonly canEdit = computed(
    () =>
      this.hasSession() &&
      this.catalogue()?.canPublish === true &&
      !this.loading() &&
      !this.publishing(),
  );
  readonly canPublish = computed(() => {
    const draft = this.draft();
    return (
      this.canEdit() &&
      draft !== null &&
      !this.refreshRequired() &&
      !this.reconcileRequired() &&
      this.noChangeEntries() !== catalogueFingerprint(this.validation().request?.entries ?? draft)
    );
  });

  ngOnInit(): void {
    this.refresh();
  }

  ngOnDestroy(): void {
    this.cancelRequests();
    this.clearPrivateState();
  }

  refresh(): void {
    if (!this.hasSession() || this.publishing() || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.watch(
      this.service.current(),
      (value) => {
        this.loading.set(false);
        const hadUncertainty = this.refreshRequired();
        this.refreshRequired.set(false);
        this.catalogue.set(value);
        if (!value.canPublish) {
          this.resetDraft();
        } else if (
          this.draft() !== null &&
          (hadUncertainty || this.base?.version !== value.version || this.base?.id !== value.id)
        ) {
          this.reconcileRequired.set(true);
        }
      },
      (error) => {
        this.loading.set(false);
        this.error.set(
          requestError(error, 'The skill catalogue could not be loaded. Refresh to try again.'),
        );
        this.refreshRequired.set(true);
      },
    );
  }

  startDraft(): void {
    if (!this.canEdit() || this.refreshRequired() || this.draft() !== null) return;
    this.base = this.catalogue();
    this.draft.set(
      this.base!.entries.map((entry) => ({
        canonicalName: entry.canonicalName,
        synonyms: [...entry.synonyms],
      })),
    );
    this.notice.set('');
  }

  reconcile(keepDraft: boolean): void {
    if (!this.canEdit() || !this.reconcileRequired() || this.refreshRequired()) return;
    if (!keepDraft) {
      this.resetDraft();
      this.startDraft();
    } else {
      this.base = this.catalogue();
      this.reconcileRequired.set(false);
    }
    this.error.set('');
  }

  addSkill(): void {
    const draft = this.draft();
    if (this.canEdit() && draft && draft.length < 500) {
      this.draft.set([...draft, { canonicalName: '', synonyms: [] }]);
    }
  }

  removeSkill(index: number): void {
    if (this.canEdit())
      this.draft.update((draft) => draft?.filter((_, position) => position !== index) ?? null);
  }

  editName(index: number, canonicalName: string): void {
    this.editEntry(index, (entry) => ({ ...entry, canonicalName }));
  }

  addSynonym(index: number): void {
    this.editEntry(index, (entry) =>
      entry.synonyms.length >= 50 ? entry : { ...entry, synonyms: [...entry.synonyms, ''] },
    );
  }

  editSynonym(index: number, alias: number, value: string): void {
    this.editEntry(index, (entry) => ({
      ...entry,
      synonyms: entry.synonyms.map((current, position) => (position === alias ? value : current)),
    }));
  }

  removeSynonym(index: number, alias: number): void {
    this.editEntry(index, (entry) => ({
      ...entry,
      synonyms: entry.synonyms.filter((_, position) => position !== alias),
    }));
  }

  private editEntry(
    index: number,
    edit: (entry: SkillCatalogueEntry) => SkillCatalogueEntry,
  ): void {
    if (this.canEdit())
      this.draft.update(
        (draft) => draft?.map((item, position) => (position === index ? edit(item) : item)) ?? null,
      );
  }

  setReason(reason: string): void {
    if (this.canEdit()) this.reason.set(reason);
  }

  publish(event: Event): void {
    event.preventDefault();
    const base = this.base;
    if (
      !this.canPublish() ||
      !base ||
      (base !== this.catalogue() &&
        (base.version !== this.catalogue()?.version || base.id !== this.catalogue()?.id))
    )
      return;

    this.showValidation.set(true);
    const { request } = this.validation();
    if (
      !request ||
      !window.confirm(
        'Publish this reviewed skill catalogue? Existing matching runs may become stale.',
      )
    )
      return;
    this.publishing.set(true);
    this.error.set('');
    this.notice.set('');
    this.watch(
      this.service.publish(request),
      (value) => {
        this.publishing.set(false);
        if (
          value.version !== base.version + 1 ||
          !sameNullableId(value.previousVersionId, base.version ? base.id : null) ||
          !sameId(value.publishedByUserId, this.actor?.userId ?? '') ||
          !value.canPublish ||
          value.reviewReason !== request.reviewReason ||
          value.contentSha256Hash === base.contentSha256Hash
        ) {
          this.failedPublication(INVALID_RESPONSE);
          return;
        }
        this.catalogue.set(value);
        this.resetDraft();
        this.notice.set(`Skill catalogue version ${value.version} published.`);
      },
      (error) => this.failedPublication(error),
    );
  }

  private failedPublication(error: unknown): void {
    this.publishing.set(false);
    const code = errorCode(error);
    const message = requestError(error, 'The publication outcome could not be verified.');
    if (code === 'catalogue_no_change') {
      const entries = this.validation().request?.entries;
      if (entries) this.noChangeEntries.set(catalogueFingerprint(entries));
      this.error.set(message);
      return;
    }
    if (code === 'invalid_catalogue') {
      this.error.set(message);
      return;
    }
    this.refreshRequired.set(true);
    this.error.set(`${message} Refresh the published catalogue before reconciling your draft.`);
  }

  canLeave(): boolean {
    if (!this.hasSession()) return true;
    if (this.publishing()) return false;
    return (
      !(this.dirty() || (this.refreshRequired() && this.draft())) ||
      window.confirm('Leave the skill catalogue? Unpublished edits will be lost.')
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (
      this.hasSession() &&
      (this.dirty() || this.publishing() || (this.refreshRequired() && this.draft()))
    ) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  private resetDraft(): void {
    this.base = null;
    this.draft.set(null);
    this.reason.set('');
    this.reconcileRequired.set(false);
    this.noChangeEntries.set(null);
    this.showValidation.set(false);
  }

  protected clearPrivateState(): void {
    this.catalogue.set(null);
    this.resetDraft();
    this.query.set('');
    this.loading.set(false);
    this.publishing.set(false);
    this.refreshRequired.set(false);
    this.notice.set('');
    this.error.set('');
  }
}
