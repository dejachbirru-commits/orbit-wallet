# ORBIT phone OTP — AfroMessage setup

ORBIT uses Supabase Auth to generate and verify the OTP. AfroMessage is the SMS transport that delivers the Supabase-generated code. This keeps code verification inside Supabase Auth.

## 1. AfroMessage account
1. Open https://www.afromessage.com/ and create an account.
2. Verify the account and generate an API token in the dashboard.
3. Request/verify an ORBIT sender name. The API documentation says sender names must be verified for normal use.
4. Copy the account's Identifier ID if your account uses multiple identifiers. It is optional when the default identifier is sufficient.
5. Ensure the account has SMS balance/credits.

## 2. Set Supabase Edge Function secrets
In the ORBIT Supabase project, open Edge Functions → Secrets and add:
- `AFROMESSAGE_TOKEN`: private AfroMessage API token
- `AFROMESSAGE_SENDER`: approved sender name
- `AFROMESSAGE_IDENTIFIER_ID`: optional Identifier ID
- `SEND_SMS_HOOK_SECRET`: the exact Standard Webhooks secret configured for the Supabase Auth hook, format `v1,whsec_<base64-secret>`

Never put API tokens or hook secrets in GitHub, frontend code, or chat.

## 3. Deploy the Edge Function
From the repository root, with Supabase CLI linked to project `yreldfrbqpocgymszoif`:
```sh
supabase secrets set AFROMESSAGE_TOKEN='...' AFROMESSAGE_SENDER='...' AFROMESSAGE_IDENTIFIER_ID='...' SEND_SMS_HOOK_SECRET='v1,whsec_...'
supabase functions deploy orbit-send-sms --no-verify-jwt
```
Omit `AFROMESSAGE_IDENTIFIER_ID` if it is not needed.

## 4. Configure Supabase Auth
In Supabase Dashboard:
1. Authentication → Hooks → Send SMS.
2. Choose HTTP Hook.
3. Endpoint: `https://yreldfrbqpocgymszoif.supabase.co/functions/v1/orbit-send-sms`
4. Set the hook secret to the exact same `SEND_SMS_HOOK_SECRET`.
5. Save and enable the hook.
6. Authentication → Providers → Phone: enable phone authentication and keep automatic phone confirmation disabled.

## 5. Test
Use ORBIT Phone address with a number you control. Request a code, check the AfroMessage delivery status, then enter the code in ORBIT. Supabase must confirm the phone before ORBIT marks it verified.

## Implementation notes
- The Edge Function verifies Supabase's signed Standard Webhooks request.
- It forwards Supabase's OTP through AfroMessage `POST https://api.afromessage.com/api/send` using Bearer authentication and JSON `sender`, `to`, `message`, and optional `from`.
- It checks the provider's `acknowledge === "success"` response before returning success to Supabase.
- The API token is server-side only; never embed it in the Android app or web frontend.
- This verifies phone ownership for ORBIT login/phone address. It does not itself connect Telebirr, other banks, or external payment rails.
- Provider account verification, sender approval, SMS balance, Supabase secrets, Edge Function deployment, and Auth hook activation remain required before real SMS delivery.
