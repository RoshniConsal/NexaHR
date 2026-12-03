import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { SupportContact } from './support-contact';
import { CompanyApiService } from '../../services/company-api.service';

import type {
  SupportContactResponse,
} from '../../models/company.models';

describe('SupportContact', () => {
  const contact: SupportContactResponse = {
    isConfigured: true,
    supportEmail: 'support@example.test',
    supportPhone: '+94 11 234 5678',
    message: 'Contact HR using the provided details.',
  };

  const api = {
    getSupportContact: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    api.getSupportContact.mockReturnValue(of(contact));

    await TestBed.configureTestingModule({
      imports: [SupportContact],
      providers: [
        {
          provide: CompanyApiService,
          useValue: api,
        },
      ],
    }).compileComponents();
  });

  function create(): SupportContact {
    const fixture = TestBed.createComponent(SupportContact);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('creates the support contact component', () => {
    expect(create()).toBeTruthy();
  });

  it('loads the support contact from the API', () => {
    const component = create();

    expect(api.getSupportContact).toHaveBeenCalledTimes(1);
    expect(component.contact()).toEqual(contact);
    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('');
  });

  it('renders configured contact information', () => {
    const fixture = TestBed.createComponent(SupportContact);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent)
      .toContain('support@example.test');

    expect(fixture.nativeElement.textContent)
      .toContain('+94 11 234 5678');
  });

  it('handles an unconfigured support contact', () => {
    const value = {
      isConfigured: false,
      supportEmail: null,
      supportPhone: null,
      message: 'Not configured',
    };

    api.getSupportContact.mockReturnValue(of(value));

    const component = create();

    expect(component.contact()).toEqual(value);
    expect(component.error()).toBe('');
  });

  it('supports email-only contact details', () => {
    api.getSupportContact.mockReturnValue(of({
      ...contact,
      supportPhone: null,
    }));

    const component = create();

    expect(component.contact()?.supportPhone).toBeNull();
    expect(component.error()).toBe('');
  });

  it('supports phone-only contact details', () => {
    api.getSupportContact.mockReturnValue(of({
      ...contact,
      supportEmail: null,
    }));

    const component = create();

    expect(component.contact()?.supportEmail).toBeNull();
    expect(component.error()).toBe('');
  });

  it('generates an encoded mailto link', () => {
    const component = create();

    expect(component.emailLink('support@example.test'))
      .toBe('mailto:support%40example.test');
  });

  it.each([
    'javascript:alert(1)',
    'invalid-email',
    'support@example.test?subject=Injected',
    'support@example.test&body=Injected',
    'support@example.test#fragment',
    'support @example.test',
    'x'.repeat(257),
  ])('rejects an unsafe email link %s', value => {
    expect(create().emailLink(value)).toBeFalsy();
  });

  it('normalizes a formatted phone link', () => {
    expect(create().phoneLink('+94 (11) 234-5678'))
      .toBe('tel:+94112345678');
  });

  it.each([
    'javascript:alert(1)',
    '123abc',
    '123;456',
    '123#456',
    '12',
    '1'.repeat(31),
  ])('rejects an invalid phone link %s', value => {
    expect(create().phoneLink(value)).toBeFalsy();
  });

  it.each([
    null,
    { ...contact, isConfigured: 'true' },
    { ...contact, supportEmail: 123 },
    { ...contact, supportPhone: 123 },
    { ...contact, message: null },
  ])('rejects malformed contact responses', value => {
    api.getSupportContact.mockReturnValue(of(value));

    const component = create();

    expect(component.contact()).toBeNull();
    expect(component.error()).not.toBe('');
  });

  it.each([0, 401, 403, 429, 500])(
    'handles API failure %s',
    status => {
      api.getSupportContact.mockReturnValue(throwError(
        () => new HttpErrorResponse({ status }),
      ));

      const component = create();

      expect(component.contact()).toBeNull();
      expect(component.error()).not.toBe('');
      expect(component.loading()).toBe(false);
    },
  );

  it('retries a failed contact request', () => {
    api.getSupportContact.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 0 }),
    ));

    const component = create();

    api.getSupportContact.mockReturnValue(of(contact));

    component.load();

    expect(component.contact()).toEqual(contact);
    expect(component.error()).toBe('');
  });

  it('prevents duplicate requests while loading', () => {
    const pending = new Subject<SupportContactResponse>();

    api.getSupportContact.mockReturnValue(pending);

    const component = create();

    expect(component.loading()).toBe(true);

    component.load();

    expect(api.getSupportContact).toHaveBeenCalledTimes(1);

    pending.next(contact);
    pending.complete();

    expect(component.loading()).toBe(false);
    expect(component.contact()).toEqual(contact);
  });
});
