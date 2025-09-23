import React, { useMemo, useState } from 'react';
import { Box, Container, Tab, Tabs, Typography, Paper, TextField, Button, Stack, Divider } from '@mui/material';

function a11yProps(index) {
  return {
    id: `tab-${index}`,
    'aria-controls': `tabpanel-${index}`,
  };
}

function TabPanel(props) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`tabpanel-${index}`}
      aria-labelledby={`tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box sx={{ py: 3 }}>
          {children}
        </Box>
      )}
    </div>
  );
}

function UploadTab() {
  const [file, setFile] = useState(null);
  const [chunkSize, setChunkSize] = useState(800);
  const [overlap, setOverlap] = useState(100);
  const [status, setStatus] = useState('');

  const canUpload = useMemo(() => !!file, [file]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setStatus('Uploading...');
    const form = new FormData();
    form.append('file', file);
    form.append('chunkSize', String(chunkSize));
    form.append('overlap', String(overlap));

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setStatus(`Indexed ${data.chunks} chunks.`);
    } catch (err) {
      setStatus(err.message);
    }
  };

  return (
    <Paper sx={{ p: 3, borderRadius: 3 }}>
      <Stack component="form" spacing={2} onSubmit={onSubmit}>
        <Typography variant="h6">Upload CSV and Index</Typography>
        <input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <Stack direction="row" spacing={2}>
          <TextField label="Chunk Size" type="number" value={chunkSize} onChange={(e) => setChunkSize(Number(e.target.value))} />
          <TextField label="Overlap" type="number" value={overlap} onChange={(e) => setOverlap(Number(e.target.value))} />
        </Stack>
        <Button variant="contained" type="submit" disabled={!canUpload}>Upload</Button>
        {status && <Typography color="text.secondary">{status}</Typography>}
      </Stack>
    </Paper>
  );
}

function ChatTab() {
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);

  const onAsk = async (e) => {
    e.preventDefault();
    setLoading(true);
    setAnswer('');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chat failed');
      setAnswer(data.answer);
    } catch (err) {
      setAnswer(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Paper sx={{ p: 3, borderRadius: 3 }}>
      <Stack component="form" spacing={2} onSubmit={onAsk}>
        <Typography variant="h6">Chat with Gemini + RAG</Typography>
        <TextField label="Your question" value={message} onChange={(e) => setMessage(e.target.value)} fullWidth multiline minRows={2} />
        <Button variant="contained" type="submit" disabled={!message || loading}>{loading ? 'Asking...' : 'Ask'}</Button>
        <Divider />
        {answer && (
          <Box>
            <Typography variant="subtitle2" color="text.secondary">Answer</Typography>
            <Typography sx={{ whiteSpace: 'pre-wrap' }}>{answer}</Typography>
          </Box>
        )}
      </Stack>
    </Paper>
  );
}

export default function App() {
  const [tab, setTab] = useState(0);

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Typography variant="h4" className="gradient-text" sx={{ mb: 2, fontWeight: 700 }}>RAG with Gemini + Chroma</Typography>
      <Paper sx={{ borderRadius: 3 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} aria-label="tabs" centered>
          <Tab label="Upload CSV" {...a11yProps(0)} />
          <Tab label="Chat" {...a11yProps(1)} />
        </Tabs>
        <Box sx={{ p: 3 }}>
          <TabPanel value={tab} index={0}>
            <UploadTab />
          </TabPanel>
          <TabPanel value={tab} index={1}>
            <ChatTab />
          </TabPanel>
        </Box>
      </Paper>
    </Container>
  );
}

