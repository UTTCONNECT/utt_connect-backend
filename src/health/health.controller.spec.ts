import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reporta el estado del API y la base de datos', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    const controller = new HealthController(dataSource as never);

    const result = await controller.check();

    expect(dataSource.query).toHaveBeenCalledWith('SELECT 1');
    expect(result).toEqual(
      expect.objectContaining({
        status: 'ok',
        database: 'up',
      }),
    );
  });
});
