"""The Upstash client's contract: a reply is a result, or it raises (#194).

Callers read ``None`` as Redis nil. An error item, a missing result or a reply
of the wrong shape has to raise instead, or it reaches the limiter as a value
it will count.
"""

import importlib
from unittest.mock import patch

import pytest

from api._lib import redis_client

DIRECT = {"UPSTASH_REDIS_REST_URL": "https://direct.example/", "UPSTASH_REDIS_REST_TOKEN": "direct"}
LEGACY = {"KV_REST_API_URL": "https://legacy.example", "KV_REST_API_TOKEN": "legacy"}


@pytest.fixture
def configured(request):
    # Settings are bound at module import. Restore the original environment
    # and client after exercising each synthetic deployment.
    try:
        with patch.dict("os.environ", request.param, clear=True):
            importlib.reload(redis_client)
            yield
    finally:
        importlib.reload(redis_client)


@pytest.mark.parametrize(
    "configured, source", [(DIRECT, "direct"), (LEGACY, "legacy"), (LEGACY | DIRECT, "direct")], indirect=["configured"]
)
def test_url_and_token_come_from_the_same_source(client, configured, source):
    assert client.get("/api/features").get_json()["regenerate"] is True
    with patch("api._lib.redis_client.urllib.request.urlopen") as send:
        send.return_value.__enter__.return_value.read.return_value = b'{"result":"PONG"}'
        assert redis_client.command("PING") == "PONG"
    request = send.call_args.args[0]
    assert request.full_url == f"https://{source}.example"
    assert request.get_header("Authorization") == f"Bearer {source}"


@pytest.mark.parametrize(
    "configured",
    [
        {},
        {"KV_REST_API_TOKEN": "legacy"},
        {"KV_REST_API_URL": "https://legacy.example"},
        LEGACY | {"UPSTASH_REDIS_REST_URL": "https://direct.example"},
        LEGACY | {"UPSTASH_REDIS_REST_TOKEN": "direct"},
        LEGACY | DIRECT | {"UPSTASH_REDIS_REST_TOKEN": "  "},
    ],
    indirect=True,
)
def test_incomplete_pair_blocks_spend_without_connecting(client, real_limiter, configured):
    with patch("api._lib.redis_client.urllib.request.urlopen") as send:
        assert client.get("/api/features").get_json()["regenerate"] is False
        response = client.post("/api/regenerate", json={"sections": {"about": {"bio": "hi"}}})
        assert response.status_code == 503
        assert "cooldown_total" not in response.get_json()
        send.assert_not_called()


@pytest.mark.parametrize(
    "reply",
    [
        pytest.param({"error": "WRONGTYPE"}, id="error"),
        pytest.param({"result": 0, "error": "OOM"}, id="ambiguous"),
        pytest.param({}, id="no-result"),
        pytest.param("OK", id="not-an-object"),
    ],
)
def test_command_raises_unless_the_reply_is_a_result(reply):
    with patch("api._lib.redis_client._post", return_value=reply):
        with pytest.raises(RuntimeError):
            redis_client.command("TTL", "k")


@pytest.mark.parametrize(
    "reply",
    [
        pytest.param([{"result": 1}, {"error": "OOM"}], id="error-item"),
        pytest.param([{"result": 1}, {"result": 30, "error": "OOM"}], id="ambiguous-item"),
        pytest.param([{"result": 1}, {}], id="no-result"),
        pytest.param([{"result": 1}, "OK"], id="item-not-an-object"),
        pytest.param([{"result": 1}], id="short"),
        pytest.param(None, id="not-a-list"),
    ],
)
def test_pipeline_raises_unless_every_command_got_a_result(reply):
    with patch("api._lib.redis_client._post", return_value=reply):
        with pytest.raises(RuntimeError):
            redis_client.pipeline([["ZCARD", "k"], ["TTL", "k"]])


def test_nil_is_a_result():
    with patch("api._lib.redis_client._post", return_value=[{"result": None}, {"result": 3}]):
        assert redis_client.pipeline([["GET", "k"], ["ZCARD", "k"]]) == [None, 3]
