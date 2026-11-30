#!/usr/bin/env python3
"""Back up and restore Atlas plus the app's local SQLite database.

Atlas pairs its SQLite snapshot with the media files in one consistent tar.
The CMS database is the other half of the story: its media registry points at
Atlas asset IDs, so a restore is only meaningful when both halves come from the
same moment. This script snapshots both into one transferable backup set and
puts them back on the target.

It uses only the Python standard library so it runs on the VPS host as-is.

Typical flow:

    # source (dev machine)
    ./scripts/atlas-backup.py backup
    # transfer backups/atlas-backup-<utc>/ as a whole

    # target (test server, app stopped so the database file is not open)
    ./scripts/atlas-backup.py restore backups/atlas-backup-<utc> \
        --db /srv/ftb/data/ftb.sqlite3

The token and URL come from --token/--url, then ATLAS_API_TOKEN/ATLAS_API_URL,
then the nearest atlas.env. Both containers bind the API to loopback only.
"""

from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import os
import shutil
import sqlite3
import sys
import tarfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, NoReturn, Optional, Tuple
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

DEFAULT_URL = "http://127.0.0.1:3001"
DEFAULT_TIMEOUT = 300.0
DEFAULT_DB = Path(".local-db") / "atlas-trial.db"
CHUNK = 1024 * 1024
REPO_ROOT = Path(__file__).resolve().parent.parent
BACKUP_FORMAT = 1
MANIFEST_NAME = "manifest.json"
SUMS_NAME = "SHA256SUMS"
ATLAS_NAME = "atlas.tar"
DB_NAME = "app-db.sqlite3"


class AtlasError(Exception):
    """An HTTP or transport failure from Atlas, with a readable message."""

    def __init__(self, status: Optional[int], message: str) -> None:
        super().__init__(message)
        self.status = status


def die(message: str, code: int = 1) -> NoReturn:
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(code)


def human_bytes(value: float) -> str:
    for unit in ("B", "KiB", "MiB", "GiB", "TiB"):
        if abs(value) < 1024 or unit == "TiB":
            return f"{value:.1f} {unit}" if unit != "B" else f"{int(value)} B"
        value /= 1024
    return f"{value:.1f} TiB"


def utc_time(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, timezone.utc).strftime(
        "%Y-%m-%d %H:%M UTC"
    )


