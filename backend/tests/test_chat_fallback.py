import unittest

from app.services.chat_fallback import keyword_answer


class ChatFallbackTests(unittest.TestCase):
    def setUp(self):
        self.context = {
            "evidence_files": [{
                "source_file": "mail.txt",
                "summary": {
                    "summary": "The evidence contains a network connection record.",
                    "risk_level": "High",
                },
                "entities": [
                    {"type": "IP Address", "value": "203.0.113.8"},
                    {"type": "Hash (MD5/SHA)", "value": "a" * 32},
                    {"type": "Email", "value": "analyst@example.test"},
                ],
                "timeline": [
                    {"timestamp": "2026-05-30T12:00:00Z", "description": "Later event"},
                    {"timestamp": "2026-05-29T22:16:20", "description": "Earlier event"},
                    {"timestamp": "not-a-date", "description": "Invalid event"},
                ],
            }],
        }

    def test_suspicious_query_returns_only_review_candidates(self):
        answer = keyword_answer("What entities are suspicious?", self.context)

        self.assertIn("High", answer)
        self.assertIn("203.0.113.8", answer)
        self.assertIn("a" * 32, answer)
        self.assertIn("candidates for review", answer)
        self.assertNotIn("analyst@example.test", answer)

    def test_timeline_query_sorts_evidence_dates_and_omits_invalid_values(self):
        answer = keyword_answer("Show the timeline", self.context)

        self.assertLess(answer.index("Earlier event"), answer.index("Later event"))
        self.assertNotIn("Invalid event", answer)

    def test_email_query_lists_only_matching_entities(self):
        answer = keyword_answer("List emails", self.context)

        self.assertIn("analyst@example.test", answer)
        self.assertNotIn("203.0.113.8", answer)


if __name__ == "__main__":
    unittest.main()
