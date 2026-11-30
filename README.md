# LinkUp — real-time messaging app

A WhatsApp-Web-style chat app: one-to-one and group chats, live delivery over Socket.IO, read receipts, typing indicators, presence, file sharing, and dark mode.

| Layer | Stack |
|---|---|
| Client | React 19 · Vite · TypeScript · Tailwind CSS 4 · TanStack Query · Zustand · socket.io-client |
| Server | Node.js · Express 5 · Socket.IO 4 · TypeScript · Zod validation |
| Data | MongoDB (Mongoose) · uploads on local disk (`server/uploads`) |
| Auth | JWT access tokens (revocable on logout) · bcrypt password hashing |

## Features

**Core:** sign up / login / logout with protected routes · profile with name and avatar · online/offline status and "last seen" · 1-to-1 chats · group chats (create, rename, photo, add/remove members, leave) · real-time messages with no refresh · history with infinite scroll upward · typing indicator ("Ali is typing…") · read receipts (✓ sent, ✓✓ delivered, blue ✓✓ seen) · unread badges · user search · images and files up to 5 MB · timestamps on every message.

**Extras:** emoji picker · edit and delete your own messages · reply to a message (click the quote to jump to it) · dark/light mode · browser notifications · optimistic sending · paste an image to attach it · unread count in the tab title · responsive layout (the list and the chat are separate screens on mobile).

---

## Run it locally

### Prerequisites

- **Node.js 22 or newer** (developed on Node 24)
- **MongoDB 6 or newer**, running locally on `mongodb://127.0.0.1:27017`, or a MongoDB Atlas connection string

### 1. Install dependencies

```powershell
npm run install:all
```

### 2. Configure the server

```powershell
Copy-Item server/.env.example server/.env
```

Then open `server/.env` and set `JWT_SECRET` to a long random string. This command generates one:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 3. Seed test data (optional)

```powershell
npm run seed
```

This **deletes all users, chats and messages** in the configured database, then creates three users and some sample chats:

| Name | Email | Password |
|---|---|---|
| Ali Khan | `ali@example.com` | `Password123!` |
| Sara Ahmed | `sara@example.com` | `Password123!` |
| Omar Farooq | `omar@example.com` | `Password123!` |

The seed creates a long Ali ↔ Sara chat (enough to test infinite scroll), an Ali ↔ Omar chat, and a "Weekend Plans" group with Ali as admin.

### 4. Start both servers

```powershell
npm run dev
```

- Client: http://localhost:5173
- API and Socket.IO: http://localhost:5000

In development the browser only talks to Vite. Vite proxies `/api`, `/uploads` and `/socket.io` to Express, so there are no CORS issues.

> **Testing two users at once:** the login token is stored in `localStorage`, which every tab of one browser profile shares. Log in as a second user from a private/incognito window or a different browser.

### Other scripts

| Command | What it does |
|---|---|
| `npm run build` | Type-checks and builds the server (`server/dist`) and client (`client/dist`) |
| `npm run typecheck` | Type-checks both projects |
| `npm start --prefix server` | Runs the compiled server (after `build`) |

---

## Environment variables

### `server/.env`

| Variable | Required | Default | Description |
|---|---|---|---|
| `MONGODB_URI` | ✅ | — | MongoDB connection string, e.g. `mongodb://127.0.0.1:27017/chat-app` |
| `JWT_SECRET` | ✅ | — | Secret used to sign JWTs. **At least 32 characters.** |
| `JWT_EXPIRES_IN` | | `7d` | Token lifetime (`15m`, `12h`, `7d`, …) |
| `PORT` | | `5000` | API / Socket.IO port |
| `CLIENT_ORIGIN` | | `http://localhost:5173` | Allowed browser origin(s) for CORS and Socket.IO, comma-separated |
| `MAX_FILE_SIZE_MB` | | `5` | Upload size limit |
| `NODE_ENV` | | `development` | `development` / `production` / `test` |

The server checks these at startup and exits with a clear message if any are missing or invalid.

### `client/.env` (optional)

| Variable | Default | Description |
|---|---|---|
| `VITE_API_PROXY_TARGET` | `http://localhost:5000` | Where the Vite dev server forwards API, upload and socket traffic |

---

## Project structure

