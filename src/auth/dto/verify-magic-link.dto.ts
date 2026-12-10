import { IsEmail, IsNotEmpty, IsOptional, IsString, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { IsInstitutionalEmail } from '../../common/validators/is-institutional-email.decorator';

export class VerifyMagicLinkDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  idToken?: string;

  @ValidateIf((o) => !o.idToken)
  @IsString()
  @IsNotEmpty()
  token?: string;

  @ValidateIf((o) => !o.idToken)
  @IsString()
  @IsNotEmpty()
  correlationId?: string;

  @ValidateIf((o) => !o.idToken)
  @IsEmail({}, { message: 'El correo electrónico no tiene un formato válido' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsInstitutionalEmail()
  email?: string;
}
