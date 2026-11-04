#!/bin/bash
umask 077
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/opt/backups/creacontenidos}"
DB="crea_command_center"
RETENTION_DAYS=14
LOG="$BACKUP_DIR/backup.log"
HEARTBEAT_FILE="$BACKUP_DIR/heartbeat-url"
R2_ENV_FILE="$BACKUP_DIR/r2.env"

install -d -m 700 "$BACKUP_DIR"
touch "$LOG"
chmod 600 "$LOG"

CONTAINER=$(docker ps --format '{{.Names}}' | grep -m1 'creacontenidos.*-db-1$' || true)

if [ -z "$CONTAINER" ]; then
  echo "$(date '+%Y-%m-%d %H:%M:%S') ERROR: no se encontro el contenedor de DB de creacontenidos" >> "$LOG"
  exit 1
fi

TS=$(date +%Y%m%d_%H%M%S)
OUT="$BACKUP_DIR/${DB}_${TS}.sql.gz"
TMP="${OUT}.tmp"
trap 'rm -f "$TMP"' EXIT

if docker exec "$CONTAINER" sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' 2>>"$LOG" | gzip > "$TMP" \
  && [ -s "$TMP" ] && gzip -t "$TMP"; then
  chmod 600 "$TMP"
  mv "$TMP" "$OUT"
  SIZE=$(du -h "$OUT" | cut -f1)
  echo "$(date '+%Y-%m-%d %H:%M:%S') OK: $OUT ($SIZE)" >> "$LOG"
else
  echo "$(date '+%Y-%m-%d %H:%M:%S') ERROR: fallo el pg_dump, revisar $LOG" >> "$LOG"
  exit 1
fi

find "$BACKUP_DIR" -name "${DB}_*.sql.gz" -mtime +"$RETENTION_DAYS" -delete

if [ ! -s "$R2_ENV_FILE" ]; then
  echo "$(date '+%Y-%m-%d %H:%M:%S') ERROR: falta $R2_ENV_FILE" >> "$LOG"
  exit 1
fi
chmod 600 "$R2_ENV_FILE"

if R2_MSG=$(python3 - "$R2_ENV_FILE" "$OUT" "$RETENTION_DAYS" 2>/dev/null <<'PY'
import socket, sys
from datetime import datetime, timezone
from pathlib import Path
import boto3
import urllib3.util.connection as urllib3_cn

# ponytail: el token R2 filtra por la IPv4 del VPS; en host dual-stack forzamos AF_INET.
urllib3_cn.allowed_gai_family = lambda: socket.AF_INET

env_path, dump_path, keep = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3])
cfg = {}
for line in env_path.read_text(encoding="utf-8").splitlines():
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        cfg[k.strip()] = v.strip()

s3 = boto3.client(
    "s3",
    endpoint_url=cfg["R2_ENDPOINT_URL"],
    aws_access_key_id=cfg["R2_ACCESS_KEY_ID"],
    aws_secret_access_key=cfg["R2_SECRET_ACCESS_KEY"],
    region_name="auto",
)
bucket = cfg["R2_BUCKET"]
prefix = cfg["R2_PREFIX"].strip("/") + "/"
key = f"{prefix}{datetime.now(timezone.utc).strftime('%Y-%m-%dT%H-%M-%S-000Z')}.sql.gz"
with dump_path.open("rb") as fh:
    s3.put_object(Bucket=bucket, Key=key, Body=fh)

keys, token = [], None
while True:
    r = s3.list_objects_v2(Bucket=bucket, Prefix=prefix, **({"ContinuationToken": token} if token else {}))
    keys.extend(o["Key"] for o in r.get("Contents", []))
    if not r.get("IsTruncated"):
        break
    token = r["NextContinuationToken"]

stale = sorted(keys)[:-keep] if len(keys) > keep else []
for old in stale:
    s3.delete_object(Bucket=bucket, Key=old)
print(f"{key} (eliminados={len(stale)})")
PY
); then
  echo "$(date '+%Y-%m-%d %H:%M:%S') R2 OK: $R2_MSG" >> "$LOG"
else
  echo "$(date '+%Y-%m-%d %H:%M:%S') ERROR: fallo subida a R2" >> "$LOG"
  exit 1
fi

# El monitor externo solo recibe éxito después de validar, publicar el dump y subirlo a R2.
if [ -s "$HEARTBEAT_FILE" ]; then
  if ! curl -fsS --max-time 10 --retry 2 "$(cat "$HEARTBEAT_FILE")" >/dev/null; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') ERROR: no se pudo notificar el heartbeat" >> "$LOG"
    exit 1
  fi
fi
