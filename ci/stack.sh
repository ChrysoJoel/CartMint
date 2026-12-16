#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ ${CI_STACK:-} =~ ^cartmint-ci-[0-9]+-[0-9]+$ ]] || exit 2
export DB_PASSWORD="$(openssl rand -hex 20)" MYSQL_ROOT_PASSWORD="$(openssl rand -hex 20)"
export VITE_SENTRY_DSN='' SENTRY_DSN='' ADMIN_EMAIL='' ADMIN_PASSWORD=''
# Only the isolated app gets this one-run bootstrap credential.
CI_ADMIN_PASSWORD=$(openssl rand -hex 24)
export CI_ADMIN_PASSWORD
unset COMPOSE_FILE COMPOSE_PROFILES
compose=(docker compose --env-file /dev/null -p "$CI_STACK" -f compose.yaml -f ci/compose.yaml)
case "${1:-}" in
  validate) docker compose --env-file /dev/null -f compose.yaml config -q
            "${compose[@]}" config -q ;;
  up) "${compose[@]}" up -d --build --wait --wait-timeout 180 ;;
  health|test)
    app=$("${compose[@]}" ps -q app)
    [[ -n $app ]] || { echo 'CI app is not running' >&2; exit 1; }
    version=$(node -p "require('./e2e/package.json').devDependencies['@playwright/test']")
    [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
    if [[ $1 == test ]]; then
      # Only read from this run's isolated compose project, never the host environment.
      CI_ADMIN_PASSWORD=$(docker exec "$app" printenv ADMIN_PASSWORD)
      [[ $CI_ADMIN_PASSWORD =~ ^[0-9a-f]{48}$ ]] || exit 2
    fi
    runner=(docker run --init --rm --network "container:$app" --shm-size=512m
      -v "$PWD/e2e:/suite" -w /suite -e CI=true -e CI_ADMIN_PASSWORD
      "mcr.microsoft.com/playwright:v${version}-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe")
    if [[ $1 == health ]]; then
      "${runner[@]}" bash health.sh
    else
      "${runner[@]}" npm test
    fi ;;
  down) "${compose[@]}" down -v --remove-orphans --rmi local ;;
  *) exit 2 ;;
esac
