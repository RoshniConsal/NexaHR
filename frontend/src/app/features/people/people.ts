import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppRole } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';

interface PeopleModule {
  title: string;
  description: string;
  roles: readonly AppRole[];
  path?: string;
}

const hiringRoles = ['HRManager', 'Candidate', 'Employee'] as const;
const directoryRoles = ['HRManager', 'CEO', 'Employee'] as const;

const modules: readonly PeopleModule[] = [
  {
    title: 'Interviews',
    description: 'Review interview schedules and details.',
    roles: hiringRoles,
    path: 'interviews',
  },
  {
    title: 'Offers',
    description: 'Offer details, issued versions, and responses.',
    roles: hiringRoles,
    path: 'offers',
  },
  {
    title: 'Employee activation',
    description: 'Work email verification and activation for candidates with accepted offers.',
    roles: ['HRManager'],
  },
  {
    title: 'Employees',
    path: 'employees',
    description: 'Employee directory and employment details.',
    roles: directoryRoles,
  },
  {
    title: 'Onboarding',
    path: 'onboarding',
    description: 'Onboarding checklists, assigned tasks, and progress.',
    roles: ['HRManager', 'Employee'],
  },
  {
    title: 'HR policies',
    path: 'policies',
    description: 'Policy versions and acknowledgements.',
    roles: directoryRoles,
  },
];

@Component({
  selector: 'app-people',
  imports: [RouterLink],
  templateUrl: './people.html',
  styleUrl: './people.scss',
})
export class People {
  private readonly auth = inject(AuthService);

  readonly visibleModules = computed(() => {
    const role = this.auth.profile()?.role;
    return role ? modules.filter((module) => module.roles.includes(role)) : [];
  });
}
