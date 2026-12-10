# Monitoreo — UTT Connect

Implementación de la opción A: el backend expone `GET /metrics` con
`@prometheus-io/client`; Prometheus lo consulta y Grafana lo visualiza.

## 1. Endpoint

```
GET https://utt-connect-backend.fly.dev/metrics
```

Incluye:

- Métricas por defecto de Node.js (CPU, memoria, event loop, GC).
- `http_requests_total{method,route,status}`: conteo de solicitudes.
- `http_request_duration_seconds{method,route,status}`: histograma de latencia.

Si defines `METRICS_TOKEN` en Fly.io, el endpoint exige:

```
Authorization: Bearer <token>
```

## 2. Levantar Prometheus y Grafana

```bash
cd monitoring
docker compose up -d
```

- Prometheus: http://localhost:9090
- Grafana: http://localhost:3001 (admin / admin)

En Grafana agrega la fuente de datos Prometheus con la URL
`http://prometheus:9090` (o `http://localhost:9090` si corres Grafana fuera
de Docker).

## 3. Consultas útiles

```promql
# Solicitudes por minuto
sum(rate(http_requests_total[1m]))

# Latencia p95
histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le))

# Porcentaje de errores 5xx
sum(rate(http_requests_total{status=~"5.."}[5m]))
  /
sum(rate(http_requests_total[5m]))

# CPU del proceso
rate(process_cpu_seconds_total[1m])

# Memoria usada
nodejs_heap_size_used_bytes
```

## 4. Alertas sugeridas

- `http_requests_total{status=~"5.."}` > 5 % durante 5 minutos.
- `http_request_duration_seconds` p95 > 2 s durante 5 minutos.
- `up{job="utt-connect-backend"} == 0` durante 2 minutos.

## 5. Fly.io

El endpoint queda disponible en la URL pública. Si prefieres no exponerlo,
configura `METRICS_TOKEN` y usa el bloque `authorization` comentado en
`prometheus.yml`.
