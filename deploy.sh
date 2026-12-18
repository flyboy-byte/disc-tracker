#!/usr/bin/env bash
# Deploy the website from the local main branch to the isolated VPS service.
# Usage: ./deploy.sh [--dry-run]
set -euo pipefail

VPS="${VPS_HOST:-flyboybyte}"
DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
    DRY_RUN=1
elif [[ $# -gt 0 ]]; then
    echo "Usage: $0 [--dry-run]" >&2
    exit 2
fi

if [[ "$DRY_RUN" -eq 0 && "$(git branch --show-current)" != "main" ]]; then
    echo "Deploy from the main branch (current: $(git branch --show-current))." >&2
    exit 1
fi

echo "=== Pre-deploy checks ==="
python3 -m py_compile app.py
echo "app.py OK"

if [[ "$DRY_RUN" -eq 0 ]]; then
    if ! git diff-index --quiet HEAD --; then
        echo "Refusing to deploy with uncommitted tracked changes." >&2
        exit 1
    fi
    echo "--- git push ---"
    git push origin main
fi

echo "=== Deploying to $VPS ==="
ssh "$VPS" bash -s -- "$DRY_RUN" <<'REMOTE'
set -euo pipefail
dry_run="$1"
cd ~/disc_tracker

if [[ "$dry_run" -eq 0 ]]; then
    echo "--- git pull ---"
    git pull --ff-only origin main

    echo "--- syntax check ---"
    /usr/bin/python3 -m py_compile app.py
    echo "app.py OK"
fi

echo "--- sync application code to /opt/disc_tracker ---"
rsync_args=(-a --delete --exclude=.git --exclude=data --exclude=venv --exclude=__pycache__)
if [[ "$dry_run" -eq 1 ]]; then
    rsync_args+=(--dry-run --itemize-changes)
fi
sudo rsync "${rsync_args[@]}" ~/disc_tracker/ /opt/disc_tracker/

if [[ "$dry_run" -eq 1 ]]; then
    echo "Dry run complete; service was not restarted."
    exit 0
fi

echo "--- set application ownership and permissions ---"
sudo chown -R ubuntu:disc /opt/disc_tracker
sudo chmod -R u=rwX,g=rX,o= /opt/disc_tracker

echo "--- restart system service ---"
sudo systemctl restart disc_tracker.service
sleep 3
sudo systemctl is-active --quiet disc_tracker.service
curl --fail --silent --show-error --output /dev/null --write-out 'local health: HTTP %{http_code}\n' http://127.0.0.1:5757/
echo "Deploy complete."
REMOTE
