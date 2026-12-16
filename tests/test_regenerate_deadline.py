"""A press is answered inside its deadline (#195 M37).

Nothing bounded a press's wall clock: the SDK retried on its own and slept on a
Retry-After, so a slow OpenAI could hold the function until the platform cut it
off and the visitor saw a gateway error. ``_create_within`` gives each attempt
what's left of one deadline and retries a retryable failure once, if there's
time. A fake clock covers timeout arithmetic, and a blocked fake model call
covers the handler's wait.
"""

import json
import logging
import threading
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import MagicMock, patch

import httpx
import openai
import pytest

from api.index import (
    _OPENAI_CALL_SECONDS,
    _OPENAI_CONNECT_SECONDS,
    COOLDOWN_SECONDS,
    REGEN_DEADLINE_SECONDS,
    _RegenerationDeadlineExceeded,
    _create_within,
    _make_openai_client,
)

_REQUEST = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")
_DROPPED = openai.APIConnectionError(request=_REQUEST)


def _timeout(cause):
    """An APITimeoutError as the SDK raises it: from the httpx timeout behind it."""
    error = openai.APITimeoutError(request=_REQUEST)
    error.__cause__ = cause
    return error


def _status_error(status):
    """The error the SDK raises for an HTTP ``status``, built by the SDK."""
    response = httpx.Response(status, request=_REQUEST)
    return openai.OpenAI(api_key="test")._make_status_error(f"HTTP {status}", body=None, response=response)


class _Clock:
    def __init__(self, now):
        self.now = now

    def monotonic(self):
        return self.now


@contextmanager
def _openai(*calls, now=0.0, clock=None):
    """Each of ``calls`` is (seconds it takes, what it returns or raises), and
    the patched clock (``clock``, or a new one at ``now``) moves as they take
    time. Yields the create() mock."""
    clock, script = clock or _Clock(now), iter(calls)

    def create(**_kwargs):
        took, outcome = next(script)
        clock.now += took
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome

    fake = MagicMock()
    fake.chat.completions.create.side_effect = create
    with patch("api.index.openai_client", fake), patch("api.index.time", clock):
        yield fake.chat.completions.create


@pytest.mark.parametrize(
    "failure",
    [_DROPPED, _timeout(httpx.ConnectTimeout("connect", request=_REQUEST)), _status_error(503)],
    ids=["connection", "connect-timeout", "503"],
)
def test_a_retryable_failure_gets_one_more_try(failure):
    with _openai((1.0, failure), (1.0, "the completion")) as create:
        assert _create_within("about", 50.0, model="m") == "the completion"
    assert create.call_count == 2


def test_a_retry_gets_only_what_is_left_and_is_logged(caplog):
    # The first attempt takes 35 of the 50 seconds before it fails.
    caplog.set_level(logging.WARNING, logger="crog")
    with _openai((35.0, _DROPPED), (1.0, "the completion")) as create:
        _create_within("about", 50.0, model="m")
    assert [c.kwargs["timeout"].read for c in create.call_args_list] == [20.0, 15.0]
    [line] = [r.getMessage() for r in caplog.records if r.getMessage().startswith("regenerate.retry")]
    assert line == "regenerate.retry section=about error=APIConnectionError left=15.0"


def test_a_retry_can_start_with_exactly_ten_seconds_left():
    clock = _Clock(0.0)

    def log(*_args):
        clock.now += 0.25

    with (
        _openai((39.75, _DROPPED), (0.0, "the completion"), clock=clock) as create,
        patch("api.index.logger.warning", side_effect=log),
    ):
        assert _create_within("about", 50.0, model="m") == "the completion"
    assert [c.kwargs["timeout"].read for c in create.call_args_list] == [20.0, 10.0]


@pytest.mark.parametrize(
    "logging_delay, error",
    [
        pytest.param(0.375, openai.APIConnectionError, id="under-ten-seconds"),
        pytest.param(10.25, _RegenerationDeadlineExceeded, id="expired"),
    ],
)
def test_a_retry_rechecks_its_budget_after_logging(logging_delay, error):
    clock = _Clock(0.0)

    def log(*_args):
        clock.now += logging_delay

    with (
        _openai((39.75, _DROPPED), (0.0, "the completion"), clock=clock) as create,
        patch("api.index.logger.warning", side_effect=log),
        pytest.raises(error) as raised,
    ):
        _create_within("about", 50.0, model="m")
    create.assert_called_once()
    original = raised.value if error is openai.APIConnectionError else raised.value.__cause__
    assert original is _DROPPED


@pytest.mark.parametrize(
    "script, calls",
    [
        pytest.param([(41.0, _DROPPED)], 1, id="under-10s-left"),
        pytest.param([(1.0, _DROPPED), (1.0, _DROPPED)], 2, id="second-failure"),
        pytest.param([(1.0, _status_error(429))], 1, id="rate-limit"),
        # The model was still writing: a retry pays for the same slow generation.
        pytest.param([(20.0, _timeout(httpx.ReadTimeout("read", request=_REQUEST)))], 1, id="read-timeout"),
    ],
)
def test_a_failure_that_is_not_retried_is_raised(script, calls):
    with _openai(*script) as create, pytest.raises(type(script[-1][1])):
        _create_within("about", 50.0, model="m")
    assert create.call_count == calls


