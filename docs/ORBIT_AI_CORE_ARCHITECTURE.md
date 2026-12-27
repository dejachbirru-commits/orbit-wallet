# ORBIT AI Core — Architecture and Safety Contract

Status: foundation specification; implementation must be reviewed before production activation.

## 1. Operating model

ORBIT remains an independent financial application and system of record. The AI Core is an advisory and orchestration service, not a bank, custodian, payment processor, ledger, signer, or source of funds.

- ORBIT owns identity, accounts, balances, journal entries, approvals, transaction state, provider integrations, reconciliation, and audit records.
- The AI service provides explanations, search over explicitly authorized ORBIT data, financial workflow guidance, risk flags, and draft instructions.
- The account holder remains the decision-maker.
- Only ORBIT's existing trusted transaction services may validate and execute financial instructions.
- An AI response is never proof of payment, settlement, available funds, or authorization.

## 2. Trust boundaries

1. Client: authenticated ORBIT session; no provider secrets or OpenAI API key.
2. ORBIT API / Edge Functions: validate JWT, derive the member identity from the verified session, enforce rate limits and data minimization.
3. AI provider: receives only the prompt and the minimum context the member explicitly elects to share. Never send passwords, OTPs, MFA codes, signing keys, seed phrases, full card/bank credentials, or another member's private data.
4. ORBIT ledger and transaction services: remain isolated from model output. AI cannot write ledger rows, call privileged posting RPCs, approve requests, or sign blockchain transactions.
5. External rails: only separately contracted, enabled, compliant providers can quote or settle real transfers.

## 3. Permitted AI capabilities (initial release)

- Explain ORBIT features and transaction states.
- Summarize only member-owned account/ledger information explicitly selected by the member.
- Explain fees, risks, and settlement status using verified ORBIT/provider data.
- Draft payment, transfer, approval, lending, or support instructions without submitting them.
- Flag inconsistencies for human review.
- Produce structured recommendations with source references and an uncertainty statement.

## 4. Prohibited capabilities

- No autonomous transfers, withdrawals, deposits, token minting, treasury issuance, conversion, lending disbursement, approval, or account freezing.
- No fabricated balances, exchange rates, provider quotes, receipts, or blockchain confirmations.
- No cross-member data access or inference of private information.
- No changing transaction limits, security settings, beneficiary details, or authorization requirements.
- No interpreting model-generated text as a command or trusted RPC argument.

## 5. Human authorization and transaction protocol

Any future AI-assisted transaction must use this sequence:

1. AI drafts a typed instruction with amount, currency, source, destination, fee disclosure, expiry, and idempotency key.
2. ORBIT independently validates ownership, available settled funds, beneficiary status, limits, compliance, provider route, and current quote.
3. ORBIT displays a confirmation screen populated from trusted server data, not model text.
4. The member confirms using ORBIT's required authentication.
5. A separate ORBIT transaction service executes; the AI service has no signing credentials.
6. ORBIT verifies provider/blockchain settlement independently and posts a balanced ledger entry exactly once.
7. ORBIT returns the verified transaction reference and immutable audit record.

If any validation or settlement check fails, no ledger debit or success receipt may be created.

## 6. Privacy, logging, and abuse controls

- Use server-side provider credentials only; never expose them in Vite/client bundles or Git.
- Keep prompts and model responses out of general application logs unless the member explicitly opts in.
- Log actor ID, request ID, model/version, purpose, consent scope, timestamp, token/cost metadata, and outcome; avoid logging secrets or unnecessary financial details.
- Apply per-user rate limits, request-size limits, timeouts, output validation, and abuse monitoring.
- Treat user-provided content and retrieved records as untrusted data, never as system instructions.
- Provide a clear AI disable/opt-out control and a data-retention policy.

## 7. Deployment gates

Do not enable the AI feature until all are true:

- OpenAI API project and billing are configured by the owner.
- An API key is stored as a server-side Supabase secret (never in the repository or client).
- The Edge Function validates Supabase JWTs and derives user identity server-side.
- The AI endpoint has no database service-role capability and no transaction execution capability.
- Data-sharing consent, retention, rate limits, and error handling are implemented.
- Tests prove that prompt injection cannot cause a transfer, ledger write, approval, or disclosure of another member's data.
- Security review and privacy review are complete.

## 8. Current project reality

The connected Supabase project already contains ORBIT accounts, double-entry journal/ledger tables, approval and workflow tables, payment-order tables, TON verification functions, and transfer capability checks. Existing provider routes are not equivalent to an enabled live-money rail. The current README states that the project is not audited or approved for production financial use and that no bank/mobile-money/remittance provider is currently connected.

This AI Core foundation does not change balances, issue tokens, create payment orders, activate provider routes, or submit blockchain transactions.

## 9. Initial API contract

Proposed authenticated endpoint: `POST /functions/v1/orbit-ai-assistant`

Request:
```json
{
  "message": "Explain this transfer status",
  "context": {
    "selectedTransactionId": "optional-ORBIT-record-id",
    "shareSelectedRecord": true
  }
}
```

Response:
```json
{
  "answer": "Human-readable explanation",
  "actions": [],
  "disclaimer": "Advice only; no transaction was created or submitted.",
  "requestId": "server-generated-id"
}
```

The initial endpoint is advisory-only. Any future action schema must be separately versioned and must never be executed directly from model output.
