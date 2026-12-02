import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy } from '@angular/router';

@Injectable()
export class VacancyRouteReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(
    future: ActivatedRouteSnapshot,
    current: ActivatedRouteSnapshot,
  ): boolean {
    if (!super.shouldReuseRoute(future, current)) {
      return false;
    }

    const path = future.routeConfig?.path;

    if (path === 'vacancies/:vacancyId' || path === 'vacancies/:vacancyId/edit') {
      return future.paramMap.get('vacancyId') === current.paramMap.get('vacancyId');
    }

    return true;
  }
}
