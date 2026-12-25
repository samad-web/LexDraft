  ship|ship-api|ship-api-migrate)
    # Images come ready-built from GitHub (.github/workflows/images.yml), one per
    # commit. Nothing is built here. Live containers stay untouched on any STOP.
    [[ "${arg:-}" =~ ^deploy/[A-Za-z0-9._-]+$ ]] || { echo "usage: $verb deploy/<branch>"; exit 2; }
    exec 9>/run/difai-ship.lock
    flock -n 9 || { echo "STOP: another release is running"; exit 3; }
    if [ -n "$(dirty)" ]; then echo "STOP: server has local changes"; dirty; exit 3; fi
    APPN=api; [ "$verb" = ship ] && APPN=web
    CTR="lexdraft-$APPN-1"; LOCAL="lexdraft-$APPN"
    DC="docker compose -f docker-compose.yml -f docker-compose.apiport.yml"; [ "$APPN" = web ] && DC="$COMPOSE"
    git fetch origin "$arg"
    SHA=$(git rev-parse "origin/$arg")
    IMG="ghcr.io/samad-web/lexdraft-$APPN:$SHA"
    echo "downloading $APPN ${SHA:0:7}"
    docker pull -q "$IMG" || { echo "STOP: no ready image for ${SHA:0:7}; is the GitHub build finished?"; log "aborted: no image"; exit 8; }
    if [ "$APPN" = web ]; then
      docker run --rm --entrypoint grep "$IMG" -rlq apps.googleusercontent.com /usr/share/nginx/html/assets || { echo "STOP: new image has no Google sign-in"; log "aborted: no google"; exit 4; }
    fi
    git checkout -B "$arg" "origin/$arg"
    TS=$(date -u +%Y%m%d-%H%M%S)
    RUN=$(docker inspect -f '{{.Image}}' "$CTR")
    if ! docker tag "$RUN" "$LOCAL:prev-$TS" 2>/dev/null; then
      docker commit "$CTR" "$LOCAL:prev-$TS" >/dev/null || { echo "STOP: could not save the running version"; log "aborted: rollback copy"; exit 4; }
    fi
    echo "ROLLBACK_TAG=prev-$TS"
    back(){ docker tag "$LOCAL:prev-$TS" "$LOCAL:latest"; }
    if [ "$APPN" = api ]; then
      echo "backing up the database"
      mkdir -p /var/backups/lexdraft
      DUMP="/var/backups/lexdraft/pre-api-$TS.dump"
      docker exec lexdraft-postgres-1 pg_dump -U postgres -Fc "$POSTGRES_DB" > "$DUMP" || { rm -f "$DUMP"; echo "STOP: database backup failed"; log "aborted: backup"; exit 4; }
      [ -s "$DUMP" ] || { echo "STOP: database backup is empty"; log "aborted: backup"; exit 4; }
      echo "BACKUP=$DUMP ($(du -h "$DUMP" | cut -f1))"
      find /var/backups/lexdraft -name 'pre-api-*.dump' -mtime +30 -delete
      docker tag "$IMG" "$LOCAL:latest"
      if ! STATUS=$($DC run --rm --no-deps api node dist/scripts/migrate.js --status 2>&1); then back; printf '%s\n' "$STATUS" | tail -10; echo "STOP: could not read database changes"; log "aborted: migrate status"; exit 5; fi
      PENDING=$(printf '%s\n' "$STATUS" | grep -E '^[[:space:]]+[0-9]{4}_[^[:space:]]+\.sql$' || true)
      echo "database changes waiting: ${PENDING:-none}"
      if [ -n "$PENDING" ]; then
        if [ "$verb" != ship-api-migrate ]; then back; echo "STOP: database changes waiting (needs owner OK, then ship-api-migrate)"; log "aborted: pending migrations"; exit 5; fi
        if ! MIG=$($DC run --rm --no-deps api node dist/scripts/migrate.js 2>&1); then back; printf '%s\n' "$MIG" | tail -20; echo "STOP: migration failed"; log "aborted: migration"; exit 7; fi
        printf '%s\n' "$MIG" | tail -6
      fi
      URL=http://127.0.0.1:4000/api/health
    else
      docker tag "$IMG" "$LOCAL:latest"
      URL=http://127.0.0.1:8081/
    fi
    echo "restarting $APPN"
    UP=0; $DC up -d --no-build --no-deps "$APPN" || UP=1
    OK=0
    if [ "$UP" = 0 ]; then for i in $(seq 1 40); do if curl -fsS "$URL" >/dev/null 2>&1; then OK=1; break; fi; sleep 3; done; fi
    if [ "$OK" = 0 ]; then
      back; $DC up -d --no-build --no-deps "$APPN" || true
      [ "$APPN" = api ] && docker tag "$LOCAL:prev-$TS" "$LOCAL:running"
      echo "STOP: new version not healthy; old one restored (prev-$TS)"; log "rolled back to prev-$TS"; exit 6
    fi
    [ "$APPN" = api ] && docker tag "$LOCAL:latest" "$LOCAL:running"
    docker rmi "$IMG" >/dev/null 2>&1 || true
    log "ok $APPN ${SHA:0:7} rollback prev-$TS"
    echo "LIVE: $APPN ${SHA:0:7}" ;;
