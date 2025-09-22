# React RAG (Gemini + Chroma)

A React + Express app that lets you upload a CSV, chunk/index it into ChromaDB, and chat with a Gemini LLM using RAG. Chunk size and overlap are configurable.

## Prerequisites
- Node 18+
- Docker (for ChromaDB)

## Setup
1. Start ChromaDB:
```bash
docker compose up -d
```
2. Configure server env:
```bash
cp server/.env.example server/.env
# edit server/.env and set GEMINI_API_KEY
```
3. Install deps:
```bash
npm install
npm --prefix server install
npm --prefix client install
```

## Run (dev)
```bash
npm run dev
```
- Client: http://localhost:5173
- Server: http://localhost:3001
- ChromaDB: http://localhost:8000

## Build client
```bash
npm run build
```

## Notes
- Uses `google-generative-ai` for both embeddings and LLM.
- Uses `chroma-client` to connect to Chroma server.
- CSV rows are concatenated to a single text and chunked with adjustable size/overlap.

