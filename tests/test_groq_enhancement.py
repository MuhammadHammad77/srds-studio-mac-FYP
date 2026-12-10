import json

import httpx
from fastapi.testclient import TestClient

import groq_enhancer
from server import create_app


RESULT = {
    "enhanced_brief": "Let patients request a clinic appointment.",
    "questions": ["Who approves appointment requests?"],
    "scope_notes": [],
    "features": [{
        "requirement": "Prevent overlapping appointments.",
        "reason": "Avoid duplicate bookings for the same slot.",
        "acceptance_criterion": "Reject the second request for an occupied slot.",
    }],
}


def test_explicit_provider_request_and_selected_feature(tmp_path, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "synthetic-test-key")
    calls = []

    def post(url, **kwargs):
        calls.append(kwargs["json"])
        assert url == "https://api.groq.com/openai/v1/chat/completions"
        assert kwargs["headers"]["Authorization"] == "Bearer synthetic-test-key"
        response = {"choices": [{"message": {"content": json.dumps(RESULT)}}]}
        return httpx.Response(200, request=httpx.Request("POST", url), json=response)

    monkeypatch.setattr(groq_enhancer.httpx, "post", post)
    with TestClient(create_app(tmp_path / "enhancement.sqlite")) as client:
        original = {"kind": "booking", "brief": "Let patients request appointments."}
        response = client.post("/api/projects/enhance", json=original)
        assert response.status_code == 200
        assert response.json() == RESULT
        assert client.get("/api/projects").json() == []
        assert calls[0]["response_format"]["json_schema"]["strict"]
        assert "Appointment and reservation CRUD" in calls[0]["messages"][0]["content"]
        assert "Given/When/Then" in calls[0]["messages"][0]["content"]
        selected = {key: RESULT["features"][0][key] for key in ("requirement", "acceptance_criterion")}
        plain = client.post("/api/projects", json=original).json()
        assert len(plain["requirements"]) == 1
        accepted = client.post("/api/projects", json={**original, "accepted_features": [selected]}).json()
        assert accepted["requirements"][-1]["status"] == "client_added"
        assert selected["acceptance_criterion"] in accepted["requirements"][-1]["text"]
        assert len(calls) == 1


def test_missing_key_does_not_block_local_extraction(tmp_path, monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setattr(groq_enhancer, "ENV_FILE", tmp_path / "missing.env")
    with TestClient(create_app(tmp_path / "offline.sqlite")) as client:
        body = {"kind": "inventory", "brief": "Track stock movements."}
        assert client.post("/api/projects/enhance", json=body).status_code == 503
        assert client.post("/api/projects", json=body).status_code == 201


def test_incomplete_groq_output_retries_once_with_compact_json(tmp_path, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "synthetic-test-key")
    formats = []

    def post(url, **kwargs):
        formats.append(kwargs["json"]["response_format"]["type"])
        content = '{"enhanced_brief":' if len(formats) == 1 else json.dumps(RESULT)
        return httpx.Response(
            200, request=httpx.Request("POST", url),
            json={"choices": [{"message": {"content": content}}]},
        )

    monkeypatch.setattr(groq_enhancer.httpx, "post", post)
    with TestClient(create_app(tmp_path / "retry.sqlite")) as client:
        response = client.post("/api/projects/enhance", json={
            "kind": "booking", "brief": "Let patients request appointments.",
        })
        assert response.json() == RESULT
        assert formats == ["json_schema", "json_object"]


def test_scope_guard_applies_to_local_and_remote_workflows(tmp_path):
    def unexpected_provider(*args):
        raise AssertionError("Unsupported briefs must be rejected before a provider call.")

    with TestClient(create_app(tmp_path / "scope.sqlite", enhancer=unexpected_provider)) as client:
        for body in [
            {"kind": "booking", "brief": "Build a chat app for the team."},
            {"kind": "inventory", "brief": "Build a booking app for a dental clinic."},
        ]:
            assert client.post("/api/projects", json=body).status_code == 422
            assert client.post("/api/projects/enhance", json=body).status_code == 422


def test_external_addons_are_flagged_without_promoting_them(tmp_path, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "synthetic-test-key")
    external = {
        "requirement": "Send appointment confirmations over WhatsApp.",
        "reason": "Inform customers.",
        "acceptance_criterion": "The customer receives a WhatsApp message.",
    }
    raw = {**RESULT, "features": [external, *RESULT["features"]],
           "questions": ["Which WhatsApp account should connect?", *RESULT["questions"]]}

    def post(url, **kwargs):
        return httpx.Response(
            200, request=httpx.Request("POST", url),
            json={"choices": [{"message": {"content": json.dumps(raw)}}]},
        )

    monkeypatch.setattr(groq_enhancer.httpx, "post", post)
    with TestClient(create_app(tmp_path / "mixed-scope.sqlite")) as client:
        response = client.post("/api/projects/enhance", json={
            "kind": "booking", "brief": "Create a booking app. Let patients request appointments. Send confirmations over WhatsApp.",
        })
        assert response.status_code == 200
        assert response.json()["features"] == RESULT["features"]
        assert response.json()["questions"] == RESULT["questions"]
        assert response.json()["scope_notes"] == ["External messaging is outside the supported template."]
