import { IsUUID } from 'class-validator';

export class AssignDepartmentManagerDto {
  @IsUUID()
  userId: string;
}
