import {
  Controller,
  Get,
  Header,
  Headers,
  UnauthorizedException,
} from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { MetricsService } from './metrics.service';

/**
 * Endpoint de scraping para Prometheus.
 *
 * Si la variable METRICS_TOKEN está definida, exige el encabezado
 * `Authorization: Bearer <token>`. Sin token configurado queda público para
 * facilitar el scraping dentro de la red de Fly.io.
 */
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Public()
  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async get(@Headers('authorization') authorization?: string): Promise<string> {
    const token = process.env.METRICS_TOKEN;
    if (token && authorization !== `Bearer ${token}`) {
      throw new UnauthorizedException('Token de métricas inválido');
    }

    return this.metrics.render();
  }
}
