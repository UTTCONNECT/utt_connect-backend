import { ArrayNotEmpty, ArrayUnique, IsUUID } from 'class-validator';

export class AssignRolePermissionsDto {
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  permissionIds!: string[];
}
