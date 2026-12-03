import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  AttendanceApiService,
} from './attendance-api.service';

import {
  resolveOwnEmployee,
} from './attendance-identity.models';

import type {
  AttendanceEmployeeIdentity,
} from './attendance-identity.models';

@Injectable({ providedIn: 'root' })
export class AttendanceIdentityService {
  private readonly api = inject(AttendanceApiService);

  async resolve(
    userId: string,
  ): Promise<AttendanceEmployeeIdentity | null> {
    if (!userId.trim()) {
      return null;
    }

    const matches: AttendanceEmployeeIdentity[] = [];
    let page = 1;
    let received = 0;
    let expectedTotal: number | undefined;

    while (true) {
      const result = await firstValueFrom(
        this.api.getEmployeeDirectory(page, 100),
      );

      const data = result.data;

      if (
        !result.success
        || !data
        || data.page !== page
        || !Array.isArray(data.items)
        || !Number.isSafeInteger(data.totalCount)
        || data.totalCount < 0
        || data.pageSize < 1
        || data.items.length > data.pageSize
      ) {
        throw new Error(
          'Employee identity could not be verified.',
        );
      }

      if (
        expectedTotal !== undefined
        && expectedTotal !== data.totalCount
      ) {
        throw new Error(
          'Employee directory changed. Please retry.',
        );
      }

      expectedTotal = data.totalCount;

      for (const employee of data.items) {
        if (
          typeof employee.userId !== 'string'
          || typeof employee.id !== 'string'
        ) {
          throw new Error(
            'Invalid employee identity response.',
          );
        }

        if (
          employee.userId.toLowerCase()
          === userId.toLowerCase()
        ) {
          matches.push(employee);
        }
      }

      received += data.items.length;

      if (received > data.totalCount) {
        throw new Error(
          'Invalid employee directory pagination.',
        );
      }

      if (received === data.totalCount) {
        break;
      }

      if (!data.items.length || page >= 1000) {
        throw new Error(
          'Employee directory could not be fully verified.',
        );
      }

      page++;
    }

    return resolveOwnEmployee(matches, userId);
  }
}
