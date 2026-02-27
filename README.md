# Chat UI

A simple, self-hosted chat interface for any OpenAI-compatible model provider. No frills, no agent frameworks, no prompt engineering magic — just a clean UI to talk to your models.

This project exists because sometimes you just need a straightforward chat interface that connects to Groq, Ollama, OpenAI, or any provider that speaks the OpenAI API format. That's it.

## Features

- **Any OpenAI-compatible provider** — Add any provider by URL and API key (Groq, OpenAI, Ollama, vLLM, LM Studio, etc.)
- **Model management** — Sync available models from providers, toggle which ones appear in the chat dropdown, add custom model IDs
- **Streaming responses** — Real-time token streaming with smooth 60fps rendering
- **Thinking/reasoning display** — Shows `<think>` blocks and `reasoning_content` from models that support it (DeepSeek, QwQ, etc.)
- **Token stats** — Tokens/sec, prompt tokens, completion tokens, and duration shown per response
- **Chat history** — All conversations stored in SQLite, persisted across restarts
- **Provider pages** — Full CRUD for providers at `/providers`, model management at `/providers/:id/models`
- **Remembers your last selection** — Last used provider and model saved to localStorage

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | React, TypeScript, TailwindCSS v4, Vite |
| Backend | Node.js, Express, SQLite (better-sqlite3) |
| Streaming | Server-Sent Events (SSE) |

## Getting Started

```bash
# Install dependencies
npm install

# Run dev server (frontend + backend)
npm run dev
```

This starts:
- **Frontend** at `http://localhost:5173`
- **Backend API** at `http://localhost:3001`

### First Run

1. Open `http://localhost:5173`
2. Click the **⚙ settings icon** → navigates to `/providers`
3. Add a provider (e.g., Groq with `https://api.groq.com/openai/v1` and your API key)
4. Click **Models** → **Sync Models** to fetch available models
5. Go back to chat, click **+ New Chat**, and start talking

## Project Structure

```
chat-ui/
├── src/                    # Frontend (React + TypeScript)
│   ├── App.tsx             # Root component with routing
│   ├── api.ts              # API client + localStorage helpers
│   ├── index.css           # Design system (TailwindCSS theme)
│   ├── main.tsx            # Entry point with BrowserRouter
│   └── components/
│       ├── ChatView.tsx    # Chat interface with streaming
│       ├── Sidebar.tsx     # Conversation list
│       ├── ProvidersPage.tsx   # Provider management (/providers)
│       └── ModelsPage.tsx  # Model management (/providers/:id/models)
├── server/                 # Backend (Express + SQLite)
│   ├── index.ts            # Server entry point
│   ├── db.ts               # SQLite schema + connection
│   └── routes/
│       ├── chat.ts         # SSE streaming chat endpoint
│       ├── conversations.ts # Conversation CRUD
│       └── providers.ts    # Provider + cached model CRUD
└── package.json
```

## Routes

| Path | Description |
|------|-------------|
| `/chat` | Empty state — select or create a conversation |
| `/chat/:id` | Active conversation |
| `/providers` | Manage providers (add, edit, delete) |
| `/providers/:id/models` | Manage cached models for a provider |

## Why This Exists

There are plenty of chat UIs out there chasing the AI agent race with tool calling, RAG pipelines, multi-agent orchestration, and everything else. This isn't that.

This is a simple chat UI. It connects to your model provider, streams the response, shows you the tokens/sec, and saves the history. That's the entire feature set, and it's complete.

## License

MIT