def utc_stamp(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_env_file(path: Path) -> Dict[str, str]:
    values: Dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[key.strip()] = value
    return values


def find_token(args: argparse.Namespace) -> Optional[str]:
    token = getattr(args, "token", None) or os.environ.get("ATLAS_API_TOKEN")
    if token:
        return token

    env_file = getattr(args, "env_file", None)
    if env_file:
        path = Path(env_file)
        if not path.is_file():
            die(f"env file not found: {path}")
        candidates = [path]
    else:
        candidates = [Path.cwd() / "atlas.env", REPO_ROOT / "atlas.env"]

    for path in candidates:
        if path.is_file():
            token = parse_env_file(path).get("ATLAS_API_TOKEN")
            if token:
                return token
    return None


def require_token(args: argparse.Namespace) -> str:
    token = find_token(args)
    if not token:
        die(
            "no Atlas token: pass --token, set ATLAS_API_TOKEN, or add "
            "ATLAS_API_TOKEN to atlas.env"
        )
    return token


def resolve_base(args: argparse.Namespace) -> str:
    base = getattr(args, "url", None) or os.environ.get("ATLAS_API_URL")
    return (base or DEFAULT_URL).rstrip("/")


def resolve_timeout(args: argparse.Namespace) -> float:
    return float(getattr(args, "timeout", None) or DEFAULT_TIMEOUT)


def resolve_database(value: Optional[str]) -> Path:
    """Accept a path or a file: URL; reject remote libsql/Turso URLs."""
    if not value:
        return REPO_ROOT / DEFAULT_DB
    raw = value
    if raw.startswith("file:"):
        raw = raw[len("file:") :]
    elif "://" in raw:
        die(
            "only local file: databases can be synced; back up a Turso "
            "database with Turso's own tooling"
        )
    if not raw:
        die("empty database path")
    return Path(raw).expanduser()


def snapshot_database(source: Path, destination: Path) -> Dict[str, Any]:
    """Copy a live SQLite database consistently and check the copy."""
    if not source.is_file():
        die(
            f"database not found: {source}; pass --db or use --atlas-only "
            "if the target already has a database"
        )
    destination.parent.mkdir(parents=True, exist_ok=True)
    print(f"Snapshotting {source}…")
    source_connection = None
    destination_connection = None
    try:
        source_connection = sqlite3.connect(str(source), timeout=30)
        destination_connection = sqlite3.connect(str(destination), timeout=30)
    except sqlite3.Error as exc:
        if source_connection is not None:
            source_connection.close()
        die(f"cannot open {source}: {exc}")
    try:
        source_connection.backup(destination_connection)
        # Ship a single file: the copy does not need the source's WAL sidecars.
        destination_connection.execute("PRAGMA journal_mode=DELETE")
        integrity = [
            row[0] for row in destination_connection.execute("PRAGMA integrity_check")
        ]
        if integrity != ["ok"]:
            die(f"{source} failed SQLite integrity_check: {'; '.join(integrity)}")
        violations = list(
            destination_connection.execute("PRAGMA foreign_key_check")
        )
    except sqlite3.Error as exc:
        die(f"cannot snapshot {source}: {exc}")
    finally:
        source_connection.close()
        destination_connection.close()
    info = {
        "file": destination.name,
        "created_at": int(time.time()),
        "bytes": destination.stat().st_size,
        "sha256": sha256_file(destination),
        "integrity": "ok",
        "foreign_key_violations": len(violations),
    }
    print(
        f"  {human_bytes(info['bytes'])} · integrity ok"
        + (
            f" · {len(violations)} foreign-key violation(s)"
            if violations
            else ""
        )
    )
    return info


def verify_database(path: Path) -> None:
    if not path.is_file():
        die(f"database snapshot missing from the backup set: {path}")
    try:
        connection = sqlite3.connect(str(path), timeout=30)
    except sqlite3.Error as exc:
        die(f"cannot open {path}: {exc}")
    try:
        integrity = [row[0] for row in connection.execute("PRAGMA integrity_check")]
        if integrity != ["ok"]:
            die(f"{path.name} failed SQLite integrity_check: {'; '.join(integrity)}")
        violations = len(list(connection.execute("PRAGMA foreign_key_check")))
    except sqlite3.Error as exc:
        die(f"cannot read {path}: {exc}")
    finally:
        connection.close()
    print(
        f"  database integrity ok ({human_bytes(path.stat().st_size)}"
        + (f", {violations} foreign-key violation(s))" if violations else ")")
    )


def install_database(source: Path, target: Path, force: bool) -> None:
    """Replace the target database atomically; the app must be stopped."""
    wal = target.with_name(target.name + "-wal")
    if wal.exists() and wal.stat().st_size > 0 and not force:
        die(
            f"{wal} is not empty, so the app may still be using {target}; "
            "stop it first, or pass --force if you are sure it is not running"
        )
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(target.name + ".restoring")
    try:
        with source.open("rb") as handle, partial.open("wb") as destination:
            shutil.copyfileobj(handle, destination, CHUNK)
            destination.flush()
            os.fsync(destination.fileno())
        os.chmod(partial, 0o644)
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)
    for suffix in ("-wal", "-shm"):
        sidecar = target.with_name(target.name + suffix)
        if sidecar.exists():
            sidecar.unlink()
    print(f"Database restored to {target}")
    print(
        "If the app runs in a container, make sure the file is owned by the "
        "container user before restarting it."
    )


def error_message(body: bytes) -> str:
    text = body.decode("utf-8", "replace").strip()
    try:
        payload = json.loads(text)
    except ValueError:
        return text or "(empty response)"
    error = payload.get("error") if isinstance(payload, dict) else None
    if isinstance(error, dict):
        code = error.get("code")
        message = error.get("message") or text
        return f"{code}: {message}" if code else message
    return text


def request_json(
    base: str,
    token: str,
    method: str,
    path: str,
    payload: Optional[Dict[str, Any]] = None,
    timeout: float = DEFAULT_TIMEOUT,
) -> Any:
    headers = {
        "Accept": "application/json",
        "Authorization": f"Bearer {token}",
    }
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    request = Request(base + path, data=data, headers=headers, method=method)
    try:
        with urlopen(request, timeout=timeout) as response:
            body = response.read()
    except HTTPError as exc:
        raise AtlasError(exc.code, error_message(exc.read())) from None
    except URLError as exc:
        raise AtlasError(None, f"cannot reach {base}: {exc.reason}") from None
    except OSError as exc:
        raise AtlasError(None, f"cannot reach {base}: {exc}") from None

    if not body:
        return None
    try:
        return json.loads(body)
    except ValueError:
        raise AtlasError(None, f"unexpected non-JSON response from {path}") from None


