import express from 'express';
import cors from 'cors';
import providersRouter from './routes/providers.js';
import conversationsRouter from './routes/conversations.js';
import chatRouter from './routes/chat.js';

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);

app.use(cors());
app.use(express.json());

// API routes
app.use('/api/providers', providersRouter);
app.use('/api/conversations', conversationsRouter);
app.use('/api/chat', chatRouter);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

export default app;
