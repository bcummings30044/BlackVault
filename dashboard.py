"""Serve the Black Vault metadata dashboard with a read-only Access identity."""

import argparse
import json
import os
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from preview import ThreadingHTTPServer, handler_for


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_token(name):
    credentials = Path(os.environ["CREDENTIALS_DIRECTORY"])
    return (credentials / name).read_text().strip()


class Metadata:
    def __init__(self, admin_origin, client_id, client_secret):
        self.lock = Lock()
        self.snapshot = {"credentials": [], "activity": [], "stale": True}
        self.request = Request(
            admin_origin + "/metadata",
            headers={
                "Accept": "application/json",
                "User-Agent": "BlackVault-Dashboard/0.1",
                "CF-Access-Client-Id": client_id,
                "CF-Access-Client-Secret": client_secret,
            },
        )
        self.opener = build_opener(NoRedirect())

    def refresh(self):
        try:
            with self.opener.open(self.request, timeout=8) as response:
                body = json.loads(response.read(512000))
            credential_fields = ("binding", "worker", "applications", "version", "status")
            activity_fields = ("action", "binding", "status", "at")
            optional_activity_fields = ("id", "application", "version")
            self.snapshot = {
                "credentials": [{field: row[field] for field in credential_fields} for row in body["credentials"]],
                "activity": [
                    {
                        **{field: row[field] for field in activity_fields},
                        **{field: row.get(field) for field in optional_activity_fields},
                    }
                    for row in body["activity"]
                ],
                "checkedAt": body.get("checkedAt"), "stale": body.get("stale", True),
            }
        except (OSError, ValueError, TypeError, KeyError):
            self.snapshot = {**self.snapshot, "stale": True}
        return self.snapshot


def origin(value, https_only=False):
    url = urlsplit(value)
    schemes = ("https",) if https_only else ("https", "http")
    if url.scheme not in schemes or not url.hostname or url.username or url.password or url.path or url.query or url.fragment:
        raise ValueError("Configure a complete origin without a path.")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18091)
    parser.add_argument("--admin-origin", required=True)
    parser.add_argument("--dashboard-origin")
    args = parser.parse_args()
    admin = origin(args.admin_origin, https_only=True)
    dashboard = origin(args.dashboard_origin or f"http://127.0.0.1:{args.port}")
    state = Metadata(admin, read_token("metadata-client-id"), read_token("metadata-client-secret"))
    state.refresh()
    handler = handler_for(state, "dashboard", dashboard, admin, synthetic=False)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
