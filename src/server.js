import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { RoomService } from './room-service.js';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const games = new RoomService();
const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

app.use(express.static(clientRoot));
app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/rooms/:code', (req, res) => {
  try { res.json(games.getPublicRoom(req.params.code)); } catch (error) { res.status(404).json({ error: error.message }); }
});

function emitRoom(code) {
  const room = games.getRoom(code);
  io.to(code).emit('room:update', games.getPublicRoom(code));
  for (const player of room.players) io.to(player.id).emit('game:private', games.getPrivateState(code, player.id));
}
function action(socket, event, handler) {
  socket.on(event, (payload = {}, callback = () => {}) => {
    try { const response = handler(payload); callback({ ok: true, ...response }); }
    catch (error) { callback({ ok: false, error: error.message }); }
  });
}

io.on('connection', (socket) => {
  action(socket, 'room:create', ({ nickname }) => {
    const joined = games.createRoom(nickname); socket.data.playerId = joined.playerId; socket.data.code = joined.code;
    socket.join(joined.code); socket.join(joined.playerId); emitRoom(joined.code); return joined;
  });
  action(socket, 'room:join', ({ code, nickname }) => {
    const joined = games.joinRoom(code, nickname); socket.data.playerId = joined.playerId; socket.data.code = joined.code;
    socket.join(joined.code); socket.join(joined.playerId); emitRoom(joined.code); return joined;
  });
  // Player IDs identify the socket after joining; never trust a client-supplied ID.
  const identity = ({ code }) => {
    if (!socket.data.playerId || socket.data.code !== String(code).trim().toUpperCase()) throw new Error('Join this room first.');
    return socket.data.playerId;
  };
  action(socket, 'game:start', (payload) => { games.startGame(payload.code, identity(payload)); emitRoom(payload.code); return {}; });
  action(socket, 'topping:named', (payload) => { games.submitNamedTopping(payload.code, identity(payload), payload.topping); emitRoom(payload.code); return {}; });
  action(socket, 'topping:secret', (payload) => { games.submitSecretTopping(payload.code, identity(payload), payload.topping); emitRoom(payload.code); return {}; });
  action(socket, 'reaction:send', (payload) => { games.submitReaction(payload.code, identity(payload), payload.emoji); emitRoom(payload.code); return {}; });
  action(socket, 'voting:begin', (payload) => { games.beginVoting(payload.code, identity(payload)); emitRoom(payload.code); return {}; });
  action(socket, 'vote:cast', (payload) => { games.castVote(payload.code, identity(payload), payload.suspectId); emitRoom(payload.code); return {}; });
  action(socket, 'game:state', (payload) => ({ room: games.getPrivateState(payload.code, identity(payload)) }));
});

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => console.log(`Cake Faker server listening on http://${host}:${port}`));
export { app, games, server };
