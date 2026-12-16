import json
import unittest
from threading import Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from preview import APPLICATION, BINDINGS, Preview, ThreadingHTTPServer, handler_for


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.state = Preview()
        self.dashboard, self.admin = [
            ThreadingHTTPServer(("127.0.0.1", 0), None) for _ in range(2)
        ]
        self.dashboard_url, self.admin_url = [
            f"http://127.0.0.1:{server.server_port}" for server in (self.dashboard, self.admin)
        ]
        for server, role, origin in (
            (self.dashboard, "dashboard", self.dashboard_url), (self.admin, "admin", self.admin_url)
        ):
            server.RequestHandlerClass = handler_for(self.state, role, origin, self.admin_url)
            worker = Thread(target=server.serve_forever, daemon=True)
            worker.start()
            self.addCleanup(worker.join, 2)
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)

    def request(self, origin, path, body=None, from_origin=None):
        headers = {} if body is None else {
            "Content-Type": "application/json", "Origin": from_origin or origin,
        }
        data = None if body is None else json.dumps(body).encode()
        try:
            response = urlopen(Request(origin + path, data=data, headers=headers), timeout=2)
        except HTTPError as error:
            response = error
        with response:
            return response.status, json.load(response)

    def review(self, action, binding=BINDINGS[1]):
        body = {"action": action, "binding": binding, "application": APPLICATION}
        status, result = self.request(self.admin_url, "/api/review", body)
        self.assertEqual(status, 200, result)
        return {key: result[key] for key in ("action", "binding", "application", "revision", "approval")}

    def apply(self, approval, status=200):
        result, body = self.request(self.admin_url, "/api/apply", approval)
        self.assertEqual(result, status, body)
        return body

    def inventory(self):
        return self.request(self.dashboard_url, "/api/inventory")[1]

    def scenario(self, name):
        status, result = self.request(self.admin_url, "/api/scenario", {"scenario": name})
        self.assertEqual(status, 200, result)

    def test_inventory_stays_stale_during_provider_outage(self):
        original = self.inventory()
        self.scenario("inventory unavailable")
        approval = self.review("create")
        self.apply(approval)
        status, stale = self.request(self.dashboard_url, "/api/refresh", {})
        self.assertEqual(status, 200)
        self.assertTrue(stale["stale"])
        self.assertEqual(stale["credentials"], original["credentials"])
        self.assertEqual(stale["checkedAt"], original["checkedAt"])
        self.scenario("healthy")
        status, current = self.request(self.dashboard_url, "/api/refresh", {})
        self.assertEqual(status, 200)
        self.assertFalse(current["stale"])
        self.assertEqual(len(current["credentials"]), 2)

    def test_create_and_rotate_track_versions_and_reject_value_fields(self):
        approval = self.review("create")
        self.assertEqual(self.apply({**approval, "value": "synthetic-sensitive-data"}, 400)["error"],
                         "Use synthetic preview controls only.")
        self.assertEqual(self.apply(approval)["version"], 1)
        self.apply(approval, 409)
        code, _ = self.request(self.admin_url, "/api/review", {"action": "create", "binding": BINDINGS[1]})
        self.assertEqual(code, 409)
        self.assertEqual(self.apply(self.review("rotate"))["version"], 2)
        inventory = self.inventory()
        self.assertEqual(inventory["credentials"][1]["version"], 2)
        self.assertEqual(len(inventory["activity"]), 2)
        self.assertNotIn("synthetic-sensitive-data", json.dumps(inventory))

    def test_assignment_checks_registration_and_avoids_duplicate_writes(self):
        self.apply(self.review("create"))
        code, _ = self.request(self.admin_url, "/api/review", {
            "action": "assign", "binding": BINDINGS[1], "application": "Unknown application",
        })
        self.assertEqual(code, 400)
        self.apply(self.review("assign"))
        self.assertEqual(self.apply(self.review("assign"))["status"], "Already assigned")
        inventory = self.inventory()
        self.assertEqual([row["applications"] for row in inventory["credentials"]],
                         [[APPLICATION], [APPLICATION]])
        self.assertEqual([event["action"] for event in inventory["activity"]], ["assign", "create"])

    def test_admin_origin_and_exact_current_review_are_required(self):
        approval = self.review("create")
        code, _ = self.request(self.dashboard_url, "/api/apply", approval)
        self.assertEqual(code, 404)
        code, _ = self.request(self.admin_url, "/api/apply", approval, self.dashboard_url)
        self.assertEqual(code, 403)
        self.apply({**approval, "binding": BINDINGS[0]}, 409)
        self.scenario("health check fails")
        self.apply(approval, 409)
        verified = self.apply(self.review("create"))
        self.assertEqual(verified["status"], "Verification failed")
        self.assertEqual(self.inventory()["credentials"][1]["status"], "Verification failed")


if __name__ == "__main__":
    unittest.main()
