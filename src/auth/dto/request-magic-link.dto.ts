import { Transform } from 'class-transformer';
import { IsEmail } from 'class-validator';
import { IsInstitutionalEmail } from '../../common/validators/is-institutional-email.decorator';

export class RequestMagicLinkDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'El correo no tiene un formato válido' })
  @IsInstitutionalEmail()
  email: string;
}
