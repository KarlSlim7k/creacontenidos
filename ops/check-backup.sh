#!/bin/bash
set -euo pipefail

work=$(mktemp -d)
case "$work" in /tmp/*) ;; *) echo "Directorio temporal inesperado: $work" >&2; exit 1 ;; esac
trap 'rm -rf -- "$work"' EXIT

mkdir -p "$work/bin" "$work/backups" "$work/pylib/urllib3/util"
printf '%s\n' '#!/bin/sh' \
  'case "$1" in' \
  '  ps) printf "%s\n" "creacontenidos-check-db-1" ;;' \
  '  exec) printf "%s\n" "-- PostgreSQL database dump" "CREATE TABLE check_backup(id int);" ;;' \
  '  *) exit 2 ;;' \
  'esac' > "$work/bin/docker"
printf '%s\n' '#!/bin/sh' 'printf "%s\n" "$*" > "$MOCK_CURL_LOG"' > "$work/bin/curl"
chmod 700 "$work/bin/docker" "$work/bin/curl"

touch "$work/pylib/urllib3/__init__.py" "$work/pylib/urllib3/util/__init__.py"
printf '%s\n' 'allowed_gai_family = None' > "$work/pylib/urllib3/util/connection.py"
cat > "$work/pylib/boto3.py" <<'PY'
class _S3:
    def __init__(self):
        self.keys = [f"creacontenidos/postgres/2026-01-{i:02d}T03-15-00-000Z.sql.gz" for i in range(1, 16)]
    def put_object(self, Bucket, Key, Body):
        assert Bucket == "crea-contenidos-backups"
        assert len(Body.read()) > 0
        self.keys.append(Key)
    def list_objects_v2(self, Bucket, Prefix, **kw):
        return {"Contents": [{"Key": k} for k in self.keys if k.startswith(Prefix)], "IsTruncated": False}
    def delete_object(self, Bucket, Key):
        self.keys.remove(Key)

def client(service, **kw):
    assert service == "s3"
    assert kw["aws_secret_access_key"] == "secret-sentinel-do-not-log"
    return _S3()
PY

printf 'anterior\n' | gzip > "$work/backups/crea_command_center_20000101_000000.sql.gz"
touch -d '16 days ago' "$work/backups/crea_command_center_20000101_000000.sql.gz"
printf '%s\n' 'https://heartbeat.invalid/check' > "$work/backups/heartbeat-url"
cat > "$work/backups/r2.env" <<'EOF'
R2_ENDPOINT_URL=https://example.r2.cloudflarestorage.com
R2_BUCKET=crea-contenidos-backups
R2_PREFIX=creacontenidos/postgres
R2_ACCESS_KEY_ID=ak-sentinel-do-not-log
R2_SECRET_ACCESS_KEY=secret-sentinel-do-not-log
EOF

MOCK_CURL_LOG="$work/curl.log" BACKUP_DIR="$work/backups" PYTHONPATH="$work/pylib" PATH="$work/bin:$PATH" \
  bash "$(dirname "$0")/backup_db.sh"

dump=$(find "$work/backups" -maxdepth 1 -name 'crea_command_center_*.sql.gz' -print)
[ -n "$dump" ] && [ ! -e "$work/backups/crea_command_center_20000101_000000.sql.gz" ]
gzip -t "$dump"
[ "$(stat -c %a "$work/backups")" = 700 ]
[ "$(stat -c %a "$dump")" = 600 ]
[ "$(stat -c %a "$work/backups/backup.log")" = 600 ]
[ "$(stat -c %a "$work/backups/r2.env")" = 600 ]
grep -q 'heartbeat.invalid/check' "$work/curl.log"
grep -q ' OK: ' "$work/backups/backup.log"
grep -q ' R2 OK: creacontenidos/postgres/.* (eliminados=2)' "$work/backups/backup.log"
! grep -qE 'sentinel-do-not-log' "$work/backups/backup.log"

echo 'check-backup: PASS'
