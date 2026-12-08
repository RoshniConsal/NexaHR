import {
  AbstractControl,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';

export const passwordStrengthValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = String(control.value ?? '');

  if (!value) {
    return null;
  }

  const valid =
    value.length >= 8 &&
    value.length <= 128 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[^a-zA-Z0-9]/.test(value);

  return valid ? null : { passwordStrength: true };
};

export function matchingPasswords(
  first: string,
  second: string,
): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const password = control.get(first)?.value;
    const confirmation = control.get(second)?.value;

    if (!confirmation) {
      return null;
    }

    return password === confirmation
      ? null
      : { passwordMismatch: true };
  };
}

export const fullNameValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = String(control.value ?? '').trim();

  return value.length >= 2 && value.length <= 200
    ? null
    : { fullName: true };
};
