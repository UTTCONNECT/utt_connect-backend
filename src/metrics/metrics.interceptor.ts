import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { MetricsService } from './metrics.service';

interface MetricsRequest {
  method?: string;
  route?: { path?: string };
  url?: string;
}

interface MetricsResponse {
  statusCode?: number;
  on?: (event: string, callback: () => void) => void;
}

/**
 * Registra el conteo y la duración de cada solicitud HTTP al finalizar.
 * La ruta se toma de la definición del controlador para evitar cardinalidad
 * alta por parámetros o query strings.
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<MetricsRequest>();
    const response = http.getResponse<MetricsResponse>();
    const method = request.method ?? 'UNKNOWN';
    const route =
      request.route?.path ?? request.url?.split('?')[0] ?? 'unknown';

    // No medimos el propio scrape para no contaminar las series.
    if (route === '/metrics') {
      return next.handle();
    }

    const start = process.hrtime.bigint();
    if (typeof response.on === 'function') {
      response.on('finish', () => {
        const seconds = Number(process.hrtime.bigint() - start) / 1e9;
        this.metrics.observe(
          method,
          route,
          response.statusCode ?? 0,
          seconds,
        );
      });
    }

    return next.handle();
  }
}
