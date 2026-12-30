import sys
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
import main  # noqa: E402
from services import stats  # noqa: E402


class TestAnonymousStats(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)

    def test_validate_client_hash_accepts_only_sha256_hex(self):
        good = "a" * 64
        self.assertEqual(stats.validate_client_hash(good), good)
        self.assertEqual(stats.validate_client_hash(good.upper()), good)
        self.assertIsNone(stats.validate_client_hash("not-a-hash"))
        self.assertIsNone(stats.validate_client_hash("a" * 63))
        self.assertIsNone(stats.validate_client_hash(None))

    def test_stats_endpoints_return_cleanly_without_supabase_env(self):
        with patch.dict("os.environ", {"SUPABASE_URL": "", "SUPABASE_PUBLISHABLE_KEY": "", "SUPABASE_ANON_KEY": ""}, clear=False):
            stats._stats_cache["ts"] = 0.0
            stats._stats_cache["data"] = None
            r = self.client.get("/api/stats")
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertFalse(body["persistent"])
            self.assertIn("unique_users_total", body)
            self.assertIn("counters", body)

            p = self.client.post("/api/stats/ping", json={"client_hash": "b" * 64})
            self.assertEqual(p.status_code, 200)
            self.assertEqual(p.json()["ok"], True)

    def test_stats_dashboard_html_served(self):
        r = self.client.get("/stats")
        self.assertEqual(r.status_code, 200)
        self.assertIn("text/html", r.headers.get("content-type", ""))
        self.assertIn("Unique extension installs", r.text)


if __name__ == "__main__":
    unittest.main()
