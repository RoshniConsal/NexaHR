import { icons } from '../../../../core/ui/icon-paths';
import type { AppRole } from '../../../../core/auth/auth.models';

export interface MetricDefinition {
  readonly key: string;
  readonly icon: keyof typeof icons;
  readonly label: string;
  readonly description: string;
}

const departments: MetricDefinition = {
  key: 'active_departments',
  icon: 'building',
  label: 'Active departments',
  description: 'Currently active departments',
};

const employees: MetricDefinition = {
  key: 'active_employees',
  icon: 'people',
  label: 'Active employees',
  description: 'Currently active employees',
};

const vacancies: MetricDefinition = {
  key: 'open_vacancies',
  icon: 'briefcase',
  label: 'Open vacancies',
  description: 'Current open vacancies',
};

export const ROLE_METRICS:
  Readonly<Record<AppRole, readonly MetricDefinition[]>> = {
  CEO: [
    departments,
    employees,
    vacancies,
    {
      key: 'pending_vacancy_approvals',
      icon: 'check',
      label: 'Vacancy approvals',
      description: 'Vacancies awaiting approval',
    },
    {
      key: 'jira_project_tasks',
      icon: 'link',
      label: 'Jira project tasks',
      description: 'Available project integration data',
    },
  ],
  HRManager: [
    departments,
    employees,
    vacancies,
    {
      key: 'pending_application_reviews',
      icon: 'document',
      label: 'Application reviews',
      description: 'Applications awaiting review',
    },
    {
      key: 'pending_leave_requests',
      icon: 'calendar',
      label: 'Pending leave requests',
      description: 'Leave requests awaiting your review',
    },
    {
      key: 'pending_attendance_corrections',
      icon: 'clock',
      label: 'Attendance corrections',
      description: 'Corrections awaiting your review',
    },
  ],
  Employee: [
    {
      key: 'my_attendance',
      icon: 'clock',
      label: 'My attendance',
      description: 'Attendance sessions this month',
    },
    {
      key: 'my_pending_leave_requests',
      icon: 'calendar',
      label: 'My pending leave requests',
      description: 'Your pending leave requests',
    },
    {
      key: 'my_onboarding_tasks',
      icon: 'check',
      label: 'My onboarding tasks',
      description: 'Your pending onboarding tasks',
    },
  ],
  Candidate: [
    {
      key: 'my_applications',
      icon: 'document',
      label: 'My applications',
      description: 'Your submitted applications',
    },
    {
      key: 'upcoming_interviews',
      icon: 'calendar',
      label: 'Upcoming interviews',
      description: 'Your upcoming interviews',
    },
    {
      key: 'pending_offers',
      icon: 'briefcase',
      label: 'Pending offers',
      description: 'Offers awaiting your response',
    },
  ],
};

export const ROLE_TITLES:
  Readonly<Record<AppRole, string>> = {
  CEO: 'Executive dashboard',
  HRManager: 'HR management dashboard',
  Employee: 'Employee dashboard',
  Candidate: 'Candidate dashboard',
};

export const ROLE_DESCRIPTIONS:
  Readonly<Record<AppRole, string>> = {
  CEO: 'Monitor your organization and executive priorities.',
  HRManager: 'Manage people, recruitment and HR priorities.',
  Employee: 'View your attendance, leave and onboarding activity.',
  Candidate: 'Track your applications, interviews and offers.',
};