```
chat-app/
├── client/                      React + Vite + Tailwind
│   └── src/
│       ├── api/                 axios instance (Bearer token, 401 handling) + typed endpoints
│       ├── components/
│       │   ├── chat/            ChatWindow, ChatHeader, MessageList, MessageBubble, MessageInput, ReadReceipt
│       │   ├── sidebar/         Sidebar, ConversationItem, profile / new-group modals
│       │   ├── group/           InfoPanel (group + contact info), UserPicker
│       │   └── common/          Avatar, Icons, Modal, ImagePicker, route guards
│       ├── hooks/               useRealtime (all socket events), useConversations, utilities
│       ├── lib/                 cache updates, socket, formatting, receipts, notifications, theme
│       ├── pages/               AuthPages (login/register), ChatPage
│       ├── store/               Zustand: auth, UI, presence + typing
│       └── types/
└── server/
    ├── src/
    │   ├── config/              env validation (zod), MongoDB connection, paths
    │   ├── models/              User, Conversation, Message, RevokedToken
    │   ├── validators/          zod schemas for every endpoint and socket payload
    │   ├── middleware/          auth (JWT), membership, rate limits, uploads (multer), error handler
    │   ├── controllers/         auth, user, conversation, message
    │   ├── routes/
    │   ├── services/            conversation + message logic shared by REST and sockets
    │   ├── socket/              Socket.IO setup and handlers, presence tracking, room helpers
    │   ├── utils/               sanitising, AppError, serialisers
    │   ├── seed.ts
    │   ├── app.ts               Express app
    │   └── server.ts            HTTP + Socket.IO bootstrap
    └── uploads/                 stored files (gitignored)
```

## Database schema

**User:** `name`, `email` (unique), `password` (bcrypt hash, `select: false`), `avatar`, `lastSeen`, timestamps.

**Conversation:** `type` (`direct` | `group`), `members[]` (`user`, `role`: admin/member, `joinedAt`, `lastReadAt`, `unreadCount`), `name`, `image`, `createdBy`, `directKey` (unique per user pair, so two people never get duplicate 1:1 chats), `lastMessage`, `lastMessageAt`.

**Message:** `conversation`, `sender`, `type` (`text` | `image` | `file` | `system`), `content`, `attachment` (`url`, `name`, `size`, `mimeType`), `replyTo`, `deliveredTo[]`, `seenBy[]` (`{ user, at }`), `editedAt`, `deletedAt`, timestamps. Indexed on `{ conversation, _id }` for cursor pagination.

**RevokedToken:** `jti`, `expiresAt` (TTL index). Lets logout invalidate a JWT before it expires.

---

## REST API

All routes are under `/api`. Except register and login, every route needs `Authorization: Bearer <token>`. Errors always have the shape `{ "message": string, "details"?: [...] }`.

| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/register` | `{ name, email, password }` → `{ token, user }` · rate-limited |
| `POST` | `/auth/login` | `{ email, password }` → `{ token, user }` · max 5 failed attempts per minute per IP + email |
| `POST` | `/auth/logout` | Revokes the current token and disconnects its sockets |
| `GET` | `/auth/me` | Current user |
| `GET` | `/users/search?q=` | Search by name or email (max 20 results, excludes you) |
| `GET` | `/users/:id` | Public profile plus online status |
| `PATCH` | `/users/me` | multipart: `name?`, `avatar?` (image) |
| `GET` | `/conversations` | Your chats with last message and unread count, most recent first |
| `POST` | `/conversations/direct` | `{ userId }`: returns the existing 1:1 chat or creates it |
| `POST` | `/conversations/group` | `{ name, memberIds[] }`: you become admin |
| `GET` | `/conversations/:id` | One conversation (members only) |
| `PATCH` | `/conversations/:id` | multipart: `name?`, `image?` (admins only) |
| `POST` | `/conversations/:id/members` | `{ userIds[] }` (admins only) |
| `DELETE` | `/conversations/:id/members/:userId` | Admin removes a member, or you remove yourself (leave) |
| `POST` | `/conversations/:id/read` | Mark everything as seen and reset unread |
| `GET` | `/conversations/:id/messages?before=&limit=` | Cursor pagination, newest page first → `{ messages, hasMore, nextCursor }` |
| `POST` | `/conversations/:id/messages` | JSON `{ content, replyTo?, clientId? }`, or multipart with `file` (≤ 5 MB) · max 30 per 10 s per user |
| `PATCH` | `/messages/:id` | `{ content }`: edit your own message |
| `DELETE` | `/messages/:id` | Delete your own message for everyone |
| `GET` | `/health` | Liveness check |

Uploaded files are served from `/uploads/<random-uuid>.<ext>`.

## Socket.IO events

Connect with `io({ auth: { token } })`. The server verifies the JWT during the handshake, then joins the socket to `user:<yourId>` and to `conv:<id>` for every conversation you belong to.

**Client → server**

| Event | Payload | Effect |
|---|---|---|
| `typing:start` / `typing:stop` | `{ conversationId }` | Relayed to the other members (ignored if you're not a member) |
| `message:delivered` | `{ conversationId, messageId }` | Marks messages up to that one as delivered to you |
| `conversation:read` | `{ conversationId }` | Marks everything as seen and resets your unread count |

**Server → client**

| Event | Payload | When |
|---|---|---|
| `message:new` | `{ message, clientId }` | A message (or a system notice) was posted |
| `message:updated` | `{ message }` | A message was edited or deleted |
| `message:status` | `{ conversationId, userId, kind: 'delivered' \| 'seen', upTo }` | `userId` has received/seen every message up to `upTo` |
| `typing` | `{ conversationId, user: { _id, name }, isTyping }` | Someone started/stopped typing |
| `presence:update` | `{ userId, isOnline, lastSeen }` | Someone came online or went offline |
| `conversation:new` | conversation | You were added to a chat |
| `conversation:updated` | conversation | Name, photo or members changed |
| `conversation:read` | `{ conversationId }` | You read a chat in another tab |
| `conversation:removed` | `{ conversationId, name, reason }` | You left or were removed from a group |

Sending messages goes through REST, not the socket, so that validation, rate limiting and file uploads all share one path. The server then broadcasts `message:new`.

---

## Security

- Passwords are hashed with bcrypt (12 rounds). The hash is never selected by default and is stripped from every JSON response.
- The JWT is verified on every REST request and on the Socket.IO handshake. Logout revokes the token (`jti` blocklist with a TTL) and closes its sockets.
- Every conversation route checks membership first, and non-members get `404`. Socket handlers check membership too.
- Rate limits cover login (brute-force protection), register, sending/editing messages, and a per-socket event cap.
- Every endpoint and socket payload is validated with zod. A central error handler turns bad input into `400`s, so the server doesn't crash on malformed JSON, invalid ids or oversized files.
- **XSS:** all HTML is stripped from message text, names and file names on the server (`sanitize-html`), and React renders all user content as plain text.
- **Uploads:** an allow-list of image and document types. SVG and HTML are rejected because they can carry scripts. Files are stored under random UUID names with an extension chosen by the server. Non-image files are served with `Content-Disposition: attachment`.
- `helmet` security headers, CORS restricted to the client origin, and a 100 KB JSON body limit.

### Known trade-offs

- **Token in `localStorage`:** simple and works with the socket handshake, but readable by any script that manages to run on the page. An httpOnly cookie is the stricter alternative.
- **File URLs:** anyone who has a file's URL can open it. The UUID makes URLs unguessable, but they aren't access-checked per request.
- **Presence is kept in memory**, so it's correct for a single server process. To run several instances, add the Socket.IO Redis adapter and keep presence in Redis.

---

## How to test each stage

Use two browsers (or a normal and a private window) logged in as different seed users.

1. **Auth:** register a new account; log out and back in; open `/` while logged out (it redirects to `/login`); try a wrong password 6 times (the 6th attempt gets "Too many login attempts").
2. **1-to-1 chat:** search for "omar" in the sidebar and click him to open a chat; send messages; reload the page (history persists); in Ali ↔ Sara, scroll up to load older messages.
3. **Real-time:** with Ali and Sara side by side: messages appear instantly; start typing to see "typing…"; ticks go ✓ → ✓✓ (Sara's tab open) → blue ✓✓ (Sara opens the chat); unread badges count up in the list; close Sara's tab and Ali sees "last seen today at …".
4. **Groups:** create a group with the user-plus icon; click the group header for the info panel; rename it, change the photo, add and remove members (admins only); the removed person's chat disappears; leave the group.
5. **Files:** paperclip → choose an image (shown inline) or a PDF (download card); add a caption; try a file over 5 MB or an `.svg` (rejected with an error toast); paste an image from the clipboard.
6. **Extras:** emoji button; hover a bubble (or long-press on mobile) to reply, edit or delete; sun/moon icon for dark mode; bell icon for browser notifications, then get a message while the tab is hidden.
