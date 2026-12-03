import type { AppRole } from '../../../../core/auth/auth.models';

export interface MetricDefinition {
  readonly key: string;
  readonly label: string;
  readonly description: string;
}

const departments: MetricDefinition = {
  key: 'active_departments',
  label: 'Active departments',
  description: 'Currently active departments',
};

const employees: MetricDefinition = {
  key: 'active_employees',
  label: 'Active employees',
  description: 'Currently active employees',
};

const vacancies: MetricDefinition = {
  key: 'open_vacancies',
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
      label: 'Vacancy approvals',
      description: 'Vacancies awaiting approval',
    },
    {
      key: 'jira_project_tasks',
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
      label: 'Application reviews',
      description: 'Applications awaiting review',
    },
    {
      key: 'pending_leave_requests',
      label: 'Pending leave requests',
      description: 'Leave requests awaiting your review',
    },
    {
      key: 'pending_attendance_corrections',
      label: 'Attendance corrections',
      description: 'Corrections awaiting your review',
    },
  ],
  Employee: [
    {
      key: 'my_attendance',
      label: 'My attendance',
      description: 'Attendance sessions this month',
    },
    {
      key: 'my_pending_leave_requests',
      label: 'My pending leave requests',
      description: 'Your pending leave requests',
    },
    {
      key: 'my_onboarding_tasks',
      label: 'My onboarding tasks',
      description: 'Your pending onboarding tasks',
    },
  ],
  Candidate: [
    {
      key: 'my_applications',
      label: 'My applications',
      description: 'Your submitted applications',
    },
    {
      key: 'upcoming_interviews',
      label: 'Upcoming interviews',
      description: 'Your upcoming interviews',
    },
    {
      key: 'pending_offers',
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
