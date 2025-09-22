import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import { parse } from 'csv-parse';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { ChromaClient, AdminClient } from 'chromadb';
import pino from 'pino';

const logger = pino({ transport: { target: 'pino-pretty' } });

const app = express();
app.use(express.json({ limit: '2mb' }));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
const upload = multer({ dest: uploadsDir });

const PORT = process.env.PORT || 3001;
const CHROMA_URL = process.env.CHROMA_URL || 'http://localhost:8000';
const CHROMA_TENANT = process.env.CHROMA_TENANT || 'default_tenant';
const CHROMA_DATABASE = process.env.CHROMA_DATABASE || 'default_database';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-004';
const GENERATIVE_MODEL = process.env.GENERATIVE_MODEL || 'gemini-2.5-pro';

if (!GEMINI_API_KEY) {
  logger.error('GEMINI_API_KEY is not set.');
  process.exit(1);
}

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
const embeddingModel = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });

const chroma = new ChromaClient({ path: CHROMA_URL, tenant: CHROMA_TENANT, database: CHROMA_DATABASE });
const chromaAdmin = new AdminClient({ path: CHROMA_URL });
async function ensureChromaTenantAndDatabase() {
  try {
    // Try to get tenant; if missing, create
    try {
      await chromaAdmin.getTenant({ name: CHROMA_TENANT });
    } catch (e) {
      if (e?.name === 'ChromaNotFoundError' || /not found/i.test(e?.message || '')) {
        await chromaAdmin.createTenant({ name: CHROMA_TENANT });
      } else {
        logger.error(e, 'Failed to get Chroma tenant');
        throw e;
      }
    }
    // Try to get database; if missing, create
    try {
      await chromaAdmin.getDatabase({ name: CHROMA_DATABASE, tenantName: CHROMA_TENANT });
    } catch (e) {
      if (e?.name === 'ChromaNotFoundError' || /not found/i.test(e?.message || '')) {
        await chromaAdmin.createDatabase({ name: CHROMA_DATABASE, tenantName: CHROMA_TENANT });
      } else {
        logger.error(e, 'Failed to get Chroma database');
        throw e;
      }
    }
    // Ensure ChromaClient uses the resolved tenant/database
    await chroma.init();
    logger.info('Chroma tenant/database ensured');
  } catch (e) {
    logger.error(e, 'Failed to ensure Chroma tenant/database');
    throw e;
  }
}
const COLLECTION_NAME = 'csv_chunks';

async function getOrCreateCollection() {
  try {
    await ensureChromaTenantAndDatabase();
    const collection = await chroma.getOrCreateCollection({ name: COLLECTION_NAME });
    console.log('Collection created or retrieved:', collection);
    return collection;
  } catch (e) {
    logger.error(e, 'Failed to get or create Chroma collection');
    throw e;
  }
}

function chunkText(text, chunkSize, overlap) {
  const chunks = [];
  let start = 0;
  const len = text.length;
  while (start < len) {
    const end = Math.min(start + chunkSize, len);
    const chunk = text.slice(start, end);
    chunks.push(chunk);
    console.log('Chunk pushed:', chunk, 'start:', start, 'end:', end);
    if (end === len) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

async function embedTexts(texts) {
  const vectors = [];
  let i = 0;
  for (const t of texts) {
    const result = await embeddingModel.embedContent(t);
    // google-generative-ai returns { embedding: { values: number[] } }
    let vec = undefined;
    if (Array.isArray(result?.embedding)) {
      vec = result.embedding;
    } else if (Array.isArray(result?.data?.[0]?.embedding)) {
      vec = result.data[0].embedding;
    } else if (Array.isArray(result?.output?.embedding)) {
      vec = result.output.embedding;
    } else if (Array.isArray(result?.embedding?.values)) {
      vec = result.embedding.values;
    }
    console.log("Processing chunk", i, "of", texts.length);
    i++;
    if (!vec) throw new Error('Failed to get embedding');
    vectors.push(vec);
  }
  return vectors;
}

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/upload', upload.single('file'), async (req, res) => {
  const filePath = req.file?.path;
  const { chunkSize = 800, overlap = 100 } = req.body;
  if (!filePath) return res.status(400).json({ error: 'No file uploaded' });

  try {
    const rows = [];
    await new Promise((resolve, reject) => {
      fs.createReadStream(filePath)
        .pipe(parse({ columns: true }))
        .on('data', (row) => rows.push(row))
        .on('end', resolve)
        .on('error', reject);
    });

    const text = rows.map((r) => Object.values(r).join(' | ')).join('\n');
    const chunks = chunkText(text, Number(chunkSize), Number(overlap));
    console.log('Chunks created:', chunks);
    const vectors = await embedTexts(chunks);
    console.log('Vectors created count:', vectors.length);
    const collection = await getOrCreateCollection();
    console.log('Collection created or retrieved:', collection);
    const timestamp = Date.now();
    const ids = chunks.map((_, i) => `csv_${timestamp}_${i}`);
    const metadatas = chunks.map((c, i) => ({ index: i }));
    const minLen = Math.min(ids.length, vectors.length, metadatas.length, chunks.length);
    if (minLen !== ids.length || minLen !== vectors.length || minLen !== metadatas.length || minLen !== chunks.length) {
      logger.warn({ ids: ids.length, embeddings: vectors.length, metadatas: metadatas.length, documents: chunks.length }, 'Length mismatch detected; trimming to minLen');
    }
    await collection.add({
      ids: ids.slice(0, minLen),
      embeddings: vectors.slice(0, minLen),
      metadatas: metadatas.slice(0, minLen),
      documents: chunks.slice(0, minLen),
    });
    console.log('Collection added:', ids);
    fs.unlink(filePath, () => {});
    res.json({ ok: true, chunks: chunks.length });
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'Failed to process CSV' });
  }
});

app.post('/api/chat', async (req, res) => {
  const { message, topK = 4 } = req.body;
  if (!message) return res.status(400).json({ error: 'message required' });

  try {
    const collection = await getOrCreateCollection();
    const [queryEmbedding] = await embedTexts([message]);
    const results = await collection.query({ queryEmbeddings: [queryEmbedding], nResults: topK });

    const contextDocs = (results?.documents?.[0] || []).join('\n---\n');

    const prompt = `You are a helpful assistant. Use the context to answer.\n\nContext:\n${contextDocs}\n\nQuestion: ${message}\n\nAnswer:`;

    const model = genAI.getGenerativeModel({ model: GENERATIVE_MODEL });
    const response = await model.generateContent(prompt);
    const textOut = response.response.text();

    res.json({ answer: textOut, sources: results?.ids?.[0] || [] });
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'Chat failed' });
  }
});

app.listen(PORT, () => {
  logger.info(`Server listening on http://localhost:${PORT}`);
  ensureChromaTenantAndDatabase();
});
