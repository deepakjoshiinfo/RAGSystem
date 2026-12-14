# Enterprise Multi-Tenant RAG Portal

A 100% local, privacy-first **Retrieval-Augmented Generation (RAG)** enterprise knowledge portal built with **.NET 9**, **Angular**, **Microsoft Kernel Memory**, **Qdrant**, and **Ollama**.

Users can upload internal documents into tenant-isolated collections and ask natural-language questions to receive grounded answers with source citations—with zero data leaving your local or on-premises infrastructure.

---

## Key Features

* **100% Local & Private AI:** Runs embeddings (`nomic-embed-text`) and LLM inference (`Llama 3.1`) locally via Ollama with zero external API keys or per-token cloud costs.
* **Strict Multi-Tenant Isolation:** Enforces tenant data boundaries via the `X-Tenant-Id` request header mapped to Qdrant metadata payload filters (`MemoryFilters.ByTag("tenant", tenantId)`).
* **Cascading Multi-Collection Fallback:** Queries tenant-private uploaded documents (`default` collection) first and automatically falls back to a shared reference knowledge base (`midjourneydb`) if no relevant match is found.
* **Source Citations:** Every generated response returns deduplicated source document references (`RelevantSources`).
* **Interactive Vector Visualization:** Inspect 768-dimensional document embeddings in 2D UMAP clusters and explore HNSW nearest-neighbor graphs via Qdrant's built-in dashboard.

---

## System Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                     Angular Frontend (Port 4200)                        │
│        • Document Upload   • Cited Chat UI   • X-Tenant-Id Header       │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ HTTP POST + X-Tenant-Id
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                  .NET 9 Minimal API Server (Port 5005)                  │
│   POST /api/documents/upload          POST /api/chat/ask                │
│                                                                         │
│   ┌─────────────────────────────────────────────────────────────────┐   │
│   │           Microsoft Kernel Memory (MemoryServerless)            │   │
│   │  • Chunking & Text Extraction   • SearchClientConfig (Top 3)    │   │
│   └───────────────┬─────────────────────────────────┬───────────────┘   │
└───────────────────┼─────────────────────────────────┼───────────────────┘
                    │                                 │
      768-dim Vectors & LLM                    HNSW Vector Search
                    │                                 │
                    ▼                                 ▼
┌───────────────────────────────────────┐ ┌───────────────────────────────┐
│     Ollama Inference (Port 11434)     │ │  Qdrant Vector DB (Port 6333) │
│  • nomic-embed-text (768 dimensions)  │ │  1. "default" (Tenant Filter) │
│  • Llama 3.1 (Grounded Generation)    │ │  2. "midjourneydb" (Fallback) │
└───────────────────────────────────────┘ └───────────────────────────────┘
```

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | Angular | Document ingestion UI, tenant selector, and cited chat interface |
| **Backend API** | .NET 9 (Minimal APIs) | Tenant header validation, upload endpoints, and cascading search routing |
| **RAG Orchestrator** | Microsoft Kernel Memory (`MemoryServerless`) | Document parsing, chunking, embedding pipeline, and retrieval |
| **Vector Database** | Qdrant (Docker) | HNSW similarity search, payload filtering, and 2D vector dashboard |
| **Local AI Runtime** | Ollama (`llama3.1`, `nomic-embed-text`) | Local 768-dimension text embeddings and grounded answer generation |

---

## Prerequisites

Make sure the following tools are installed on your machine:

* [.NET 9 SDK](https://dotnet.microsoft.com/download/dotnet/9.0)
* [Node.js (v18+)](https://nodejs.org/) & [Angular CLI](https://angular.dev/)
* [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for running Qdrant)
* [Ollama](https://ollama.com/)

---

## Getting Started

### 1. Start Qdrant Vector Database

Run Qdrant in Docker with persistent local storage:

```bash
docker run -d \
  --name qdrant \
  -p 6333:6333 \
  -p 6334:6334 \
  -v $(pwd)/qdrant_storage:/qdrant/storage:z \
  qdrant/qdrant
```

Verify Qdrant is running by opening the Web UI at `http://localhost:6333/dashboard`.

---

### 2. Pull Required Ollama Models

Download the embedding and chat models used by Kernel Memory:

```bash
ollama pull nomic-embed-text
ollama pull llama3.1
```

*(Optional — Performance Tuning)* Keep both models pinned in memory so Ollama does not unload `llama3.1` between embedding and generation steps:

```bash
# macOS (apply and restart the Ollama app)
launchctl setenv OLLAMA_MAX_LOADED_MODELS "2"
launchctl setenv OLLAMA_KEEP_ALIVE "24h"
```

---

### 3. Run the .NET 9 Backend API

Navigate to the API project directory, restore dependencies, and launch the server on port `5005`:

```bash
cd RagApiServer
dotnet restore
dotnet run --urls="http://localhost:5005"
```

#### Core Kernel Memory Configuration (`Program.cs`)

```csharp
var memory = new KernelMemoryBuilder()
    .WithOllamaTextGeneration(ollamaConfig)
    .WithOllamaTextEmbeddingGeneration(ollamaConfig)
    .WithQdrantMemoryDb("http://localhost:6333")
    .WithSimpleFileStorage("rag_files")
    .WithSearchClientConfig(new SearchClientConfig
    {
        MaxMatchesCount = 3,
        AnswerTokens = 512,
        EmptyAnswer = "INFO NOT FOUND"
    })
    .Build<MemoryServerless>();
```

---

### 4. Run the Angular Frontend

In a separate terminal, start the Angular client:

```bash
cd RagClientApp
npm install
ng serve
```

Open your browser at `http://localhost:4200`.

---

## API Reference

### Query Tenant Documents (`/api/chat/ask`)

Queries the tenant's isolated `default` collection first (`minRelevance: 0.65`) and cascades to `midjourneydb` if no relevant chunks are found.

**Request:**

```http
POST http://localhost:5005/api/chat/ask
Content-Type: application/json
X-Tenant-Id: tenant-acme

{
  "question": "What is our internal leave policy?"
}
```

**Response (`200 OK`):**

```json
{
  "answer": "Employees are entitled to 24 days of paid annual leave per calendar year.",
  "sources": [
    "HR-Policy-2026.pdf"
  ]
}
```

---

## Troubleshooting

* **`400 Bad Request` from Qdrant during `/api/chat/ask`:**
  Verify that any custom Qdrant collection (such as `midjourneydb`) uses **768 dimensions** (`Cosine` distance) to match `nomic-embed-text` and uses unnamed vectors expected by Kernel Memory:
  ```bash
  curl -s http://localhost:6333/collections/midjourneydb
  ```
* **Slow first-token response on local hardware:**
  Ensure `OLLAMA_MAX_LOADED_MODELS=2` is set so `nomic-embed-text` and `llama3.1` stay resident in unified memory/VRAM simultaneously, and keep `MaxMatchesCount` set to `3`.

---

## License

This project is open-source and available under the [MIT License](LICENSE).