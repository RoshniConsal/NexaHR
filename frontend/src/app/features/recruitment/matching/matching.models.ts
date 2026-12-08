export interface MatchCriterion {
  readonly id: string;
  readonly kind: 'RequiredSkill' | 'PreferredSkill' | 'InterviewCriterion' | 'ReviewFlag';
  readonly label: string;
  readonly weight: number;
}

export interface MatchEvidence {
  readonly criterionId: string;
  readonly kind: 'RequiredSkill' | 'PreferredSkill';
  readonly label: string;
  readonly weight: number;
  readonly status: 'Matched' | 'NotEvidenced';
  readonly reviewedSkillIndex: number | null;
  readonly reviewedSkill: string | null;
  readonly awardedWeight: number;
}

export interface ExperienceAssessment {
  readonly assessment: {
    readonly requiredYears: number | null;
    readonly evidencedMonths: number;
    readonly evidencedYears: number;
    readonly completeRecords: number;
    readonly incompleteRecords: number;
    readonly status:
      'NotRequired' | 'MinimumEvidenced' | 'InsufficientEvidence' | 'MinimumNotEvidenced';
    readonly assessmentDate: string;
  };
  readonly reviewFlags: readonly {
    readonly criterionId: string;
    readonly label: string;
    readonly status: 'RequiresHumanReview';
  }[];
}

export interface CvMatchResponse {
  readonly id: string;
  readonly applicationId: string;
  readonly documentId: string;
  readonly vacancyRevisionId: string;
  readonly cvReviewVersionId: string;
  readonly skillCatalogueVersionId: string;
  readonly version: number;
  readonly ruleVersion: string;
  readonly sourceSha256Hash: string;
  readonly inputSha256Hash: string;
  readonly matchedWeight: number;
  readonly totalWeight: number;
  readonly score: number | null;
  readonly scoreStatus: 'Scored' | 'NotScored';
  readonly isStale: boolean;
  readonly staleReasons: readonly string[];
  readonly createdAtUtc: string;
  readonly criteria: readonly MatchCriterion[] | null;
  readonly evidence: readonly MatchEvidence[] | null;
  readonly experienceAssessment: ExperienceAssessment | null;
}

export interface MatchResult extends CvMatchResponse {
  readonly criteria: readonly MatchCriterion[];
  readonly evidence: readonly MatchEvidence[];
  readonly experienceAssessment: ExperienceAssessment;
}

export interface SkillCatalogueEntry {
  readonly canonicalName: string;
  readonly synonyms: readonly string[];
}

export interface SkillCatalogueVersionSummary {
  readonly id: string;
  readonly version: number;
  readonly previousVersionId: string | null;
  readonly contentSha256Hash: string;
  readonly publishedByUserId: string;
  readonly publishedAtUtc: string;
}

export interface SkillCatalogueResponse extends SkillCatalogueVersionSummary {
  readonly reviewReason: string;
  readonly entries: readonly SkillCatalogueEntry[];
  readonly versionIndex: readonly SkillCatalogueVersionSummary[];
  readonly canPublish: boolean;
}

export interface PublishSkillCatalogueRequest {
  readonly expectedVersion: number;
  readonly reviewReason: string;
  readonly entries: readonly SkillCatalogueEntry[];
}
