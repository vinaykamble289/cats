#!/bin/sh
# All-in-one container entrypoint: local Redis cache + every HireFlow service.
# The gateway (GATEWAY_PORT, default 7860) serves both the API and the web app.
set -e

# Pure cache, same settings as docker-compose.yml (no persistence, evict only TTL keys)
redis-server --port 6379 --bind 127.0.0.1 \
  --maxmemory 256mb --maxmemory-policy volatile-lru \
  --save "" --appendonly no \
  --dir /tmp --pidfile /tmp/redis.pid --daemonize yes

exec node scripts/start.mjs
