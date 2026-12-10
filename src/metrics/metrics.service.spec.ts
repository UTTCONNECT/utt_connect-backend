import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  it('expone métricas por defecto y métricas HTTP', async () => {
    const service = new MetricsService();

    service.observe('GET', '/health', 200, 0.012);

    const output = await service.render();

    expect(output).toContain('http_requests_total');
    expect(output).toContain('http_request_duration_seconds');
    expect(output).toContain('process_cpu_seconds_total');
  });

  it('acumula las solicitudes por método, ruta y estado', async () => {
    const service = new MetricsService();

    service.observe('GET', '/x', 200, 0.02);
    service.observe('GET', '/x', 200, 0.03);

    const output = await service.render();
    const line = output
      .split('\n')
      .find(
        (item) =>
          item.includes('http_requests_total') &&
          item.includes('method="GET"') &&
          item.includes('route="/x"') &&
          item.includes('status="200"'),
      );

    expect(line).toContain('} 2');
  });

  it('publica el content type de Prometheus', () => {
    const service = new MetricsService();

    expect(service.contentType).toContain('text/plain');
    expect(service.contentType).toContain('version=0.0.4');
  });
});
