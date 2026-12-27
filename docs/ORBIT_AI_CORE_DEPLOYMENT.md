# ORBIT AI Core deployment

The authenticated advisory endpoint is deployed as Supabase Edge Function `orbit-ai-assistant`.

## Required server-side secret

Set `OPENAI_API_KEY` in Supabase Edge Function secrets. Never place it in Vite environment variables, the Android app, GitHub, or client code. Optional: set `OPENAI_MODEL` to a model enabled for the API project; the default is `gpt-6.3-astra`.

The OpenAI API is billed separately from a ChatGPT subscription. Check the API project's billing and usage limits before enabling the endpoint.

## Client call

Use the authenticated Supabase client:

```js
const { data, error } = await supabase.functions.invoke("orbit-ai-assistant", {
  body: { message: "Explain how ORBIT's double-entry ledger works." }
});
```

The function requires a valid Supabase user session. It accepts only a text message (up to 4,000 characters). It does not fetch financial records, expose service-role credentials, expose tools to the model, or execute ORBIT transactions. A missing `OPENAI_API_KEY` fails closed with HTTP 503.

## Security boundary

This is an advisory-only first phase. The AI service has no database service-role client and no transaction tools. All transfers, approvals, conversions, issuance, and settlements must remain in ORBIT's existing separately authenticated and independently verified workflows.

Before wider release, add per-user rate limiting, usage accounting, privacy/retention controls, and automated abuse tests. Review allowed origins if the app's production domain changes.
