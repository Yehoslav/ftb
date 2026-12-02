#!/usr/bin/env python3
"""Reset an FTB admin password in a local SQLite database.

The app hashes passwords with PBKDF2-HMAC-SHA256 (600 000 iterations, random
16-byte salt, 32-byte key, unpadded base64url). This script mirrors that format
without importing the app, so it works on a host that has only Python 3 — no
Deno, no sqlite3 CLI.

It edits a local file, never a remote Turso database: back up Turso with its
own tooling instead. Sessions are revoked by bumping `token_version`, matching
the in-app password change.

  sudo python3 scripts/reset-admin-password.py \
      --db /srv/ftb/data/ftb.sqlite3 --username adam

Omit `--password` to be prompted twice; passing it on the command line leaves
the value in shell history and `ps`.
"""

from __future__ import annotations

import argparse
import base64
import getpass
import hashlib
import os
import secrets
import sqlite3
import sys
import time
from pathlib import Path

FORMAT = "pbkdf2-sha256"
ITERATIONS = 600_000
SALT_BYTES = 16
KEY_BYTES = 32
DEFAULT_DB = Path("data/ftb.sqlite3")


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(SALT_BYTES)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, ITERATIONS, KEY_BYTES
    )
    return f"{FORMAT}${ITERATIONS}${b64url(salt)}${b64url(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        fmt, raw_iterations, raw_salt, raw_hash = stored.split("$")
        if fmt != FORMAT:
            return False
        iterations = int(raw_iterations)
        salt = base64.urlsafe_b64decode(raw_salt + "=" * (-len(raw_salt) % 4))
        expected = base64.urlsafe_b64decode(
            raw_hash + "=" * (-len(raw_hash) % 4)
        )
    except (ValueError, TypeError):
        return False
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, iterations, len(expected)
    )
    return secrets.compare_digest(digest, expected)


def resolve_db(value: str) -> Path:
    if value.startswith("file:"):
        value = value[len("file:") :]
    if "://" in value:
        raise SystemExit(
            f"Refusing remote database URL {value!r}: this script edits a local "
            "SQLite file only. Back up Turso with its own tooling."
        )
    return Path(value).expanduser()


def read_password(args: argparse.Namespace) -> str:
    if args.password is not None:
        password = args.password
    else:
        password = getpass.getpass("New password: ")
        confirmation = getpass.getpass("Repeat password: ")
        if password != confirmation:
            raise SystemExit("Passwords do not match.")
    if not password:
        raise SystemExit("Refusing an empty password.")
    return password


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Reset a local FTB account password.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument(
        "--db",
        default=os.environ.get("TURSO_DATABASE_URL") or str(DEFAULT_DB),
        help="local SQLite file (default: $TURSO_DATABASE_URL or data/ftb.sqlite3)",
    )
    parser.add_argument(
        "--username",
        required=True,
        help="account to reset",
    )
    parser.add_argument(
        "--password",
        help="new password; omit to be prompted (safer)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="reset even when the account is not an admin",
    )
    args = parser.parse_args()

    db_path = resolve_db(args.db)
    if not db_path.is_file():
        raise SystemExit(f"No such database file: {db_path}")

    password = read_password(args)
    password_hash = hash_password(password)
    # Fail here rather than after the write if the format drifted.
    if not verify_password(password, password_hash):
        raise SystemExit("Internal error: generated hash does not verify.")

    connection = sqlite3.connect(db_path)
    try:
        connection.row_factory = sqlite3.Row
        columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(users)")
        }
        missing = {"username", "password_hash", "token_version", "role"} - columns
        if missing:
            raise SystemExit(
                f"{db_path} has no usable users table (missing: "
                f"{', '.join(sorted(missing))})"
            )

        user = connection.execute(
            "SELECT id, username, role FROM users WHERE username = ?",
            (args.username,),
        ).fetchone()
        if user is None:
            raise SystemExit(f"No account named {args.username!r} in {db_path}.")
        if user["role"] != "admin" and not args.force:
            raise SystemExit(
                f"{args.username!r} has role {user['role']!r}, not 'admin'. "
                "Re-run with --force only if that is intended."
            )

        with connection:
            connection.execute(
                """
                UPDATE users
                   SET password_hash = ?,
                       token_version = token_version + 1,
                       updated_at = ?
                 WHERE id = ?
                """,
                (password_hash, int(time.time()), user["id"]),
            )

        stored = connection.execute(
            "SELECT password_hash FROM users WHERE id = ?", (user["id"],)
        ).fetchone()["password_hash"]
        if not verify_password(password, stored):
            raise SystemExit("Written hash does not verify; database unchanged?")

        version = connection.execute(
            "SELECT token_version FROM users WHERE id = ?", (user["id"],)
        ).fetchone()["token_version"]
    finally:
        connection.close()

    print(
        f"Password reset for {args.username!r} (role: {user['role']}). "
        f"Sessions revoked (token_version={version})."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
