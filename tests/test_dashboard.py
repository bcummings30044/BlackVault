import io
import json
import unittest
from unittest.mock import Mock

from dashboard import Metadata


class MetadataTest(unittest.TestCase):
    def test_pending_operation_is_projected_and_preserved_when_refresh_fails(self):
        view = Metadata("https://black-vault.example.test", "synthetic-client", "synthetic-secret")
        operation = "773a8dda-ec47-452a-a5eb-89f2a2f0ffcb"
        body = {
            "credentials": [{"binding": "STAGING_CREDENTIAL", "worker": "Staging target",
                             "applications": [], "version": "fixture-version",
                             "status": "Applied · verification pending"}],
            "activity": [
                {"id": operation, "action": "create", "binding": "STAGING_CREDENTIAL",
                 "status": "Applied · verification pending", "at": "2026-12-15T22:00:00Z",
                 "actor": "operator@example.test"},
                {"id": "fixture-rotate", "action": "rotate", "binding": "STAGING_CREDENTIAL",
                 "status": "Verified", "version": "fixture-version", "at": "2026-12-15T21:00:00Z"},
                {"id": "fixture-assign", "action": "assign", "binding": "STAGING_CREDENTIAL",
                 "application": "Fixture app", "version": None, "status": "Verified", "at": "2026-12-15T20:00:00Z"},
            ],
            "checkedAt": "2026-12-15T22:00:15Z", "stale": False,
        }
        view.opener = Mock()
        malformed = {**body, "activity": [{"action": "rotate", "binding": "STAGING_CREDENTIAL",
                                           "status": "Verified"}]}
        view.opener.open.side_effect = [
            io.BytesIO(json.dumps(body).encode()), io.BytesIO(json.dumps(malformed).encode()),
            io.BytesIO(json.dumps(body).encode()), TimeoutError(),
        ]

        fresh = view.refresh()
        self.assertEqual(fresh["activity"], [
            {**{key: value for key, value in body["activity"][0].items() if key != "actor"},
             "application": None, "version": None},
            {**body["activity"][1], "application": None},
            body["activity"][2],
        ])
        self.assertEqual(fresh["credentials"][0]["status"], "Applied · verification pending")
        self.assertNotIn("actor", fresh["activity"][0])
        self.assertFalse(fresh["stale"])
        self.assertEqual(view.refresh(), {**fresh, "stale": True})
        self.assertEqual(view.refresh(), fresh)
        self.assertEqual(view.refresh(), {**fresh, "stale": True})
        args, kwargs = view.opener.open.call_args
        self.assertEqual(args[0].get_method(), "GET")
        self.assertEqual(args[0].full_url, "https://black-vault.example.test/metadata")
        self.assertEqual(args[0].get_header("Accept"), "application/json")
        self.assertEqual(args[0].get_header("User-agent"), "BlackVault-Dashboard/0.1")
        self.assertEqual(kwargs["timeout"], 8)

    def test_credential_states_are_projected_without_internal_verification_fields(self):
        view = Metadata("https://black-vault.example.test", "synthetic-client", "synthetic-secret")
        statuses = ["Binding missing", "Unverified", "Outcome uncertain",
                    "Applied · verification pending", "Applied · verification failed", "Verified", "Drift detected"]
        rows = [{"binding": f"FIXTURE_{index}", "worker": "Staging target",
                 "applications": [], "version": "fixture-version", "status": status}
                for index, status in enumerate(statuses)]
        body = {
            "credentials": [{**row, "credentialProof": "internal-fixture"} for row in rows],
            "activity": [], "checkedAt": "2026-12-16T20:00:00Z", "stale": True,
        }
        view.opener = Mock()
        view.opener.open.return_value = io.BytesIO(json.dumps(body).encode())

        snapshot = view.refresh()
        self.assertEqual(snapshot["credentials"], rows)
        self.assertTrue(snapshot["stale"])