def fetch_readyz(base: str, timeout: float) -> Tuple[int, Dict[str, Any]]:
    request = Request(base + "/readyz", headers={"Accept": "application/json"})
    try:
        with urlopen(request, timeout=timeout) as response:
            return response.status, json.loads(response.read() or b"{}")
    except HTTPError as exc:
        body = exc.read()
        try:
            return exc.code, json.loads(body or b"{}")
        except ValueError:
            return exc.code, {}
    except (URLError, OSError) as exc:
        reason = getattr(exc, "reason", exc)
        raise AtlasError(None, f"cannot reach {base}: {reason}") from None


def print_ready(base: str, ready: Dict[str, Any]) -> None:
    writable = "yes" if ready.get("writable") else "no"
    widths = ", ".join(str(width) for width in ready.get("rendition_widths", []))
    formats = ", ".join(ready.get("formats", []))
    print(f"Atlas {base}")
    print(f"  version  {ready.get('version', '?')}")
    print(f"  api      {ready.get('api', '?')}")
    print(f"  writable {writable} · {human_bytes(ready.get('free_bytes', 0))} free")
    print(f"  widths   {widths or '(none)'}")
    if formats:
        print(f"  formats  {formats}")


def ensure_ready(base: str, timeout: float) -> Dict[str, Any]:
    status, ready = fetch_readyz(base, timeout)
    if status != 200 or not ready.get("ok"):
        print_ready(base, ready)
        die(f"Atlas at {base} is not ready (HTTP {status})")
    return ready


class Progress:
    def __init__(self, label: str, total: int) -> None:
        self.label = label
        self.total = total
        self.interactive = sys.stderr.isatty()
        self.last_percent = -1

    def update(self, done: int) -> None:
        if not self.interactive or not self.total:
            return
        percent = int(done * 100 / self.total)
        if percent == self.last_percent:
            return
        self.last_percent = percent
        print(
            f"\r  {self.label} {percent:3d}% ({human_bytes(done)} / "
            f"{human_bytes(self.total)})",
            end="",
            file=sys.stderr,
            flush=True,
        )

    def finish(self) -> None:
        if self.interactive:
            print("\r" + " " * 72 + "\r", end="", file=sys.stderr, flush=True)


