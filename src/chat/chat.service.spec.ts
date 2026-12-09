import { ForbiddenException } from '@nestjs/common';
import { ChatService } from './chat.service';

describe('ChatService', () => {
  let service: ChatService;
  let conversations: {
    findOneBy: jest.Mock;
    createQueryBuilder: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    query: jest.Mock;
  };
  let members: {
    findOneBy: jest.Mock;
    insert: jest.Mock;
    update: jest.Mock;
    find: jest.Mock;
  };
  let messages: {
    create: jest.Mock;
    save: jest.Mock;
    findAndCount: jest.Mock;
  };
  let departmentsService: {
    findOne: jest.Mock;
    isManager: jest.Mock;
    getManagerIds: jest.Mock;
  };
  let notifications: { sendToUser: jest.Mock };
  let rbac: { hasPermission: jest.Mock };
  let audit: { record: jest.Mock };

  const conversationView = {
    id: 'c1',
    type: 'department',
    departmentId: 'dep-1',
    departmentName: 'TI',
    title: 'TI',
    createdBy: 'user-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    lastMessage: null,
    lastMessageAt: null,
    unread: 0,
  };

  beforeEach(() => {
    const queryBuilder = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };

    conversations = {
      findOneBy: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
      query: jest.fn().mockResolvedValue([conversationView]),
    };
    members = {
      findOneBy: jest.fn(),
      insert: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([]),
    };
    messages = {
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    departmentsService = {
      findOne: jest.fn().mockResolvedValue({ id: 'dep-1', name: 'TI' }),
      isManager: jest.fn().mockResolvedValue(false),
      getManagerIds: jest.fn().mockResolvedValue(['manager-1']),
    };
    notifications = { sendToUser: jest.fn().mockResolvedValue({}) };
    rbac = { hasPermission: jest.fn().mockResolvedValue(true) };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new ChatService(
      conversations as never,
      members as never,
      messages as never,
      departmentsService as never,
      notifications as never,
      rbac as never,
      audit as never,
    );
  });

  it('crea la conversación con el solicitante y los gestores', async () => {
    conversations.save.mockResolvedValueOnce({ id: 'c1' });
    conversations.findOneBy.mockResolvedValueOnce({ id: 'c1' });

    const result = await service.startConversation('user-1', {
      departmentId: 'dep-1',
    });

    expect(members.insert).toHaveBeenCalledWith([
      { conversationId: 'c1', userId: 'user-1' },
      { conversationId: 'c1', userId: 'manager-1' },
    ]);
    expect(result.id).toBe('c1');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'chat.conversation_started',
      }),
    );
  });

  it('rechaza iniciar chat sin permiso ni gestión del departamento', async () => {
    rbac.hasPermission.mockResolvedValueOnce(false);

    await expect(
      service.startConversation('user-1', { departmentId: 'dep-1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('permite participar a un miembro existente', async () => {
    conversations.findOneBy.mockResolvedValueOnce({
      id: 'c1',
      archivedAt: null,
      departmentId: 'dep-1',
    });
    members.findOneBy.mockResolvedValueOnce({
      conversationId: 'c1',
      userId: 'user-1',
    });

    await expect(service.assertMembership('user-1', 'c1')).resolves.toEqual(
      expect.objectContaining({ id: 'c1' }),
    );
  });

  it('agrega como miembro al gestor del departamento', async () => {
    conversations.findOneBy.mockResolvedValueOnce({
      id: 'c1',
      archivedAt: null,
      departmentId: 'dep-1',
    });
    members.findOneBy.mockResolvedValueOnce(null);
    departmentsService.isManager.mockResolvedValueOnce(true);

    await service.assertMembership('manager-1', 'c1');

    expect(members.insert).toHaveBeenCalledWith({
      conversationId: 'c1',
      userId: 'manager-1',
    });
  });

  it('rechaza a usuarios ajenos a la conversación', async () => {
    conversations.findOneBy.mockResolvedValueOnce({
      id: 'c1',
      archivedAt: null,
      departmentId: 'dep-1',
    });
    members.findOneBy.mockResolvedValueOnce(null);
    departmentsService.isManager.mockResolvedValueOnce(false);

    await expect(
      service.assertMembership('intruso', 'c1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('envía el mensaje y audita el evento', async () => {
    conversations.findOneBy.mockResolvedValueOnce({
      id: 'c1',
      archivedAt: null,
      departmentId: null,
    });
    members.findOneBy.mockResolvedValueOnce({
      conversationId: 'c1',
      userId: 'user-1',
    });
    const message = {
      id: 'msg-1',
      conversationId: 'c1',
      senderUserId: 'user-1',
      body: 'Hola',
      attachments: [],
    };
    messages.save.mockResolvedValueOnce(message);

    const result = await service.sendMessage('user-1', 'c1', {
      body: 'Hola',
    });

    expect(result).toBe(message);
    expect(conversations.save).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'chat.message_sent',
        resourceId: 'c1',
      }),
    );
  });

  it('actualiza la última lectura al marcar como leído', async () => {
    conversations.findOneBy.mockResolvedValueOnce({
      id: 'c1',
      archivedAt: null,
      departmentId: null,
    });
    members.findOneBy.mockResolvedValueOnce({
      conversationId: 'c1',
      userId: 'user-1',
    });

    const result = await service.markRead('user-1', 'c1');

    expect(members.update).toHaveBeenCalledWith(
      { conversationId: 'c1', userId: 'user-1' },
      { lastReadAt: expect.any(Date) as unknown },
    );
    expect(result.lastReadAt).toBeInstanceOf(Date);
  });
});
