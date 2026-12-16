  api-check|deploy-api|deploy-api-migrate)
    [[ "${arg:-}" =~ ^deploy/[A-Za-z0-9._-]+$ ]] || { echo "usage: $verb deploy/<branch>"; exit 2; }
    if [ -n "$(dirty)" ]; then echo "STOP: server has local changes"; dirty; exit 3; fi
    API="docker compose -f docker-compose.yml -f docker-compose.apiport.yml"
    OUT=$(mktemp)
    git fetch origin "$arg"
    git checkout -B "$arg" "origin/$arg"
    git log --oneline -1
    TS=$(date -u +%Y%m%d-%H%M%S)
    if [ "$verb" != api-check ]; then
      RUN=$(docker inspect -f '{{.Image}}' lexdraft-api-1)
      if ! docker tag "$RUN" "lexdraft-api:prev-$TS" 2>/dev/null; then
        docker commit lexdraft-api-1 "lexdraft-api:prev-$TS" >/dev/null || { echo "STOP: could not save the running backend; live backend untouched"; log "aborted: rollback copy"; exit 4; }
        echo "(rollback copy saved from the running container)"
      fi
      echo "ROLLBACK_TAG=prev-$TS"
      mkdir -p /var/backups/lexdraft
      DUMP="/var/backups/lexdraft/pre-api-$TS.dump"
      docker exec lexdraft-postgres-1 pg_dump -U postgres -Fc "$POSTGRES_DB" > "$DUMP" || true
      if [ ! -s "$DUMP" ]; then echo "STOP: database backup failed; live backend untouched"; log "aborted: backup"; exit 4; fi
      echo "BACKUP=$DUMP ($(du -h "$DUMP" | cut -f1))"
      find /var/backups/lexdraft -name 'pre-api-*.dump' -mtime +30 -delete
    fi
    if ! $API build api > "$OUT" 2>&1; then tail -20 "$OUT"; echo "STOP: build failed; live backend untouched"; log "aborted: build"; exit 8; fi
    tail -1 "$OUT"
    if ! STATUS=$($API run --rm --no-deps api node dist/scripts/migrate.js --status 2>&1); then printf '%s\n' "$STATUS" | tail -10; echo "STOP: could not read database changes; live backend untouched"; log "aborted: migrate status"; exit 5; fi
    PENDING=$(printf '%s\n' "$STATUS" | grep -E '^[[:space:]]+[0-9]{4}_[^[:space:]]+\.sql$' || true)
    echo "database changes waiting: ${PENDING:-none}"
    if [ "$verb" = api-check ]; then docker images lexdraft-api --format '{{.Tag}}  {{.CreatedSince}}' | head -6; exit 0; fi
    if [ -n "$PENDING" ] && [ "$verb" != deploy-api-migrate ]; then echo "STOP: database changes waiting; live backend untouched (needs owner OK, then deploy-api-migrate)"; log "aborted: pending migrations"; exit 5; fi
    if [ -n "$PENDING" ]; then
      if ! $API run --rm --no-deps api node dist/scripts/migrate.js > "$OUT" 2>&1; then tail -20 "$OUT"; echo "STOP: migration failed; live backend untouched"; log "aborted: migration"; exit 7; fi
      tail -6 "$OUT"
    fi
    $API up -d --no-deps api
    for i in $(seq 1 30); do curl -fsS http://127.0.0.1:4000/api/health >/dev/null 2>&1 && break; sleep 3; done
    if ! curl -fsS http://127.0.0.1:4000/api/health; then
      docker tag "lexdraft-api:prev-$TS" lexdraft-api:latest
      $API up -d --no-deps api
      docker tag "lexdraft-api:prev-$TS" lexdraft-api:running
      echo; echo "STOP: new backend not healthy; old one restored (prev-$TS)"; log "rolled back to prev-$TS"; exit 6
    fi
    docker tag lexdraft-api:latest lexdraft-api:running
    echo; log "ok api $(git rev-parse --short HEAD) rollback prev-$TS"
    git log --oneline -1 ;;
  rollback-api)
    [[ "${arg:-}" =~ ^prev-[0-9]{8}-[0-9]{6}$ ]] || { echo "usage: rollback-api prev-YYYYMMDD-HHMMSS"; exit 2; }
    docker image inspect "lexdraft-api:$arg" >/dev/null 2>&1 || { echo "no saved backend lexdraft-api:$arg"; exit 2; }
    docker tag "lexdraft-api:$arg" lexdraft-api:latest
    docker compose -f docker-compose.yml -f docker-compose.apiport.yml up -d --no-deps api
    docker tag "lexdraft-api:$arg" lexdraft-api:running
    for i in $(seq 1 30); do curl -fsS http://127.0.0.1:4000/api/health >/dev/null 2>&1 && break; sleep 3; done
    curl -fsS http://127.0.0.1:4000/api/health || echo "WARN: backend not healthy"
    echo; log "ok rollback-api $arg" ;;
  api-logs)
    docker logs --tail 200 lexdraft-api-1 2>&1 ;;
  *) echo "usage: status | deploy deploy/<branch> | rollback prev-<ts> | logs | api-check deploy/<branch> | deploy-api deploy/<branch> | deploy-api-migrate deploy/<branch> | rollback-api prev-<ts> | api-logs"; exit 2 ;;
esac