def download_archive(
    base: str, token: str, backup_id: str, destination: Path, timeout: float
) -> None:
    partial = destination.with_name(destination.name + ".part")
    request = Request(
        f"{base}/api/v1/backups/{backup_id}/archive",
        headers={"Authorization": f"Bearer {token}"},
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            total = int(response.headers.get("Content-Length") or 0)
            progress = Progress("downloading", total)
            done = 0
            with partial.open("wb") as handle:
                while True:
                    chunk = response.read(CHUNK)
                    if not chunk:
                        break
                    handle.write(chunk)
                    done += len(chunk)
                    progress.update(done)
            progress.finish()
        if total and done != total:
            die(
                f"download truncated: got {human_bytes(done)} of "
                f"{human_bytes(total)}; the stored bundle was left in place"
            )
        partial.replace(destination)
    except HTTPError as exc:
        partial.unlink(missing_ok=True)
        raise AtlasError(exc.code, error_message(exc.read())) from None
    except (URLError, OSError) as exc:
        partial.unlink(missing_ok=True)
        reason = getattr(exc, "reason", exc)
        raise AtlasError(None, f"download failed: {reason}") from None


def upload_archive(
    base: str, token: str, archive: Path, timeout: float
) -> Dict[str, Any]:
    parts = urlsplit(base)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        die(f"unsupported Atlas URL: {base}")
    connection_class = (
        http.client.HTTPSConnection
        if parts.scheme == "https"
        else http.client.HTTPConnection
    )
    connection = connection_class(parts.hostname, parts.port, timeout=timeout)
    path = parts.path.rstrip("/") + "/api/v1/backups/restore"
    size = archive.stat().st_size
    progress = Progress("uploading", size)
    try:
        connection.putrequest("POST", path, skip_accept_encoding=True)
        connection.putheader("Authorization", f"Bearer {token}")
        connection.putheader("Content-Type", "application/x-tar")
        connection.putheader("Content-Length", str(size))
        connection.putheader("Accept", "application/json")
        connection.endheaders()
        sent = 0
        with archive.open("rb") as handle:
            while True:
                chunk = handle.read(CHUNK)
                if not chunk:
                    break
                connection.send(chunk)
                sent += len(chunk)
                progress.update(sent)
        progress.finish()
        response = connection.getresponse()
        body = response.read()
        if response.status >= 400:
            raise AtlasError(response.status, error_message(body))
        return json.loads(body) if body else {}
    except (OSError, http.client.HTTPException) as exc:
        progress.finish()
        raise AtlasError(None, f"upload failed: {exc}") from None
    finally:
        connection.close()


def find_member(archive: tarfile.TarFile, suffix: str) -> tarfile.TarInfo:
    for member in archive.getmembers():
        if member.name == suffix or member.name.endswith("/" + suffix):
            return member
    die(f"{archive.name} has no {suffix}; it is not an Atlas backup bundle")


def read_manifest(archive: Path) -> Dict[str, Any]:
    try:
        with tarfile.open(archive, "r:") as bundle:
            member = find_member(bundle, "manifest.json")
            handle = bundle.extractfile(member)
            if handle is None:
                die(f"{archive.name}: manifest.json is not a regular file")
            return json.loads(handle.read())
    except (tarfile.TarError, OSError, ValueError) as exc:
        die(f"cannot read {archive.name} as an Atlas bundle: {exc}")


def verify_bundle(archive: Path, manifest: Dict[str, Any]) -> None:
    """Hash the database member against the manifest without extracting it."""
    print("Verifying the Atlas database snapshot inside the bundle…")
    try:
        with tarfile.open(archive, "r:") as bundle:
            member = find_member(bundle, "atlas.sqlite3")
            handle = bundle.extractfile(member)
            if handle is None:
                die(f"{archive.name}: atlas.sqlite3 is not a regular file")
            digest = hashlib.sha256()
            for chunk in iter(lambda: handle.read(CHUNK), b""):
                digest.update(chunk)
    except (tarfile.TarError, OSError) as exc:
        die(f"cannot read {archive.name} as an Atlas bundle: {exc}")
    expected = str(manifest.get("database_sha256", ""))
    if digest.hexdigest() != expected:
        die("the Atlas database snapshot does not match the manifest checksum")
    print("  Atlas snapshot ok")


def verify_sidecar(archive: Path) -> None:
    sidecar = archive.with_name(archive.name + ".sha256")
    if not sidecar.is_file():
        print(
            f"warning: no {sidecar.name} beside the archive; skipping checksum "
            "verification",
            file=sys.stderr,
        )
        return
    expected = sidecar.read_text(encoding="utf-8").split()[0].lower()
    if len(expected) != 64 or any(c not in "0123456789abcdef" for c in expected):
        die(f"{sidecar} does not start with a valid SHA-256")
    print(f"Verifying {archive.name}…")
    if sha256_file(archive) != expected:
        die(
            "checksum mismatch: the archive does not match its .sha256 file; "
            "transfer it again before restoring"
        )
    print("  checksum ok")


def describe_manifest(manifest: Dict[str, Any]) -> str:
    counts = manifest.get("counts", {})
    kind = "shallow" if manifest.get("shallow") else "full"
    return (
        f"made {utc_time(int(manifest.get('created_at', 0)))} · "
        f"schema {manifest.get('schema_version', '?')} · "
        f"{counts.get('assets', '?')} assets, "
        f"{counts.get('renditions', '?')} renditions · {kind}"
    )


def load_backup_set(path: Path) -> Tuple[Optional[Path], Optional[Path], Dict[str, Any]]:
    """Return (atlas archive, app database, manifest) for a set or bare tar."""
    if path.is_dir():
        manifest_path = path / MANIFEST_NAME
        if not manifest_path.is_file():
            die(
                f"{path} is not a backup set: {MANIFEST_NAME} is missing "
                "(point at the directory created by `backup`)"
            )
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except ValueError as exc:
            die(f"{manifest_path} is not valid JSON: {exc}")
        if int(manifest.get("format_version", 0)) != BACKUP_FORMAT:
            die(
                f"unsupported backup set format "
                f"{manifest.get('format_version')!r}; this script reads "
                f"format {BACKUP_FORMAT}"
            )
        atlas_info = manifest.get("atlas") or {}
        atlas = path / str(atlas_info.get("file") or ATLAS_NAME)
        if not atlas.is_file():
            die(f"Atlas archive missing from the backup set: {atlas}")
        database_info = manifest.get("database")
        database = (
            path / str(database_info.get("file") or DB_NAME)
            if database_info
            else None
        )
        if database is not None and not database.is_file():
            die(f"database snapshot missing from the backup set: {database}")
        return atlas, database, manifest
    if path.suffix == ".tar" and path.is_file():
        return path, None, read_manifest(path)
    die(f"not a backup set or .tar bundle: {path}")


def verify_entry(entry: Dict[str, Any], path: Path, label: str) -> None:
    expected = str(entry.get("sha256") or "")
    if expected and sha256_file(path) != expected:
        die(f"{label} checksum mismatch: {path}")
    expected_bytes = int(entry.get("bytes") or 0)
    if expected_bytes and path.stat().st_size != expected_bytes:
        die(f"{label} size mismatch: {path}")
    print(f"  {label} checksum ok ({human_bytes(path.stat().st_size)})")


def write_set_files(
    directory: Path,
    manifest: Dict[str, Any],
    atlas: Path,
    database: Optional[Path],
) -> None:
    (directory / MANIFEST_NAME).write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    lines = [f"{manifest['atlas']['sha256']}  {atlas.name}"]
    if database is not None:
        lines.append(f"{manifest['database']['sha256']}  {database.name}")
    (directory / SUMS_NAME).write_text("\n".join(lines) + "\n", encoding="utf-8")


def confirm_restore(
    manifest: Dict[str, Any],
    base: str,
    database_target: Optional[Path],
    assume_yes: bool,
) -> None:
    if assume_yes:
        return
    if not sys.stdin.isatty():
        die("refusing to restore without confirmation; pass --yes in automation")
    print()
    print("This replaces live data on the target:")
    print(f"  Atlas: {base}")
    print(f"  bundle: {describe_manifest(manifest)}")
    if database_target is not None:
        print(f"  app database: {database_target}")
    print("Everything created after that moment will be lost.")
    answer = input('Type "restore" to apply, anything else to abort: ')
    if answer.strip() != "restore":
        die("aborted; nothing was changed")


def wait_until_ready(base: str, timeout: float = 120.0) -> Dict[str, Any]:
    deadline = time.monotonic() + timeout
    last: Optional[Tuple[int, Dict[str, Any]]] = None
    while time.monotonic() < deadline:
        try:
            status, ready = fetch_readyz(base, timeout=10)
        except AtlasError:
            status, ready = 0, {}
        last = (status, ready)
        if status == 200 and ready.get("ok"):
            return ready
        time.sleep(2)
    detail = f"HTTP {last[0]}" if last else "no response"
    die(f"Atlas did not become ready within {int(timeout)}s ({detail})")


def print_report(report: Dict[str, Any]) -> None:
    counts = report.get("counts", {})
    manifest = report.get("manifest") or {}
    print(f"  bundle   {describe_manifest(manifest)}")
    print(f"  upload   {report.get('upload_id', '?')}")
    print(
        "  counts   "
        f"{counts.get('assets', '?')} assets, "
        f"{counts.get('renditions', '?')} renditions"
    )
    differences = report.get("configuration_differences") or []
    if differences:
        print("  configuration differences:")
        for difference in differences:
            print(f"    - {difference}")
    warnings = report.get("warnings") or []
    if warnings:
        print("  warnings:")
        for warning in warnings:
            print(f"    - {warning}")


def apply_upload(
    base: str, token: str, upload_id: str, timeout: float
) -> Dict[str, Any]:
    print(f"Applying upload {upload_id}…")
    return request_json(
        base,
        token,
        "POST",
        f"/api/v1/backups/restore/{upload_id}/apply",
        timeout=max(timeout, 120.0),
    )


def command_status(args: argparse.Namespace) -> int:
    base = resolve_base(args)
    timeout = resolve_timeout(args)
    ready = ensure_ready(base, timeout)
    print_ready(base, ready)
    token = find_token(args)
    if not token:
        print("  backups  (no token found; cannot list stored bundles)")
        return 0
    listing = request_json(base, token, "GET", "/api/v1/backups", timeout=timeout)
    backups = (listing or {}).get("backups", [])
    total = sum(int(backup.get("bytes", 0)) for backup in backups)
    print(
        f"  backups  {len(backups)} stored · {human_bytes(total)}"
        if backups
        else "  backups  none stored"
    )
    return 0


def command_list(args: argparse.Namespace) -> int:
    base = resolve_base(args)
    token = require_token(args)
    timeout = resolve_timeout(args)
    listing = request_json(base, token, "GET", "/api/v1/backups", timeout=timeout)
    backups = (listing or {}).get("backups", [])
    if not backups:
        print(f"No backups stored on {base}.")
        return 0
    print(f"Backups stored on {base} (newest first):")
    print(f"  {'ID':<24} {'CREATED':<20} SIZE")
    total = 0
    for backup in backups:
        size = int(backup.get("bytes", 0))
        total += size
        print(
            f"  {backup.get('id', '?'):<24} "
            f"{utc_time(int(backup.get('created_at', 0))):<20} "
            f"{human_bytes(size)}"
        )
    print(f"  {len(backups)} bundle(s) · {human_bytes(total)}")
    print(
        "Atlas keeps no retention policy; delete with "
        "`atlas-backup.py delete <id>`."
    )
    return 0


def command_backup(args: argparse.Namespace) -> int:
    base = resolve_base(args)
    token = require_token(args)
    timeout = resolve_timeout(args)
    ready = ensure_ready(base, timeout)
    if not ready.get("writable"):
        die(
            "the source Atlas reports its volume as not writable or below the "
            "free-space floor; a second copy of the data must fit"
        )

    output = Path(args.out or (REPO_ROOT / "backups"))
    output.mkdir(parents=True, exist_ok=True)
    work = output / f".partial-{os.getpid()}-{int(time.time())}"
    work.mkdir()

    try:
        database_info: Optional[Dict[str, Any]] = None
        database_path: Optional[Path] = None
        if not args.atlas_only:
            database_path = resolve_database(args.db)
            database_info = snapshot_database(database_path, work / DB_NAME)
            database_path = work / DB_NAME

        path = "/api/v1/backups?shallow=true" if args.shallow else "/api/v1/backups"
        print(f"Creating a {'shallow ' if args.shallow else ''}bundle on {base}…")
        print("This snapshots Atlas first, then copies media files.")
        created = request_json(
            base, token, "POST", path, timeout=max(timeout, 900.0)
        )
        backup_id = created["id"]
        expected = int(created.get("bytes", 0))
        atlas_manifest = created.get("manifest") or {}
        print(f"  id       {backup_id}")
        print(f"  size     {human_bytes(expected)}")
        print(f"  bundle   {describe_manifest(atlas_manifest)}")

        atlas_path = work / ATLAS_NAME
        download_archive(base, token, backup_id, atlas_path, timeout)
        if expected and atlas_path.stat().st_size != expected:
            die(
                f"downloaded size {human_bytes(atlas_path.stat().st_size)} does "
                f"not match the bundle size {human_bytes(expected)}"
            )
        verify_bundle(atlas_path, atlas_manifest)

        stamp = utc_stamp(int(created.get("created_at", time.time())))
        manifest: Dict[str, Any] = {
            "format_version": BACKUP_FORMAT,
            "created_at": int(created.get("created_at", time.time())),
            "atlas": {
                "file": ATLAS_NAME,
                "bytes": atlas_path.stat().st_size,
                "sha256": sha256_file(atlas_path),
                "created_at": int(created.get("created_at", time.time())),
                "manifest": atlas_manifest,
            },
        }
        if database_info is not None:
            manifest["database"] = database_info

        write_set_files(work, manifest, atlas_path, database_path)
        destination = output / f"atlas-backup-{stamp}"
        if destination.exists():
            destination = output / f"atlas-backup-{stamp}-{backup_id[:8]}"
        work.replace(destination)

        if args.keep_remote:
            print(f"Kept the stored bundle {backup_id} on the source.")
        else:
            request_json(base, token, "DELETE", f"/api/v1/backups/{backup_id}")
            print("Removed the stored bundle from the source to free disk space.")

        print()
        print(f"Backup set written to {destination}")
        print(
            f"  {ATLAS_NAME:<16} {human_bytes(manifest['atlas']['bytes'])}  "
            f"{manifest['atlas']['sha256'][:16]}…"
        )
        if database_info is not None:
            print(
                f"  {DB_NAME:<16} {human_bytes(database_info['bytes'])}  "
                f"{database_info['sha256'][:16]}…"
            )
        print(f"  {MANIFEST_NAME:<16} pairs the two snapshots")
        print(f"  {SUMS_NAME:<16} run `sha256sum -c {SUMS_NAME}` to verify")
        print()
        print("Transfer the whole directory, then on the target host run:")
        print(f"  ./scripts/atlas-backup.py restore {destination.name} --db <path>")
        return 0
    except BaseException:
        shutil.rmtree(work, ignore_errors=True)
        raise


def command_restore(args: argparse.Namespace) -> int:
    source = Path(args.archive)
    if not (source.is_dir() or source.is_file()):
        die(f"backup set not found: {source}")
    atlas_path, database_path, manifest = load_backup_set(source)
    database_target = (
        resolve_database(args.db)
        if database_path is not None and not args.skip_db
        else None
    )

    print(f"Backup set {source.name}:")
    if atlas_path is not None and not args.db_only:
        print(f"  {ATLAS_NAME:<16} {human_bytes(atlas_path.stat().st_size)}")
    if database_path is not None and not args.skip_db:
        print(f"  {DB_NAME:<16} {human_bytes(database_path.stat().st_size)}")

    if database_path is not None and not args.skip_db:
        verify_entry(manifest.get("database") or {}, database_path, "database")
        verify_database(database_path)

    base = resolve_base(args) if atlas_path is not None and not args.db_only else ""
    token = (
        require_token(args)
        if atlas_path is not None and not args.db_only
        else ""
    )
    timeout = resolve_timeout(args)

    if atlas_path is not None and not args.db_only:
        if manifest.get("atlas"):
            verify_entry(manifest["atlas"], atlas_path, "Atlas archive")
        else:
            # A bare .tar carries no outer manifest; its .sha256 sidecar is the
            # only checksum available.
            verify_sidecar(atlas_path)
        verify_bundle(atlas_path, read_manifest(atlas_path))
        ready = ensure_ready(base, timeout)
        print_ready(base, ready)
        free = int(ready.get("free_bytes", 0))
        if free and free < atlas_path.stat().st_size + 512 * 1024 * 1024:
            print(
                f"warning: only {human_bytes(free)} free on the target; restoring "
                f"needs room for the {human_bytes(atlas_path.stat().st_size)} "
                "upload plus the live copy",
                file=sys.stderr,
            )

        print("Uploading and validating the Atlas bundle (nothing is replaced yet)…")
        report = upload_archive(base, token, atlas_path, timeout)
        print("Target accepted the Atlas bundle:")
        print_report(report)
        upload_id = report.get("upload_id")
        if not upload_id:
            die("the target did not return an upload id")
    else:
        report = {}
        upload_id = None

    if args.validate_only:
        print()
        print("Validated only; nothing was changed.")
        if upload_id:
            print(f"Apply within 24 hours with: atlas-backup.py apply {upload_id}")
        return 0

    confirm_restore(manifest, base or "(not restoring Atlas)", database_target, args.yes)

    if atlas_path is not None and not args.db_only:
        applied = apply_upload(base, token, upload_id, timeout)
        counts = (applied or {}).get("counts", {})
        print(
            f"Atlas restore applied: {counts.get('assets', '?')} assets, "
            f"{counts.get('renditions', '?')} renditions."
        )
        for warning in (applied or {}).get("warnings") or []:
            print(f"  warning: {warning}")
        ready = wait_until_ready(base)
        print_ready(base, ready)
        print("Atlas is ready. Asset IDs were restored as-is; URLs still resolve.")

    if database_path is not None and database_target is not None:
        install_database(database_path, database_target, args.force)
        print(
            "Start the app after the file is in place; it will read the restored "
            "database against the restored Atlas."
        )

    return 0


def command_apply(args: argparse.Namespace) -> int:
    base = resolve_base(args)
    token = require_token(args)
    timeout = resolve_timeout(args)
    ensure_ready(base, timeout)
    applied = apply_upload(base, token, args.upload_id, timeout)
    counts = (applied or {}).get("counts", {})
    print(
        f"Restore applied: {counts.get('assets', '?')} assets, "
        f"{counts.get('renditions', '?')} renditions."
    )
    ready = wait_until_ready(base)
    print_ready(base, ready)
    return 0


def command_delete(args: argparse.Namespace) -> int:
    base = resolve_base(args)
    token = require_token(args)
    timeout = resolve_timeout(args)
    if not args.yes:
        if not sys.stdin.isatty():
            die("refusing to delete without confirmation; pass --yes")
        answer = input(f'Delete stored bundle {args.backup_id}? Type "delete": ')
        if answer.strip() != "delete":
            die("aborted; nothing was deleted")
    request_json(
        base, token, "DELETE", f"/api/v1/backups/{args.backup_id}", timeout=timeout
    )
    print(f"Deleted stored bundle {args.backup_id} from {base}.")
    return 0


def build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    # Live on the subcommands too so `backup --url ...` works; SUPPRESS keeps an
    # unset option from overwriting a value given before the subcommand.
    common.add_argument(
        "--url",
        default=argparse.SUPPRESS,
        help=f"Atlas base URL (default: ATLAS_API_URL or {DEFAULT_URL})",
    )
    common.add_argument(
        "--token",
        default=argparse.SUPPRESS,
        help="Atlas bearer token (default: ATLAS_API_TOKEN or atlas.env)",
    )
    common.add_argument(
        "--env-file",
        default=argparse.SUPPRESS,
        help="atlas.env to read ATLAS_API_TOKEN from",
    )
    common.add_argument(
        "--timeout",
        type=float,
        default=argparse.SUPPRESS,
        help=f"network timeout in seconds (default: {int(DEFAULT_TIMEOUT)})",
    )

    parser = argparse.ArgumentParser(
        prog="atlas-backup.py",
        description=(
            "Back up and restore Atlas plus the app's local SQLite database "
            "through Atlas's HTTP API."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  atlas-backup.py status\n"
            "  atlas-backup.py backup\n"
            "  atlas-backup.py backup --db .local-db/atlas-trial.db\n"
            "  atlas-backup.py backup --atlas-only --shallow\n"
            "  atlas-backup.py restore backups/atlas-backup-20261130T201000Z\n"
            "  atlas-backup.py restore bundle.tar --validate-only\n"
            "  atlas-backup.py restore set/ --skip-db      # Atlas only\n"
            "  atlas-backup.py restore set/ --db-only --db ./data/ftb.sqlite3\n"
            "  atlas-backup.py apply <upload_id>\n"
        ),
        parents=[common],
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    def add(name: str, help_text: str) -> argparse.ArgumentParser:
        return subparsers.add_parser(
            name, help=help_text, description=help_text, parents=[common]
        )

    status = add("status", "Show Atlas readiness and stored bundles.")
    status.set_defaults(func=command_status)

    listing = add("list", "List backup bundles stored on an Atlas instance.")
    listing.set_defaults(func=command_list)

    backup = add(
        "backup",
        "Snapshot the app database and Atlas into one transferable set.",
    )
    backup.add_argument(
        "--out",
        help=f"directory for the backup set (default: {REPO_ROOT / 'backups'})",
    )
    backup.add_argument(
        "--db",
        help=(
            "app SQLite database to snapshot "
            f"(default: {DEFAULT_DB} in the repo)"
        ),
    )
    backup.add_argument(
        "--atlas-only",
        action="store_true",
        help="skip the app database and back up media only",
    )
    backup.add_argument(
        "--shallow",
        action="store_true",
        help="omit Atlas renditions; much smaller, images regenerate on restore",
    )
    backup.add_argument(
        "--keep-remote",
        action="store_true",
        help="keep the bundle stored inside Atlas (costs a second copy on disk)",
    )
    backup.set_defaults(func=command_backup)

    restore = add(
        "restore",
        "Upload, validate and apply a backup set on a target.",
    )
    restore.add_argument(
        "archive", help="backup set directory (or a bare Atlas .tar bundle)"
    )
    restore.add_argument(
        "--db",
        help=(
            "where to write the app database on the target "
            f"(default: {DEFAULT_DB} in the repo)"
        ),
    )
    restore.add_argument(
        "--skip-db",
        action="store_true",
        help="restore Atlas only; leave the target database untouched",
    )
    restore.add_argument(
        "--db-only",
        action="store_true",
        help="replace only the app database; leave Atlas untouched",
    )
    restore.add_argument(
        "--validate-only",
        action="store_true",
        help="validate everything, but do not replace live data",
    )
    restore.add_argument(
        "--force",
        action="store_true",
        help="replace the database even if its -wal file is not empty",
    )
    restore.add_argument(
        "--yes", action="store_true", help="skip the interactive confirmation"
    )
    restore.set_defaults(func=command_restore)

    apply = add("apply", "Apply a previously validated Atlas upload id.")
    apply.add_argument("upload_id")
    apply.set_defaults(func=command_apply)

    delete = add("delete", "Delete a stored Atlas bundle.")
    delete.add_argument("backup_id")
    delete.add_argument(
        "--yes", action="store_true", help="skip the interactive confirmation"
    )
    delete.set_defaults(func=command_delete)

    return parser


def main(argv: Optional[list] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if getattr(args, "skip_db", False) and getattr(args, "db_only", False):
        die("--skip-db and --db-only exclude each other")
    try:
        return int(args.func(args))
    except AtlasError as exc:
        if exc.status == 401:
            die("Atlas rejected the token; use the same ATLAS_API_TOKEN as the app")
        if exc.status == 413:
            die(
                "the bundle is larger than the target allows; raise "
                "ATLAS_BACKUP_UPLOAD_MAX_BYTES on the target or use --shallow"
            )
        if exc.status == 507:
            die("the target reports insufficient storage for this restore")
        die(str(exc))
    except KeyboardInterrupt:
        print("\ninterrupted", file=sys.stderr)
        return 130
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
