# ORBIT phone OTP — 251SMS setup

This integration sends Supabase Auth phone OTPs through 251SMS. It does not enable external wallet payments or mobile-money payouts.

## 1. Provider prerequisites
1. Create an organization account at https://251sms.com/.
2. Complete provider onboarding and register an approved ORBIT sender ID. Ethiopia requires an approved alphanumeric sender ID for A2P traffic.
3. Obtain an API key and ensure the account has SMS credits.
4. Confirm with 251SMS that the account and sender ID are approved for transactional OTP traffic.

## 2. Set Edge Function secrets
In the Supabase project for ORBIT, open Edge Functions / Secrets and add:
- `SMS251_API_KEY`: the private 251SMS API key
- `SMS251_SENDER_ID`: the exact approved sender ID
- `SEND_SMS_HOOK_SECRET`: a new Standard Webhooks secret in the format `v1,whsec_<base64-secret>`

Generate a hook secret in a trusted terminal with:
```sh
echo "v1,whsec_$(openssl rand -base64 32)"
```
Never put any of these secrets in GitHub, frontend code, or chat.

## 3. Deploy the function
From the repository root, with the Supabase CLI linked to the ORBIT project:
```sh
supabase functions deploy orbit-send-sms --no-verify-jwt
supabase secrets set SEND_SMS_HOOK_SECRET='v1,whsec_...' SMS251_API_KEY='...' SMS251_SENDER_ID='...'
```
Set secrets before testing. The function verifies Supabase's Standard Webhooks signature and does not log OTPs or API keys.

## 4. Enable the Supabase Auth hook
In Supabase Dashboard:
1. Authentication → Hooks → Send SMS.
2. Choose HTTP Hook.
3. Endpoint: `https://yreldfrbqpocgymszoif.supabase.co/functions/v1/orbit-send-sms`
4. Set the hook secret to the exact same `SEND_SMS_HOOK_SECRET`.
5. Save and enable the hook.

Also open Authentication → Providers → Phone and enable phone authentication. Keep automatic phone confirmation disabled so Supabase actually issues an OTP.

## 5. Test safely
Use the ORBIT Phone address screen and request a code for a phone number you control. Confirm provider delivery status, then enter the OTP in ORBIT. Do not use a real customer number without consent. Do not mark the address verified until Supabase confirms it.

## Important
- The 251SMS API request shape is based on the provider's published example: POST `/api/v3/sms/send`, Bearer API key, recipient, sender_id, type and message.
- Provider account approval, sender ID approval, credits, Supabase secrets, and dashboard hook activation are external prerequisites; a repository commit alone does not activate SMS.
- This verifies ownership of a phone number on the ORBIT Supabase Auth user. It does not by itself create phone-based recipient lookup, Telebirr integration, bank connectivity, or external payouts.
