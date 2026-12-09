import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';
import {
  describeAllowedEmailDomains,
  isInstitutionalEmail,
} from '../utils/email-domain.util';

/**
 * Valida que un correo pertenezca a alguno de los dominios institucionales
 * configurados en `ALLOWED_EMAIL_DOMAINS`.
 */
export function IsInstitutionalEmail(
  options?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isInstitutionalEmail',
      target: object.constructor,
      propertyName: propertyName as string,
      options: {
        message: () =>
          `Solo se aceptan correos institucionales (${describeAllowedEmailDomains()})`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isInstitutionalEmail(value),
        defaultMessage: (_args: ValidationArguments) =>
          `Solo se aceptan correos institucionales (${describeAllowedEmailDomains()})`,
      },
    });
  };
}
