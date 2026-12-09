/**
 * Stub CommonJS de `@nestjs/typeorm` para pruebas unitarias.
 * El paquete real es ESM y Jest lo ejecuta en modo CommonJS; las pruebas
 * unitarias instancian los servicios manualmente, por lo que solo se
 * requieren los decoradores y tokens de inyección.
 */
export function getRepositoryToken(entity: unknown): string {
  const name =
    typeof entity === 'function'
      ? (entity as { name?: string }).name
      : undefined;

  return `${name ?? 'Entity'}Repository`;
}

export function InjectRepository(entity: unknown): ParameterDecorator {
  void entity;
  return (): void => undefined;
}
