import { of } from 'rxjs';
import { MetricsInterceptor } from './metrics.interceptor';

describe('MetricsInterceptor', () => {
  it('registra método, ruta y estado al finalizar la respuesta', () => {
    const metrics = { observe: jest.fn() };
    const listeners: Record<string, () => void> = {};
    const response = {
      statusCode: 201,
      on: jest.fn((event: string, callback: () => void) => {
        listeners[event] = callback;
      }),
    };
    const request = { method: 'POST', route: { path: '/avisos' } };
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    };

    const interceptor = new MetricsInterceptor(metrics as never);
    interceptor
      .intercept(context as never, { handle: () => of('ok') })
      .subscribe();

    listeners.finish();

    expect(metrics.observe).toHaveBeenCalledWith(
      'POST',
      '/avisos',
      201,
      expect.any(Number),
    );
  });

  it('no registra el propio endpoint /metrics', () => {
    const metrics = { observe: jest.fn() };
    const response = { statusCode: 200, on: jest.fn() };
    const request = { method: 'GET', route: { path: '/metrics' } };
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    };

    const interceptor = new MetricsInterceptor(metrics as never);
    interceptor
      .intercept(context as never, { handle: () => of('ok') })
      .subscribe();

    expect(response.on).not.toHaveBeenCalled();
    expect(metrics.observe).not.toHaveBeenCalled();
  });

  it('ignora contextos que no son HTTP', () => {
    const metrics = { observe: jest.fn() };
    const context = { getType: () => 'rpc' };

    const interceptor = new MetricsInterceptor(metrics as never);
    interceptor
      .intercept(context as never, { handle: () => of('ok') })
      .subscribe();

    expect(metrics.observe).not.toHaveBeenCalled();
  });
});
