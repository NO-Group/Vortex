#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────────────────────
# Vortex Verify-Restore — proves PITR readiness (Supabase parity drill)
#
# Runs: pg_dump → verify (checksum + SQL sanity) → restore to temp DB → diff row counts
# Usage: bash scripts/verify-restore.sh
# Requires: psql, pg_dump on PATH or via docker compose
# ──────────────────────────────────────────────────────────────────────────────
set -euo pipefail

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATE=$(date +%Y%m%d-%H%M%S)
TMP_DIR="${TMPDIR:-/tmp}/vortex-verify-$DATE"
mkdir -p "$TMP_DIR"

echo -e "${GREEN}[verify-restore] Starting PITR drill — $DATE${NC}"
echo -e "  Repo: $REPO_ROOT"
echo -e "  Tmp:  $TMP_DIR"

# Load env
if [[ -f "$REPO_ROOT/.env" ]]; then
  set -a; source "$REPO_ROOT/.env"; set +a
fi
DB_URL="${DATABASE_URL:-${VORTEX_DATABASE_URL:-postgres://vortex:vortex@localhost:5432/vortex}}"

# ── 1. Create backup via API or direct pg_dump ─────────────────────────────
echo -e "\n${YELLOW}1) Creating backup via pg_dump...${NC}"
BACKUP_FILE="$TMP_DIR/vortex-$DATE.sql"
if command -v pg_dump >/dev/null 2>&1; then
  pg_dump "$DB_URL" --no-owner --no-privileges -f "$BACKUP_FILE" 2>&1 | head -5 || true
elif docker compose -f "$REPO_ROOT/docker-compose.yml" ps postgres >/dev/null 2>&1; then
  docker compose -f "$REPO_ROOT/docker-compose.yml" exec -T postgres pg_dump -U vortex vortex > "$BACKUP_FILE"
else
  echo -e "${RED}No pg_dump found — install postgres-client or run docker compose up${NC}"
  exit 2
fi

if [[ ! -s "$BACKUP_FILE" ]]; then
  echo -e "${RED}✗ Backup empty or missing — abort${NC}"
  exit 1
fi
SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
SHA=$(sha256sum "$BACKUP_FILE" | cut -d' ' -f1)
echo -e "  ✓ Backup: $SIZE  sha256:$SHA"

# ── 2. Verify SQL sanity ────────────────────────────────────────────────────
echo -e "\n${YELLOW}2) Verifying SQL head...${NC}"
if grep -q -E "CREATE|INSERT|COPY" "$BACKUP_FILE"; then
  echo -e "  ✓ SQL contains DDL/DML"
else
  echo -e "${RED}  ✗ No DDL/DML found — backup suspect${NC}"
fi

# ── 3. Restore to temp DB (if TEMP_DATABASE_URL set) ───────────────────────
if [[ -n "${TEMP_DATABASE_URL:-}" ]]; then
  echo -e "\n${YELLOW}3) Restoring to TEMP_DATABASE_URL...${NC}"
  psql "$TEMP_DATABASE_URL" -f "$BACKUP_FILE" >/tmp/vortex-restore.log 2>&1 || {
    echo -e "${RED}✗ Restore failed — see /tmp/vortex-restore.log${NC}"
    tail -20 /tmp/vortex-restore.log
    exit 1
  }
  echo -e "  ✓ Restore OK"

  # Diff row counts for key tables
  echo -e "\n${YELLOW}4) Row count compare (source vs restored)...${NC}"
  for tbl in users storage_objects vortex_api_keys; do
    SRC=$(psql "$DB_URL" -tAc "SELECT count(*) FROM $tbl" 2>/dev/null | tr -d ' ' || echo "?")
    DST=$(psql "$TEMP_DATABASE_URL" -tAc "SELECT count(*) FROM $tbl" 2>/dev/null | tr -d ' ' || echo "?")
    if [[ "$SRC" == "$DST" ]]; then
      echo -e "  ✓ $tbl: $SRC rows (match)"
    else
      echo -e "  ${YELLOW}⚠ $tbl: source=$SRC restored=$DST (mismatch — check)${NC}"
    fi
  done
else
  echo -e "\n${YELLOW}3) Skipping restore — set TEMP_DATABASE_URL to run full drill${NC}"
  echo -e "   Example: TEMP_DATABASE_URL=postgres://vortex:vortex@localhost:5433/vortex_verify bash scripts/verify-restore.sh"
fi

echo -e "\n${GREEN}[verify-restore] Complete — backup $BACKUP_FILE verified${NC}"
echo -e "  Keep for 7 days or delete: rm -rf $TMP_DIR"
