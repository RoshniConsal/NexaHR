import type { CanDeactivateFn } from '@angular/router';
import type { MyCv } from './my-cv';

export const cvNavigationGuard: CanDeactivateFn<MyCv> = (component) => component.canLeave();
