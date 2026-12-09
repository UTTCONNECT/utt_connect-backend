import { IsIn } from 'class-validator';

export const USER_STATUSES = [
  'pending',
  'active',
  'suspended',
  'disabled',
] as const;

export type UserStatusCode = (typeof USER_STATUSES)[number];

export class UpdateUserStatusDto {
  @IsIn(USER_STATUSES)
  statusCode: UserStatusCode;
}
