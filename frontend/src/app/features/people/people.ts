import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppRole } from '../../core/auth/auth.models';
import { icons } from '../../core/ui/icon-paths';
import { AuthService } from '../../core/auth/auth.service';

interface PeopleModule {
  title: string;
  icon: keyof typeof icons;
  description: string;
  roles: readonly AppRole[];
  path?: string;
}

const hiringRoles = ['HRManager', 'Candidate', 'Employee'] as const;
const directoryRoles = ['HRManager', 'CEO', 'Employee'] as const;

const modules: readonly PeopleModule[] = [
  {
    title: 'Interviews',
    icon: 'calendar',
    description: 'Review interview schedules and details.',
    roles: hiringRoles,
    path: 'interviews',
  },
  {
    title: 'Offers',
    icon: 'briefcase',
    description: 'Offer details, issued versions, and responses.',
    roles: hiringRoles,
    path: 'offers',
  },
  {
    title: 'Employee activation',
    icon: 'check',
    description: 'Open an eligible accepted offer in Offers and select Continue to employee activation to verify the work email and activate the employee.',
    roles: ['HRManager'],
  },
  {
    title: 'Employees',
    icon: 'people',
    path: 'employees',
    description: 'Employee directory and employment details.',
    roles: directoryRoles,
  },
  {
    title: 'Onboarding',
    icon: 'check',
    path: 'onboarding',
    description: 'Onboarding checklists, assigned tasks, and progress.',
    roles: ['HRManager', 'Employee'],
  },
  {
    title: 'HR policies',
    icon: 'shield',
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
  readonly icons = icons;
  private readonly auth = inject(AuthService);

  readonly visibleModules = computed(() => {
    const role = this.auth.profile()?.role;
    return role ? modules.filter((module) => module.roles.includes(role)) : [];
  });
}
