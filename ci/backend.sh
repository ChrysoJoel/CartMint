#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Ignore host database settings. Only the container started below is a valid target.
unset TEST_DB_URL TEST_DB_USER TEST_DB_PASSWORD DB_URL DB_USER DB_PASSWORD
unset SPRING_DATASOURCE_URL SPRING_DATASOURCE_USERNAME SPRING_DATASOURCE_PASSWORD
unset SPRING_APPLICATION_JSON SPRING_CONFIG_LOCATION SPRING_CONFIG_ADDITIONAL_LOCATION
export SENTRY_DSN='' SENTRY_ENABLED=false
export MYSQL_PASSWORD="$(openssl rand -hex 20)"
export MYSQL_ROOT_PASSWORD="$(openssl rand -hex 20)"
id=$(docker run -d --rm --tmpfs /var/lib/mysql -p 127.0.0.1::3306 \
  -e MYSQL_DATABASE=cartmint -e MYSQL_USER=cartmint -e MYSQL_PASSWORD -e MYSQL_ROOT_PASSWORD mysql:8.4@sha256:2eefa37102820b382a2655dd5f0d3c237dc9e7101881cf8606f0552b134676ac)
trap 'docker rm -f "$id" >/dev/null' EXIT
unset MYSQL_ROOT_PASSWORD
for attempt in {1..90}; do
  if docker exec "$id" sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ucartmint cartmint -e "SELECT 1"' >/dev/null 2>&1; then
    break
  fi
  if [[ $attempt == 90 ]]; then echo "MySQL readiness timeout" >&2; exit 1; fi
  sleep 2
done
address=$(docker port "$id" 3306/tcp)
[[ $address =~ ^127\.0\.0\.1:[0-9]+$ ]]
export TEST_DB_URL="jdbc:mysql://$address/cartmint?allowPublicKeyRetrieval=true&sslMode=DISABLED"
export TEST_DB_USER=cartmint TEST_DB_PASSWORD="$MYSQL_PASSWORD"
unset MYSQL_PASSWORD
mvn -B -ntp -DfailIfNoTests=true clean verify
for suite in CheckoutUnitTest StoreIntegrationTest MonitoringTest; do
  test -s "target/surefire-reports/TEST-shop.cartmint.$suite.xml"
done
