/**
 * Stub CommonJS de `@nestjs/mapped-types` para pruebas unitarias.
 * El paquete real es ESM y Jest lo ejecuta en modo CommonJS.
 */
type Constructor<T = object> = new (...args: any[]) => T;

export function PartialType<T extends Constructor>(classRef: T): T {
  return class extends (classRef as Constructor) {} as T;
}
