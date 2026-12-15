"""Local synthetic Black Vault preview. Provider operations are simulated."""

import argparse
from dataclasses import dataclass, field
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hmac
import json
from pathlib import Path
from secrets import token_bytes
from threading import Lock, Thread
from urllib.parse import urlsplit
from uuid import uuid4

PUBLIC = Path(__file__).with_name("public")
APPLICATION = "MagicFinder"
WORKER = "Quote Worker"
BINDINGS = ("MANA_POOL_CREDENTIAL", "SANDBOX_CREDENTIAL")
ACTIONS = ("create", "rotate", "assign")
SCENARIOS = ("healthy", "health check fails", "inventory unavailable")
ASSETS = {
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/dashboard.js": ("dashboard.js", "text/javascript; charset=utf-8"),
    "/admin.js": ("admin.js", "text/javascript; charset=utf-8"),
}


def now():
    return datetime.now(UTC).isoformat(timespec="seconds")


class Conflict(ValueError):
    pass


@dataclass
class Credential:
    version: int = 1
    applications: set[str] = field(default_factory=set)
    status: str = "Verified"


class Preview:
    def __init__(self):
        self.lock = Lock()
        self.review_key = token_bytes(32)
        self.credentials = {BINDINGS[0]: Credential(applications={APPLICATION})}
        self.events = []
        self.revision = 1
        self.scenario = SCENARIOS[0]
        self.snapshot = self.project()

    def project(self):
        return {
            "checkedAt": now(),
            "stale": False,
            "credentials": [
                {"binding": name, "worker": WORKER, "version": row.version,
                 "applications": sorted(row.applications), "status": row.status}
                for name, row in sorted(self.credentials.items())
            ],
            "activity": list(self.events),
        }

    def refresh(self):
        if self.scenario == "inventory unavailable":
            self.snapshot = {**self.snapshot, "stale": True}
        else:
            self.snapshot = self.project()
        return self.snapshot

    def admin_state(self):
        return {
            "worker": WORKER, "application": APPLICATION, "bindings": BINDINGS,
            "revision": self.revision, "inventory": self.project(), "scenario": self.scenario,
        }

    def validate(self, action, binding, application):
        if action not in ACTIONS or binding not in BINDINGS:
            raise ValueError("Select a registered credential and action.")
        if action == "assign" and application != APPLICATION:
            raise ValueError("Select an eligible registered application.")
        row = self.credentials.get(binding)
        if action == "create" and row is not None:
            raise Conflict("This binding already exists. Choose Rotate credential.")
        if action != "create" and row is None:
            raise Conflict("This binding is missing. Create it before making this change.")
        return row

    def approval(self, action, binding, application):
        payload = json.dumps([action, binding, application, self.revision]).encode()
        return hmac.digest(self.review_key, payload, "sha256").hex()

    def review(self, body):
        action, binding, application = (body.get(key) for key in ("action", "binding", "application"))
        row = self.validate(action, binding, application)
        already_assigned = action == "assign" and application in row.applications
        return {
            "action": action, "binding": binding, "worker": WORKER,
            "application": application if action == "assign" else None,
            "version": row.version if row else None, "revision": self.revision,
            "alreadyAssigned": already_assigned,
            "approval": self.approval(action, binding, application if action == "assign" else None),
        }

    def apply(self, body):
        action, binding, application = (body.get(key) for key in ("action", "binding", "application"))
        if body.get("revision") != self.revision:
            raise Conflict("The provider state changed. Request a fresh review.")
        approval = body.get("approval")
        if not isinstance(approval, str) or not approval.isascii() or not hmac.compare_digest(
            approval, self.approval(action, binding, application)
        ):
            raise Conflict("Review this exact change before applying it.")
        row = self.validate(action, binding, application)
        if action == "assign" and application in row.applications:
            return {"status": "Already assigned", "message": "The application already has access."}
        if action == "assign":
            row.applications.add(application)
        else:
            version = 1 if row is None else row.version + 1
            applications = set() if row is None else row.applications
            row = Credential(version, applications)
            self.credentials[binding] = row
        verified = self.scenario != "health check fails"
        row.status = "Verified" if verified else "Verification failed"
        self.revision += 1
        event = {
            "id": str(uuid4()), "action": action, "binding": binding,
            "application": application if action == "assign" else None,
            "status": row.status, "version": row.version, "at": now(),
        }
        self.events.insert(0, event)
        self.refresh()
        return {**event, "message": "Change applied and verified." if verified
                else "Change applied. The application health check failed."}

    def set_scenario(self, body):
        scenario = body.get("scenario")
        if scenario not in SCENARIOS:
            raise ValueError("Select a preview scenario.")
        self.scenario = scenario
        self.revision += 1
        return self.admin_state()


