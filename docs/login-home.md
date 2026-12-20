# Login and Home

The Login form sends User Id and Password to `POST /api/auth/login`. Only User Id is passed to the Oracle procedure `is_security.fsp_sms_user_profile_gk` as `puser_id`; its output is `presult_set_cur OUT SYS_REFCURSOR`.

The API decrypts the stored Oracle password via its configured legacy authentication service and compares it against the entered password. Login requires an active, open, matching user profile and a successful password comparison. The service token and password decryption remain within the API.

After verified HTTP 200, Angular opens Home or the known originally requested workspace route. Home provides Authorization logs and API connection navigation. Refresh checks `GET /api/auth/session`. Sign out calls `POST /api/auth/logout`. The server maintains an HttpOnly session cookie; Angular does not persist passwords or authentication markers.

The API requires `X-ICare-Request: 1` for login/logout. AuthService supplies this automatically. The existing `/api/**` development proxy handles these routes too. Run `npm ci` on first setup, then `npm start` to launch Angular and ICare.Api together. Production requires HTTPS and the server's Oracle settings.

The API's branch, function-list and authorization-log controllers require a password-verified session in every environment. `/api/health` is anonymous.
