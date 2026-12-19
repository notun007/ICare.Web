# Login and Home

The Login form sends User Id and Password to `POST /api/auth/login`. Only User Id is passed to the Oracle procedure `is_security.fsp_sms_user_profile_gk` as `puser_id`; its output is `presult_set_cur OUT SYS_REFCURSOR`.

**Current stage: Development profile login.** With Login:AllowProfileLookupLogin=true in the API appsettings.Development.json, an active, open matching profile produces a profile-preview session and opens Home. The Password field is required but is not verified in this mode. The workspace labels the session Profile preview. This mode is rejected outside Development; real password verification remains pending for Production. Demo/demo123 and the old sessionStorage marker are not accepted.

After verified HTTP 200, Angular opens Home or the known originally requested workspace route. Home provides Authorization logs and API connection navigation. Refresh checks `GET /api/auth/session`. Sign out calls `POST /api/auth/logout`. The server maintains an HttpOnly session cookie; Angular does not persist passwords or authentication markers.

The API requires `X-ICare-Request: 1` for login/logout. AuthService supplies this automatically. The existing `/api/**` development proxy handles these routes too. Run `npm start` to serve Angular and run the updated ICare.Api separately. Production requires HTTPS and the server's Oracle settings.

The API's branch, function-list and authorization-log controllers now require an authenticated session. `/api/health` is anonymous. Development profile-preview sessions can access these routes while the mode is enabled. Production requires password-verified sessions.