def handler_for(state, role, origin, admin_origin, *, synthetic=True):
    host = urlsplit(origin).netloc

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def respond(self, code, data, content_type="application/json"):
            if not isinstance(data, bytes):
                data = json.dumps(data).encode()
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
            self.end_headers()
            self.wfile.write(data)

        def valid_host(self):
            if self.headers.get("Host") == host:
                return True
            self.respond(403, {"error": "Open the configured preview origin."})
            return False

        def do_GET(self):
            if not self.valid_host():
                return
            path = urlsplit(self.path).path
            if path == "/":
                content = (PUBLIC / f"{role}.html").read_bytes()
                if not synthetic:
                    content = content.replace(b"Synthetic preview", b"Cloudflare metadata")
                self.respond(200, content, "text/html; charset=utf-8")
            elif path in ("/styles.css", f"/{role}.js"):
                file, media_type = ASSETS[path]
                self.respond(200, (PUBLIC / file).read_bytes(), media_type)
            elif path == "/api/inventory" and role == "dashboard":
                with state.lock:
                    self.respond(200, {**state.snapshot, "adminUrl": admin_origin})
            elif path == "/api/admin" and role == "admin":
                with state.lock:
                    self.respond(200, state.admin_state())
            else:
                self.respond(404, {"error": "This route is unavailable on this origin."})

        def do_POST(self):
            if not self.valid_host():
                return
            if self.headers.get("Origin") != origin:
                self.respond(403, {"error": "Submit changes from their own preview origin."})
                return
            operations = {"/api/refresh": lambda body: state.refresh()} if role == "dashboard" else {
                "/api/review": state.review, "/api/apply": state.apply, "/api/scenario": state.set_scenario,
            }
            operation = operations.get(self.path)
            if operation is None:
                self.respond(404, {"error": "This route is unavailable on this origin."})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if self.headers.get_content_type() != "application/json" or not 1 <= length <= 512:
                    raise ValueError("Send a small JSON object.")
                body = json.loads(self.rfile.read(length))
                allowed = {"action", "binding", "application", "revision", "scenario", "approval"}
                if not isinstance(body, dict) or set(body) - allowed:
                    raise ValueError("Use synthetic preview controls only.")
                with state.lock:
                    self.respond(200, operation(body))
            except Conflict as error:
                self.respond(409, {"error": str(error)})
            except (ValueError, UnicodeError) as error:
                message = str(error)
                if isinstance(error, (json.JSONDecodeError, UnicodeError)):
                    message = "Send a valid JSON object."
                self.respond(400, {"error": message})

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dashboard-port", type=int, default=18091)
    parser.add_argument("--admin-port", type=int, default=18092)
    args = parser.parse_args()
    dashboard_url = f"http://127.0.0.1:{args.dashboard_port}"
    admin_url = f"http://127.0.0.1:{args.admin_port}"
    state = Preview()
    with ThreadingHTTPServer(("127.0.0.1", args.dashboard_port),
                             handler_for(state, "dashboard", dashboard_url, admin_url)) as dashboard:
        with ThreadingHTTPServer(("127.0.0.1", args.admin_port),
                                 handler_for(state, "admin", admin_url, admin_url)) as admin:
            Thread(target=admin.serve_forever, daemon=True).start()
            print(f"Black Vault dashboard {dashboard_url}/\nIndependent admin preview {admin_url}/", flush=True)
            try:
                dashboard.serve_forever()
            finally:
                admin.shutdown()


if __name__ == "__main__":
    main()
