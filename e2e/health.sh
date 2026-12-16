#!/usr/bin/env bash
set -euo pipefail
url=http://127.0.0.1:8080
for attempt in {1..60}; do
  if curl -fs --max-time 3 "$url/api/health" | grep -q '"status":"UP"'; then
    curl -fsS --max-time 10 "$url/api/products" | grep -q 'Field Notes Trio'
    echo "Health and seeded catalog verified"
    exit 0
  fi
  sleep 2
done
echo 'Local health check timed out' >&2
exit 1
