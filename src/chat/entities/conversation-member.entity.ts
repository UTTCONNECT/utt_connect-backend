import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'chat_conversation_members' })
export class ConversationMember {
  @PrimaryColumn({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @CreateDateColumn({ name: 'joined_at', type: 'timestamptz' })
  joinedAt: Date;

  @CreateDateColumn({
    name: 'last_read_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  lastReadAt: Date;
}
