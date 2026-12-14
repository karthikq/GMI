# PayU and Cashfree payment deployment

## Environment

Set these in the Hostinger environment for the Next.js `news` application:

| Variable | Required value |
| --- | --- |
| `PAYMENT_PROVIDER` | Required: `payu` or `cashfree`; controls new checkout initiation |
| `PAYU_ENABLED` | `true` to allow new PayU checkouts; existing payment verification remains available |
| `PAYU_ENV` | `test` for sandbox; change to `production` only with live credentials |
| `PAYU_MERCHANT_KEY` | Merchant key for the selected environment |
| `PAYU_MERCHANT_SALT` | Merchant salt for the selected environment; server-only |
| `PAYU_SUBSCRIPTIONS_ENABLED` | Keep `false`; PayU recurring is not enabled |
| `CASHFREE_ENV` | `sandbox` or `production` |
| `CASHFREE_API_KEY` | Cashfree App ID / API key; server-only |
| `CASHFREE_API_SECRET` | Cashfree secret; server-only |
| `CASHFREE_WEBHOOK_SECRET` | Cashfree webhook signing secret; server-only; defaults to the API secret |
| `SITE_URL` | Public site origin; production must use HTTPS |

Set exactly one new-checkout provider with `PAYMENT_PROVIDER`. PayU creates
one-time monthly payments that renew manually. Cashfree creates monthly
Autopay mandates and is available only after the merchant has been approved
for the relevant payment methods. If omitted, the application defaults to
Cashfree for compatibility with the legacy provider, so set this variable
explicitly in every Hostinger environment to avoid an unintended provider
selection. Never add real keys or secrets to `.env.example` or source control.

Changing `PAYMENT_PROVIDER` does not migrate or cancel existing mandates.
Existing Cashfree mandates continue to be reconciled by Cashfree while the
credentials remain configured; PayU checkout is blocked when an active
Cashfree mandate is recorded. Cashfree checks pending PayU payments with PayU
before initiating Autopay, and proceeds only when PayU confirms failure or
cancellation. Keep the PayU merchant credentials configured while existing
PayU payments may still need verification, even if `PAYU_ENABLED=false`.
Cashfree initiation remains blocked while a PayU paid period is active. The
admin payment view retains historical Cashfree rows.

## Cashfree dashboard

Configure the subscription return URL as:

- `https://goodmorningindian.com/subscribe/callback`

Configure the signed subscription webhook URL as:

- `https://goodmorningindian.com/api/webhooks/cashfree`

Use the public HTTPS origin for staging as well. Configure the webhook signing
secret in `CASHFREE_WEBHOOK_SECRET`. The webhook validates Cashfree's
`x-webhook-timestamp` and `x-webhook-signature` over the raw request body, then
re-fetches subscription status from Cashfree. The browser return is only a
trigger and does not grant access by itself.

Cashfree checkout requires a customer contact number to create a mandate. The
number is collected at checkout and saved to the account profile. Card and
bank credentials remain with Cashfree.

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

1. For PayU, configure test credentials, `PAYU_ENV=test`, `PAYU_ENABLED=true`,
   and `PAYMENT_PROVIDER=payu` in staging.
2. Ensure `SITE_URL` resolves publicly over HTTPS so the provider can reach
   callbacks.
3. Choose Premium or Premium Plus. PayU checkout should post to
   `https://test.payu.in/_payment`; test successful, failed, cancelled, pending,
   invalid-hash, amount-mismatch and duplicate-callback outcomes.
4. Confirm only a hash-valid response followed by server verification with
   matching transaction ID, amount and captured state grants PayU access.
5. To test Cashfree, use sandbox credentials, `CASHFREE_ENV=sandbox`, and
   `PAYMENT_PROVIDER=cashfree`. Choose a paid plan and authorize the mandate
   using Cashfree's sandbox-supported test method.
6. Exercise pending and active mandate statuses, duplicate webhook delivery,
   a duplicate setup attempt and admin reconciliation. Confirm the application
   re-fetches Cashfree status before granting access.
7. Check `/admin/payments` for provider, IDs, customer, plan, amount, method,
   status, verification and refund state. Confirm historical Cashfree rows
   remain visible.

Provider sandboxes must be able to reach their callback and webhook URLs from
the public internet; localhost-only URLs are not suitable for end-to-end
testing.

## Production migration checklist

- [ ] Complete the chosen provider's sandbox success/failure/cancel/pending and
  duplicate-delivery tests.
- [ ] Confirm the merchant is approved for the exact PayU Hosted Checkout
  methods or Cashfree recurring methods to be offered; obtain live credentials.
- [ ] Configure the chosen provider's production callback and webhook URLs and
  confirm they are reachable over HTTPS without session cookies.
- [ ] Back up MongoDB and confirm payment indexes build successfully.
- [ ] Identify existing Cashfree mandates and arrange cancellation directly
  with Cashfree or the customer's bank/payment app. Confirm no future debits
  remain before treating them as closed; only then update their stored status
  to `CANCELLED`.
- [ ] Set the intended production `PAYMENT_PROVIDER`; do not switch providers
  as part of a code deployment.
- [ ] For PayU, set live credentials and `PAYU_ENV=production`,
  `PAYU_ENABLED=true`; keep `PAYU_SUBSCRIPTIONS_ENABLED=false`.
- [ ] For Cashfree, set live credentials and `CASHFREE_ENV=production` only
  after Cashfree approves the merchant's subscription and payment-method
  capabilities.
- [ ] Monitor callbacks, payment reconciliation and `/admin/payments` after
  launch. Keep historical payment records and existing mandates intact for
  audit and accounting.

## Current limitations

- The existing catalogue contains monthly Free, Premium (₹99) and Premium Plus
  (₹199) plans only. No yearly prices or annual plan IDs exist, so yearly
  billing is not invented here.
- PayU checkout is one-time/manual-renewal. `PAYU_SUBSCRIPTIONS_ENABLED=true`
  intentionally refuses initiation; do not enable it as a feature switch.
- Cashfree recurring billing depends on merchant approval and provider-side
  mandate lifecycle support. This application does not provide an in-app
  Cashfree mandate cancellation flow; users must cancel through Cashfree or
  their bank/payment app and verify future debits have stopped.
- Refund requests are administrator-only. PayU refund notifications update
  the dashboard when they arrive and match the stored refund token, payment,
  request ID and amount. If no valid notification arrives, the refund remains
  pending and must be checked in PayU before an administrator records its
  outcome; an accepted request is not treated as a settled refund.
- Cashfree mandate references may exist on user records without a separate
  charge-by-charge payment ledger. The dashboard shows mandate status and
  historical payment rows, but those records are not a complete invoice ledger.
- No invoice generation existed in the current implementation.
