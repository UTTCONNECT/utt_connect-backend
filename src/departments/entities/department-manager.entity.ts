import { CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity({ name: 'department_managers' })
@Index('uq_department_managers_user', ['userId'], { unique: true })
export class DepartmentManager {
  @PrimaryColumn({ name: 'department_id', type: 'uuid' })
  departmentId: string;

  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @CreateDateColumn({ name: 'assigned_at', type: 'timestamptz' })
  assignedAt: Date;
}
