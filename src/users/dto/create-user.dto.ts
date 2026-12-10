import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { IsInstitutionalEmail } from '../../common/validators/is-institutional-email.decorator';

export class CreateUserDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'El correo no tiene un formato válido' })
  @IsInstitutionalEmail()
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  statusCode?: string;

  @IsOptional()
  @IsString()
  roleCode?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}
