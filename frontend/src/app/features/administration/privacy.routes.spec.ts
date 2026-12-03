import { describe, expect, it } from 'vitest';

import {
  ADMINISTRATION_ROUTES,
} from './administration.routes';

import {
  ProcessingPolicy,
} from './pages/processing-policy/processing-policy';

import {
  RetentionManagement,
} from './pages/retention-management/retention-management';

import {
  LegalHolds,
} from './pages/legal-holds/legal-holds';

describe('Privacy feature routes', () => {
  const cases = [
    {
      path: 'administration/processing-policy',
      component: ProcessingPolicy,
    },
    {
      path: 'administration/retention-management',
      component: RetentionManagement,
    },
    {
      path: 'administration/legal-holds',
      component: LegalHolds,
    },
  ];

  it.each(cases)(
    'registers $path exactly once',
    ({ path }) => {
      expect(
        ADMINISTRATION_ROUTES.filter(
          route => route.path === path,
        ),
      ).toHaveLength(1);
    },
  );

  it.each(cases)(
    'requires a route guard for $path',
    ({ path }) => {
      const route = ADMINISTRATION_ROUTES.find(
        item => item.path === path,
      );

      expect(route?.canActivate).toHaveLength(1);
      expect(typeof route?.canActivate?.[0])
        .toBe('function');
    },
  );

  it.each(cases)(
    'loads the correct component for $path',
    async ({ path, component }) => {
      const route = ADMINISTRATION_ROUTES.find(
        item => item.path === path,
      );

      expect(route?.loadComponent).toBeDefined();

      const loaded = await route!.loadComponent!();

      expect(loaded).toBe(component);
    },
  );
});
