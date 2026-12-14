# PayU Hosted Checkout deployment

## Environment

Set these in the Hostinger environment for the Next.js `news` application:

| Variable | Required value |
| --- | --- |
| `PAYMENT_PROVIDER` | `payu` |
| `PAYU_ENABLED` | `true` to serve PayU initiation |
| `PAYU_ENV` | `test` for sandbox; change to `production` only with live credentials |
| `PAYU_MERCHANT_KEY` | Merchant key for the selected environment |
| `PAYU_MERCHANT_SALT` | Merchant salt for the selected environment; server-only |
| `PAYU_SUBSCRIPTIONS_ENABLED` | Keep `false`; recurring flows are not enabled in this application |
| `SITE_URL` | Public site origin; production must use HTTPS |

PayU is the only payment provider used for new purchases. The checkout creates
one-time monthly payments; it does not register recurring mandates. Never add
real keys or salts to `.env.example` or source control.

The application no longer calls Cashfree or processes Cashfree webhooks.
Historical payment rows and stored mandate references remain read-only in the
admin payment view. Any previously created Cashfree mandate must be cancelled
directly through Cashfree or the customer's bank/payment app; removing the
integration does not cancel a provider-side mandate. Once cancellation is
confirmed, update the stored legacy subscription status to a terminal value
before that account starts PayU checkout; the checkout blocks accounts whose
legacy mandate is still recorded as active to avoid overlapping charges.

## PayU dashboard callbacks

Configure Hosted Checkout success and failure URLs as:

- `https://goodmorningindian.com/api/payments/payu/callback/success`
- `https://goodmorningindian.com/api/payments/payu/callback/failure`

Configure the payment webhook URL as:

- `https://goodmorningindian.com/api/payments/payu/webhook`

Use the corresponding public HTTPS host for staging. The callbacks accept
PayU's form-urlencoded POSTs and do not require a reader session. They validate
the reverse hash, then call PayU's server-side `verify_payment` API; redirects
alone never activate a plan. The webhook validates the same response hash and
reconciles the transaction. Subscribe to successful, failed, and refund events.
PayU's standard payment events are form-urlencoded and hashed with the merchant
salt; refund events are JSON and are matched against the merchant refund token,
PayU payment ID, refund request ID, and expected amount. Do not put the merchant
salt in callback settings.

## Sandbox test

1. Configure test credentials, `PAYU_ENV=test`, `PAYU_ENABLED=true`, and
   `PAYMENT_PROVIDER=payu` in a staging environment.
2. Ensure `SITE_URL` resolves publicly over HTTPS so PayU can reach callbacks.
3. Sign in with an account that has a valid phone number in its profile.
4. Choose Premium or Premium Plus and confirm the hosted checkout form posts to
   `https://test.payu.in/_payment`.
5. Test successful, failed, cancelled, and pending outcomes using PayU's test
   credentials and sandbox transaction simulator.
6. Confirm only a hash-valid response followed by server verification with
   matching transaction ID, amount, and `captured` state grants access.
7. Retry the same callback/webhook and run concurrent status checks; confirm one
   transaction extends the plan only once.
8. Check `/admin/payments` for the provider, IDs, customer, plan, amount,
   method, status, verification and refund state. Confirm historical Cashfree
   records are visible and read-only.

The PayU sandbox must be able to reach callback URLs from the public internet;
localhost-only callbacks are not suitable for end-to-end testing.

## Production migration checklist

- [ ] Complete sandbox success/failure/cancel/pending and duplicate-delivery tests.
- [ ] Confirm the PayU merchant account is approved for the exact Hosted
  Checkout methods to be offered and obtain live credentials.
- [ ] Configure production callback and webhook URLs in PayU and confirm they
  are reachable over HTTPS without session cookies.
- [ ] Back up MongoDB and confirm payment indexes build successfully.
- [ ] Identify existing Cashfree mandates and arrange cancellation directly
  with Cashfree or the customer's bank/payment app. Confirm no future debits
  remain before treating them as closed; only then update their stored status
  to `CANCELLED`.
- [ ] Set live PayU credentials, `PAYU_ENV=production`, and
  `PAYU_ENABLED=true`, `PAYMENT_PROVIDER=payu`.
- [ ] Keep `PAYU_SUBSCRIPTIONS_ENABLED=false` until recurring capabilities and
  the required consent, cancellation, pre-debit, renewal and failure lifecycle
  are implemented and approved by PayU.
- [ ] Monitor callbacks, payment reconciliation and `/admin/payments` after
  launch. Keep historical Cashfree database records intact for audit and
  accounting; no Cashfree credentials or endpoints are used by the app.

## Current limitations

- The existing catalogue contains monthly Free, Premium (₹99) and Premium Plus
  (₹199) plans only. No yearly prices or annual plan IDs exist, so yearly
  billing is not invented here.
- PayU checkout is one-time/manual-renewal. `PAYU_SUBSCRIPTIONS_ENABLED=true`
  intentionally refuses initiation until the complete recurring lifecycle is
  available; do not enable it as a feature switch.
- Refund requests are administrator-only. PayU refund notifications update
  the dashboard when they arrive and match the stored refund token, payment,
  request ID and amount. If no valid notification arrives, the refund remains
  pending and must be checked in PayU before an administrator records its
  outcome; an accepted request is not treated as a settled refund.
- Older Cashfree mandate references may exist on user records without a
  separate charge-by-charge payment ledger. Those references and existing
  payment rows remain available as read-only history; they cannot be reconciled
  by this application.
- No invoice generation existed in the current implementation.
