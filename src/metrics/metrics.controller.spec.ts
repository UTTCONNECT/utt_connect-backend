import { UnauthorizedException } from '@nestjs/common';
import { MetricsController } from './metrics.controller';

describe('MetricsController', () => {
  const metrics = {
    render: jest.fn().mockResolvedValue('# HELP http_requests_total'),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.METRICS_TOKEN;
  });

  afterEach(() => {
    delete process.env.METRICS_TOKEN;
  });

  it('devuelve las métricas cuando no hay token configurado', async () => {
    const controller = new MetricsController(metrics as never);

    await expect(controller.get()).resolves.toContain('http_requests_total');
  });

  it('exige el token cuando METRICS_TOKEN está definido', async () => {
    process.env.METRICS_TOKEN = 'secreto';
    const controller = new MetricsController(metrics as never);

    await expect(controller.get()).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(controller.get('Bearer secreto')).resolves.toContain(
      'http_requests_total',
    );
  });
});
