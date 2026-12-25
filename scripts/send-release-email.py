#!/usr/bin/env python3
"""Send ompuWeb release notes by Gmail SMTP."""

import argparse
import json
import os
import re
import smtplib
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from email.message import EmailMessage
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHANGELOG = ROOT / "CHANGELOG.md"


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    return 1


def changelog_notes(tag):
    version = tag[1:] if tag.startswith("v") else tag
    if not CHANGELOG.is_file():
        return None
    lines = CHANGELOG.read_text(encoding="utf-8").splitlines()
    heading = re.compile(rf"^## \[{re.escape(version)}\](?:\s|$)")
    start = next((i for i, line in enumerate(lines) if heading.match(line)), None)
    if start is None:
        return None
    end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")), len(lines))
    notes = "\n".join(lines[start:end]).rstrip()
    return notes or None


def github_release_body(tag):
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not repo:
        return None
    url = f"https://api.github.com/repos/{repo}/releases/tags/{urllib.parse.quote(tag, safe='')}"
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/vnd.github+json", "User-Agent": "ompu-release-email"},
    )
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.load(resp)
    except (OSError, json.JSONDecodeError):
        return None
    body = (data.get("body") or "").strip()
    return body or None


def resolve_notes(tag):
    return changelog_notes(tag) or github_release_body(tag)


def parse_recipients(value):
    return [addr.strip() for addr in (value or "").split(",") if addr.strip()]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", required=True, help="Release tag, e.g. v1.2.0")
    parser.add_argument("--dry-run", action="store_true", help="Print the email instead of sending it")
    args = parser.parse_args()
    tag = args.tag.strip()
    if not tag:
        return fail("--tag is required")

    recipients = parse_recipients(os.environ.get("RELEASE_EMAIL_TO"))
    if not recipients:
        return fail("RELEASE_EMAIL_TO is not set or has no recipients")
    if any("\r" in r or "\n" in r for r in recipients):
        return fail("RELEASE_EMAIL_TO contains an invalid recipient")

    notes = resolve_notes(tag)
    if not notes:
        return fail(f"no release notes found for {tag} in CHANGELOG.md or GitHub releases")

    subject = f"Om'pu bar release {tag}"
    if args.dry_run:
        print(f"Subject: {subject}")
        print(f"To: {', '.join(recipients)}")
        print()
        print(notes)
        return 0

    username = os.environ.get("GMAIL_USERNAME", "").strip()
    password = os.environ.get("GMAIL_APP_PASSWORD", "")
    if not username or not password:
        return fail("GMAIL_USERNAME and GMAIL_APP_PASSWORD must be set to send email")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = username
    msg["To"] = ", ".join(recipients)
    msg.set_content(notes)
    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=30) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(username, password)
            smtp.send_message(msg)
    except (smtplib.SMTPException, OSError) as exc:
        return fail(f"SMTP send failed: {type(exc).__name__}: {exc}")

    print(f"Sent {tag} release notes to {len(recipients)} recipient(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