@pytest.mark.parametrize("left, read", [(35.0, 20.0), (15.0, 15.0), (0.2, 0.2)])
def test_each_attempt_gets_what_is_left_of_the_deadline(left, read):
    with _openai((0.0, "the completion"), now=50.0 - left) as create:
        _create_within("about", 50.0, model="m")
    timeout = create.call_args.kwargs["timeout"]
    assert timeout.read == pytest.approx(read)
    assert timeout.connect == pytest.approx(min(left, _OPENAI_CONNECT_SECONDS))


@pytest.mark.parametrize("now", [100.0, 101.0])
def test_no_call_starts_after_the_deadline(now):
    with _openai(now=now) as create, pytest.raises(_RegenerationDeadlineExceeded):
        _create_within("about", 100.0, model="m")
    create.assert_not_called()


def test_the_client_is_bounded_and_does_not_retry_on_its_own():
    # The SDK would sleep on a Retry-After, past the deadline, and a bare number
    # would give the connect phase the whole call limit.
    client = _make_openai_client("test-key")
    assert client.max_retries == 0
    assert (client.timeout.read, client.timeout.connect) == (_OPENAI_CALL_SECONDS, _OPENAI_CONNECT_SECONDS)


def test_the_deadline_runs_from_when_the_press_arrives(client, notes_section):
    # Time spent before the model calls comes out of the same budget: here the
    # cooldown claim takes 5 of the 12 seconds, leaving each section 7.
    clock = _Clock(100.0)

    def slow_claim(*_args):
        clock.now += 5
        return 0

    choice = MagicMock(finish_reason="stop")
    choice.message.content = '{"bio": "rewritten"}'
    completion = MagicMock(choices=[choice])
    both = {"sections": {"about": {"bio": "hi"}, "notes": {"entries": []}}}
    with (
        _openai((0.0, completion), (0.0, completion), clock=clock) as create,
        patch("api.index.REGEN_DEADLINE_SECONDS", 12),
        patch("api.index.rate_limit.claim_cooldown", side_effect=slow_claim),
    ):
        client.post("/api/regenerate", json=both)
    assert [c.kwargs["timeout"].read for c in create.call_args_list] == [7.0, 7.0]


def test_deadline_spent_in_metering_returns_a_failure_without_dispatch(client):
    clock = _Clock(100.0)

    def slow_consume(*_args, **_kwargs):
        clock.now += REGEN_DEADLINE_SECONDS

    with (
        _openai(clock=clock) as create,
        patch("api.index.rate_limit.check_and_consume", side_effect=slow_consume) as consume,
    ):
        reply = client.post("/api/regenerate", json={"sections": {"about": {"bio": "hi"}}})
    assert reply.status_code == 500
    body = reply.get_json()
    assert body["failures"] == {"about": {"reason": "deadline_exceeded"}}
    assert body["cooldown_total"] == COOLDOWN_SECONDS
    create.assert_not_called()
    consume.assert_called_once()


def test_the_handler_returns_completed_siblings_before_an_in_flight_call_finishes(client, notes_section, fake_openai):
    release_call = threading.Event()
    slow_call_started = threading.Event()
    slow_call_returned = threading.Event()

    def create(**kwargs):
        if kwargs["max_completion_tokens"] == 1000:
            return '{"entries": ["rewritten"]}'
        slow_call_started.set()
        release_call.wait(5)
        slow_call_returned.set()
        raise _DROPPED

    fake = fake_openai(per_call=create)
    with (
        patch("api.index.openai_client", fake),
        patch("api.index.REGEN_DEADLINE_SECONDS", 1),
    ):
        try:
            reply = client.post(
                "/api/regenerate",
                json={"sections": {"about": {"bio": "hi"}, "notes": {"entries": []}}},
            )
            assert slow_call_started.is_set()
            assert not slow_call_returned.is_set()
            assert reply.status_code == 200
            body = reply.get_json()
            assert body["content"] == {"notes": {"entries": ["rewritten"]}}
            assert body["failed_sections"] == ["about"]
            assert body["failures"] == {"about": {"reason": "deadline_exceeded"}}
            assert body["cooldown_total"] == COOLDOWN_SECONDS
        finally:
            release_call.set()
            assert slow_call_returned.wait(1)


def test_the_deadline_leaves_room_under_the_function_limit():
    # The handler needs room to return the result after the rewrite wait.
    vercel = json.loads((Path(__file__).resolve().parents[1] / "vercel.json").read_text())
    limit = vercel["functions"]["api/index.py"]["maxDuration"]
    assert REGEN_DEADLINE_SECONDS < limit
