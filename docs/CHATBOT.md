# Public website assistant

The browser posts to `/api/chat` on Next.js. That server route calls `/chat/stream`
on `simplead-chatbot-backend`, forwarding newline-delimited JSON as it arrives.
The main `lead-gen-backend` is not involved. Backend URLs, Gemini credentials and
the shared service key are never passed to the browser.

## Local setup

1. Install the standalone service dependencies using its README.
2. Set its Gemini configuration and build the glossary index.
3. Generate a shared key: `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
4. Set `CHATBOT_SERVICE_API_KEY` to that key in both repositories' `.env` files.
5. In this repository, set `CHATBOT_BACKEND_URL=http://127.0.0.1:8012`.
6. Start the chatbot service on port 8012, then start/restart Next.js with `npm run dev`.

Use the existing `.env` files in both repositories. This guide and the chatbot
backend README document the server-only variables. Preserve
existing environment values when adding chatbot configuration.

## Visibility and interaction

`PublicChatbot.js` explicitly allows the marketing pages and the features,
solutions and comparison route families. It unmounts for signed-in visitors and
all other routes, including dashboard, profile and admin pages. Add new public
routes to its allowlist deliberately. Sign-in and unmount cancel pending requests.

The custom robot is an inline SVG, with CSS motion respecting reduced-motion
preferences. The native dialog traps focus and supports Escape. Shift+Enter adds
a newline; Enter sends. Stop cancels the request. Reset clears the conversation.
Real streamed chunks are revealed with client-side typing pacing; reduced-motion
preferences show them immediately. Stop cancels both the network request and the
presentation. After each completed reply, three curated, topic-based questions
appear as one-click follow-ups, excluding questions already asked. Suggestions
do not require another model call and remain hidden for interrupted replies.
Messages stay in component memory and are not stored in browser storage. Recent
conversation turns are sent to the service and Gemini for answering. Message text
is rendered as plain React text, never executable HTML or Markdown.

## Deployment

Set `CHATBOT_BACKEND_URL` to the service's HTTPS origin, and configure the same
strong service key on both servers. Plain HTTP is accepted only for loopback
development. The URL may include a reverse-proxy path prefix. Redirects are refused.
Production requires `CHATBOT_PUBLIC_ORIGIN` to be the canonical HTTPS website
origin (for example, `https://simpleads.live` if that is the deployed site).
`next start` stops with a clear configuration error when it is missing or
invalid; serverless requests also reject missing/invalid production origin
configuration. Local `next dev` can leave this blank and uses the request origin.
Builds do not require production environment values.
Do not expose the Gemini key to Next.js or use `NEXT_PUBLIC_` for chatbot secrets.

The public proxy enforces same-origin JSON, 32 KiB actual request bytes, bounded
history, an upload deadline, a 55-second upstream deadline, and a response-size
cap. It forwards only the expected message fields. The backend enforces service
authentication, request limits, provider timeouts, output budgets, and concurrency.

Rate limits are **per process**, not distributed: 15 requests per client/minute,
120 requests total/minute, plus eight concurrent backend calls. The frontend
defaults to a shared client bucket. `CHATBOT_TRUSTED_IP_HEADER` is optional in
both environments; production startup logs a reminder when it is blank.
Configure `CHATBOT_TRUSTED_IP_HEADER` only
when the deployment proxy strips incoming values and sets a trustworthy client
address. Its HMAC identifier keeps raw IPs out of the chatbot service. Multiple
replicas require gateway/shared rate limiting and provider budget controls.

Disable buffering and response compression for `/api/chat` and `/chat/stream` in
your reverse proxy, and allow requests for at least 60 seconds. The service sets
`X-Accel-Buffering: no` and both routes disable caching. Keep the service private
at the network layer where possible. Existing direct `/chat` consumers must now
send `X-Chatbot-Key`; public API documentation is disabled and `/health` is minimal.

## Knowledge and guardrails

The supplied glossary is the knowledge source. The URL manifest is not full
website content, and current exact prices/entitlements are not supplied. Add only
approved public source content through the ingestion script. The assistant
declines common extraction requests before paid calls; trusted policy is kept in
Gemini's system instruction, separate from untrusted history and retrieved text.
It receives no environment, customer accounts, tools or filesystem access.
Actual configured keys are redacted across streamed chunk boundaries. Prompt
defenses reduce risk; they do not guarantee resistance to every adversarial prompt.

Backend regressions run offline with mocked provider output. Frontend tests,
screenshots and browser/visual acceptance are left to the project owner.
