import { ActivatedRouteSnapshot, convertToParamMap, type Route } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { VacancyRouteReuseStrategy } from './vacancy-route-reuse.strategy';

describe('VacancyRouteReuseStrategy', () => {
  const strategy = new VacancyRouteReuseStrategy();

  function snapshot(routeConfig: Route, vacancyId?: string): ActivatedRouteSnapshot {
    return {
      routeConfig,
      paramMap: convertToParamMap(vacancyId ? { vacancyId } : {}),
    } as ActivatedRouteSnapshot;
  }

  it('reuses the same vacancy details route', () => {
    const route = {
      path: 'vacancies/:vacancyId',
    };

    expect(
      strategy.shouldReuseRoute(snapshot(route, 'vacancy-a'), snapshot(route, 'vacancy-a')),
    ).toBe(true);
  });

  it('does not reuse details for a different vacancy', () => {
    const route = {
      path: 'vacancies/:vacancyId',
    };

    expect(
      strategy.shouldReuseRoute(snapshot(route, 'vacancy-b'), snapshot(route, 'vacancy-a')),
    ).toBe(false);
  });

  it('does not reuse an edit form for another vacancy', () => {
    const route = {
      path: 'vacancies/:vacancyId/edit',
    };

    expect(
      strategy.shouldReuseRoute(snapshot(route, 'vacancy-b'), snapshot(route, 'vacancy-a')),
    ).toBe(false);
  });

  it('preserves default reuse for other feature routes', () => {
    const route = {
      path: 'employees/:employeeId',
    };

    expect(strategy.shouldReuseRoute(snapshot(route), snapshot(route))).toBe(true);
  });

  it('does not reuse different route configurations', () => {
    expect(
      strategy.shouldReuseRoute(snapshot({ path: 'dashboard' }), snapshot({ path: 'reports' })),
    ).toBe(false);
  });
});
