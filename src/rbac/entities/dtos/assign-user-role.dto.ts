import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class AssignUserRoleDto {
  @IsUUID()
  roleId!: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;
}
