from __future__ import annotations

import hashlib
import hmac
import json

import pytest

from app.core.errors import Forbidden, QuotaExceeded
from app.integrations.payments.base import WebhookVerificationError
from app.integrations.payments.mock import MockPaymentProvider
from app.models.enums import PlanCode
from app.services.billing import apply_event
from app.services.entitlements import (
    Entitlements,
    assert_quota,
    assert_resume_limit,
    require_feature,
    resolve_entitlements,
)
from tests.conftest import USER_ID


def test_free_plan_has_unlimited_analyses():
    ent = resolve_entitlements(PlanCode.FREE, 12)
    assert ent.analysis_quota == 10000
    assert ent.analyses_remaining == 10000
    assert ent.allows("jd_matching")
    assert_quota(ent)
    assert_resume_limit(ent, 50)


def test_quota_is_enforced():
    ent = Entitlements(plan=PlanCode.FREE, features={}, analysis_quota=5, analyses_used=5, max_resumes=5)
    with pytest.raises(QuotaExceeded) as exc:
        assert_quota(ent)
    assert exc.value.status_code == 429


def test_pro_features_are_gated():
    restricted = Entitlements(plan=PlanCode.FREE, features={"jd_matching": False}, analysis_quota=2, analyses_used=0, max_resumes=2)
    with pytest.raises(Forbidden):
        require_feature(restricted, "jd_matching")
    pro = resolve_entitlements(PlanCode.PRO, 0)
    require_feature(pro, "jd_matching")


def test_resume_limit_is_enforced():
    ent = Entitlements(plan=PlanCode.FREE, features={}, analysis_quota=5, analyses_used=0, max_resumes=5)
    assert_resume_limit(ent, 4)
    with pytest.raises(Forbidden):
        assert_resume_limit(ent, 5)


def _signed(provider: MockPaymentProvider, body: dict) -> tuple[bytes, dict[str, str]]:
    payload = json.dumps(body).encode()
    signature = hmac.new(b"test-webhook-secret", payload, hashlib.sha256).hexdigest()
    return payload, {"x-signature": signature}


def test_mock_webhook_signature_is_verified():
    provider = MockPaymentProvider("http://localhost:5173", "test-webhook-secret")
    payload, headers = _signed(
        provider,
        {"type": "checkout.completed", "user_id": USER_ID, "plan_code": "pro", "amount_cents": 1200},
    )
    event = provider.verify_webhook(payload, headers)
    assert event.user_id == USER_ID
    assert event.plan_code == "pro"
    assert event.is_success


def test_tampered_webhook_is_rejected():
    provider = MockPaymentProvider("http://localhost:5173", "test-webhook-secret")
    payload, headers = _signed(provider, {"type": "checkout.completed", "user_id": USER_ID})
    with pytest.raises(WebhookVerificationError):
        provider.verify_webhook(payload + b" ", headers)


def test_applying_an_event_upgrades_the_plan(repos):
    provider = MockPaymentProvider("http://localhost:5173", "test-webhook-secret")
    payload, headers = _signed(
        provider,
        {
            "type": "checkout.completed",
            "user_id": USER_ID,
            "plan_code": "pro",
            "amount_cents": 1200,
            "subscription_id": "sub_123",
            "transaction_id": "tx_123",
        },
    )
    event = provider.verify_webhook(payload, headers)
    result = apply_event(repos, event)
    assert result["applied"] is True
    assert repos.users.get_profile(USER_ID)["plan"] == "pro"
    assert repos.billing.subscriptions[USER_ID]["status"] == "active"
    assert repos.billing.transactions[-1]["provider_transaction_id"] == "tx_123"


def test_cancellation_returns_the_user_to_free(repos):
    provider = MockPaymentProvider("http://localhost:5173", "test-webhook-secret")
    repos.users.update_profile(USER_ID, {"plan": "pro"})
    payload, headers = _signed(
        provider,
        {"type": "subscription.canceled", "user_id": USER_ID, "plan_code": "pro", "transaction_id": "tx_9"},
    )
    apply_event(repos, provider.verify_webhook(payload, headers))
    assert repos.users.get_profile(USER_ID)["plan"] == "free"


def test_event_without_user_is_ignored(repos):
    provider = MockPaymentProvider("http://localhost:5173", "test-webhook-secret")
    payload, headers = _signed(provider, {"type": "checkout.completed", "plan_code": "pro"})
    result = apply_event(repos, provider.verify_webhook(payload, headers))
    assert result == {"applied": False, "reason": "missing_user"}


def test_stripe_event_records_stripe_provider_and_handles_subscription_statuses(repos):
    from app.integrations.payments.stripe import StripePaymentProvider

    stripe = StripePaymentProvider("sk_test", "whsec_test", "http://localhost:5173")
    renew_event = stripe.parse(
        {
            "id": "evt_1",
            "type": "invoice.payment_succeeded",
            "data": {
                "object": {
                    "id": "in_1",
                    "subscription": "sub_stripe_1",
                    "customer": "cus_1",
                    "amount_paid": 1200,
                    "currency": "usd",
                    "subscription_details": {"metadata": {"user_id": USER_ID, "plan_code": "pro", "interval": "month"}},
                }
            },
        }
    )
    apply_event(repos, renew_event, provider_name=stripe.name)
    assert repos.billing.subscriptions[USER_ID]["provider"] == "stripe"
    assert repos.users.get_profile(USER_ID)["plan"] == "pro"

    past_due_event = stripe.parse(
        {
            "id": "evt_2",
            "type": "customer.subscription.updated",
            "data": {
                "object": {
                    "id": "sub_stripe_1",
                    "status": "past_due",
                    "metadata": {"user_id": USER_ID, "plan_code": "pro"},
                }
            },
        }
    )
    assert past_due_event.is_failure
    apply_event(repos, past_due_event, provider_name=stripe.name)
    assert repos.billing.subscriptions[USER_ID]["status"] == "past_due"


def test_cancel_and_resume_subscription_endpoints(client, repos):
    repos.billing.upsert_subscription(
        USER_ID,
        {"plan_id": "plan-pro", "status": "active", "interval": "month", "provider": "mock"},
    )
    repos.users.update_profile(USER_ID, {"plan": "pro"})

    canceled = client.post("/v1/billing/cancel")
    assert canceled.status_code == 200
    assert canceled.json()["cancel_at_period_end"] is True

    resumed = client.post("/v1/billing/resume")
    assert resumed.status_code == 200
    assert resumed.json()["cancel_at_period_end"] is False
