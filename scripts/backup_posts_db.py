from __future__ import annotations

import json
import os
import shutil
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path


def format_file_timestamp(dt: datetime) -> str:
    return dt.astimezone().strftime("%Y-%m-%d_%H-%M-%S")


def find_project_root(start_dir: Path) -> Path | None:
    current = start_dir.resolve()

    while True:
        package_file = current / "package.json"
        db_file = current / "data" / "posts.db"

        if db_file.exists():
            return current

        if package_file.exists():
            try:
                package_json = json.loads(package_file.read_text(encoding="utf-8"))
                if package_json.get("name") == "vault-blog-web":
                    return current
            except Exception:
                pass

        if current.parent == current:
            return None

        current = current.parent


def resolve_data_dir() -> Path:
    configured = os.environ.get("OBSIDIAN_BLOG_DATA_DIR")
    if configured:
        configured_path = Path(configured)
        return configured_path.parent if configured_path.suffix == ".db" else configured_path

    root = find_project_root(Path.cwd()) or Path.cwd()
    return root / "data"


def resolve_db_file() -> Path:
    configured = os.environ.get("OBSIDIAN_BLOG_DATA_DIR")
    if configured:
        configured_path = Path(configured)
        return configured_path if configured_path.suffix == ".db" else configured_path / "posts.db"

    return resolve_data_dir() / "posts.db"


def main() -> int:
    db_file = resolve_db_file()
    if not db_file.exists():
        print(f"Database file not found: {db_file}", file=sys.stderr)
        return 1

    backup_dir = db_file.parent / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(db_file)
    try:
        connection.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    finally:
        connection.close()

    timestamp = format_file_timestamp(datetime.now(timezone.utc))
    backup_file = backup_dir / f"posts-{timestamp}.db"
    shutil.copy2(db_file, backup_file)

    print(f"Backup created: {backup_file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
