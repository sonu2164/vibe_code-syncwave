const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

// Allow the Chrome extension to talk to this local server
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Rooms: each room has one "host" (laptop) and many "speakers" (phones)
const rooms = {};

// YouTube state storage: roomId -> { title, url, videoId, currentTime, duration, paused }
const youtubeState = {};
// YouTube commands queue: roomId -> { action, args }
const youtubeCommands = {};

app.use(express.json());
io.on('connection', (socket) => {
  console.log('connected:', socket.id);

  socket.on('create-room', (roomId) => {
    rooms[roomId] = { host: socket.id, speakers: [] };
    socket.join(roomId);
    socket.emit('room-created', roomId);
    console.log('room created:', roomId);
  });

  socket.on('join-room', (roomId) => {
    const room = rooms[roomId];
    if (!room) return socket.emit('error', 'Room not found');
    room.speakers.push(socket.id);
    socket.join(roomId);
    // Notify host that a new speaker joined
    io.to(room.host).emit('speaker-joined', socket.id);
    socket.emit('joined-room', roomId);
    console.log('speaker joined:', socket.id, 'room:', roomId);
  });

  // WebRTC signaling
  socket.on('offer', ({ to, offer }) => {
    io.to(to).emit('offer', { from: socket.id, offer });
  });

  socket.on('answer', ({ to, answer }) => {
    io.to(to).emit('answer', { from: socket.id, answer });
  });

  socket.on('ice-candidate', ({ to, candidate }) => {
    io.to(to).emit('ice-candidate', { from: socket.id, candidate });
  });

  // YouTube playback commands from phone
  socket.on('youtube-command', ({ roomId, action, args }) => {
    youtubeCommands[roomId] = { action, args };
  });

  socket.on('disconnect', () => {
    for (const [roomId, room] of Object.entries(rooms)) {
      if (room.host === socket.id) {
        io.to(roomId).emit('host-disconnected');
        delete rooms[roomId];
      } else {
        room.speakers = room.speakers.filter(id => id !== socket.id);
        io.to(room.host).emit('speaker-left', socket.id);
      }
    }
  });
});
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));

// YouTube State Endpoint: Extension sends YouTube info here
app.post('/youtube-state', (req, res) => {
  const { roomId, title, url, videoId, currentTime, duration, paused } = req.body;
  if (!roomId) return res.status(400).json({ error: 'roomId required' });

  youtubeState[roomId] = { title, url, videoId, currentTime, duration, paused };

  // Broadcast to all phones in the room
  io.to(roomId).emit('youtube-state', youtubeState[roomId]);
  res.json({ ok: true });
});

// YouTube Command Endpoint: Phone sends commands here
app.post('/youtube-command', (req, res) => {
  const { roomId, action, args } = req.body;
  if (!roomId || !action) return res.status(400).json({ error: 'roomId and action required' });

  youtubeCommands[roomId] = { action, args };
  res.json({ ok: true });
});

// YouTube Command Polling Endpoint: Extension polls for commands
app.get('/youtube-command/:roomId', (req, res) => {
  const { roomId } = req.params;
  const command = youtubeCommands[roomId] || { action: null };
  // Clear the command after sending once
  if (youtubeCommands[roomId]) delete youtubeCommands[roomId];
  res.json(command);
});

// YouTube State Polling Endpoint: Send current state
app.get('/youtube-state/:roomId', (req, res) => {
  const { roomId } = req.params;
  res.json(youtubeState[roomId] || {});
});
