import { randomUUID } from 'node:crypto';

const RECIPES = [
  { name: 'Strawberry Shortcake', toppings: ['Strawberries', 'Vanilla frosting', 'Whipped cream', 'Shortbread crumbs'] },
  { name: 'Chocolate Celebration Cake', toppings: ['Chocolate ganache', 'Chocolate curls', 'Raspberries', 'Vanilla frosting'] },
  { name: 'Lemon Cloud Cake', toppings: ['Lemon curd', 'Whipped cream', 'Blueberries', 'Candied lemon'] },
];
const ODD_TOPPINGS = ['Pickles', 'Anchovies', 'Hot sauce', 'Olives'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REACTIONS = new Set(['🎉', '👏', '😮', '🕵️']);

function fail(message) { throw new Error(message); }
function cleanNickname(nickname) {
  const value = String(nickname ?? '').trim().replace(/\s+/g, ' ');
  if (!value || value.length > 24) fail('Nickname must be 1–24 characters.');
  return value;
}
function cleanTopping(topping) {
  const value = String(topping ?? '').trim().replace(/\s+/g, ' ');
  if (!value || value.length > 48) fail('Topping must be 1–48 characters.');
  return value;
}

export class RoomService {
  constructor({ random = Math.random } = {}) { this.rooms = new Map(); this.random = random; }

  createRoom(nickname) {
    const code = this.#code();
    const host = { id: randomUUID(), nickname: cleanNickname(nickname) };
    const room = { code, hostId: host.id, players: [host], phase: 'lobby', cake: null, cards: new Map(), toppings: [], votes: new Map(), secretReveal: [], reactions: [], turnOrder: [], currentTurnIndex: 0, result: null };
    this.rooms.set(code, room);
    return { code, playerId: host.id, room: this.getPublicRoom(code) };
  }

  joinRoom(code, nickname) {
    const room = this.#room(code);
    if (room.phase !== 'lobby') fail('This game has already started.');
    if (room.players.length >= 8) fail('This room is full.');
    const player = { id: randomUUID(), nickname: cleanNickname(nickname) };
    room.players.push(player);
    return { code: room.code, playerId: player.id, room: this.getPublicRoom(room.code) };
  }

  startGame(code, playerId) {
    const room = this.#room(code); this.#host(room, playerId);
    if (room.phase !== 'lobby') fail('Game already started.');
    if (room.players.length < 4) fail('Need at least 4 players to start.');
    const recipe = RECIPES[Math.floor(this.random() * RECIPES.length)];
    const odd = this.random() < 0.25 ? ODD_TOPPINGS[Math.floor(this.random() * ODD_TOPPINGS.length)] : null;
    room.cake = { ...recipe, toppings: odd ? [...recipe.toppings, odd] : [...recipe.toppings], oddTopping: odd };
    const fake = room.players[Math.floor(this.random() * room.players.length)];
    for (const player of room.players) {
      room.cards.set(player.id, player.id === fake.id
        ? { role: 'fake', instructions: '' }
        : { role: 'genuine', cakeName: room.cake.name, instructions: room.cake.toppings.join(', ') });
    }
    room.turnOrder = this.#shuffle(room.players.map((p) => p.id));
    room.phase = 'namedPass';
    return this.getPublicRoom(room.code);
  }

  submitNamedTopping(code, playerId, topping) {
    const room = this.#room(code);
    if (room.phase !== 'namedPass') fail('Named topping pass is not active.');
    if (room.turnOrder[room.currentTurnIndex] !== playerId) fail('It is not your turn.');
    room.toppings.push({ playerId, topping: cleanTopping(topping), pass: 'named' });
    room.currentTurnIndex += 1;
    if (room.currentTurnIndex === room.turnOrder.length) room.phase = 'secretPass';
    return this.getPublicRoom(room.code);
  }

  submitSecretTopping(code, playerId, topping) {
    const room = this.#room(code); this.#player(room, playerId);
    if (room.phase !== 'secretPass') fail('Secret topping pass is not active.');
    if (room.toppings.some((item) => item.pass === 'secret' && item.playerId === playerId)) fail('You already submitted a secret topping.');
    room.toppings.push({ playerId, topping: cleanTopping(topping), pass: 'secret' });
    if (room.toppings.filter((item) => item.pass === 'secret').length === room.players.length) {
      room.secretReveal = this.#shuffle(room.toppings.filter((item) => item.pass === 'secret').map((item, index) => ({ anonymousLabel: `Anonymous baker #${index + 1}`, topping: item.topping })));
      room.phase = 'discussion';
    }
    return this.getPublicRoom(room.code);
  }

  submitReaction(code, playerId, emoji) {
    const room = this.#room(code); this.#player(room, playerId);
    if (!REACTIONS.has(emoji)) fail('Choose a valid reaction.');
    room.reactions = [...room.reactions.filter((reaction) => reaction.playerId !== playerId), { playerId, emoji }];
    return this.getPublicRoom(room.code);
  }

  beginVoting(code, playerId) {
    const room = this.#room(code); this.#host(room, playerId);
    if (room.phase !== 'discussion') fail('Discussion is not active.');
    room.phase = 'voting';
    return this.getPublicRoom(room.code);
  }

  castVote(code, playerId, suspectId) {
    const room = this.#room(code); this.#player(room, playerId); this.#player(room, suspectId);
    if (room.phase !== 'voting') fail('Voting is not active.');
    if (playerId === suspectId) fail('You cannot vote for yourself.');
    if (room.votes.has(playerId)) fail('You already voted.');
    room.votes.set(playerId, suspectId);
    if (room.votes.size === room.players.length) this.#resolve(room);
    return this.getPublicRoom(room.code);
  }

  getPrivateState(code, playerId) {
    const room = this.#room(code); this.#player(room, playerId);
    return { ...this.getPublicRoom(room.code), card: room.cards.get(playerId) ?? null, hasSubmittedSecret: room.toppings.some((item) => item.pass === 'secret' && item.playerId === playerId) };
  }

  getPublicRoom(code) {
    const room = this.#room(code);
    const state = { code: room.code, phase: room.phase, hostId: room.hostId, players: room.players.map((p) => ({ ...p })), playerCount: room.players.length, toppings: room.toppings.filter((t) => t.pass === 'named').map((t) => ({ ...t })), currentTurnPlayerId: room.phase === 'namedPass' ? room.turnOrder[room.currentTurnIndex] : null, secretSubmitted: room.toppings.filter((t) => t.pass === 'secret').length, secretReveal: room.phase === 'discussion' || room.phase === 'voting' || room.phase === 'results' ? room.secretReveal : [], reactions: room.reactions.map((reaction) => ({ ...reaction })) };
    if (room.result) state.result = room.result;
    return state;
  }
  getRoom(code) { return this.#room(code); }

  #resolve(room) {
    const counts = new Map();
    for (const suspect of room.votes.values()) counts.set(suspect, (counts.get(suspect) ?? 0) + 1);
    const max = Math.max(...counts.values());
    const leaders = [...counts].filter(([, votes]) => votes === max).map(([id]) => id);
    const accusedId = leaders.length === 1 ? leaders[0] : null;
    const fakeId = room.players.find((p) => room.cards.get(p.id).role === 'fake').id;
    const fakeSabotaged = room.toppings.some((t) => t.playerId === fakeId && !room.cake.toppings.includes(t.topping));
    const fakeWins = fakeSabotaged && accusedId !== fakeId;
    room.result = { winner: fakeWins ? 'fake' : 'genuine', accusedId, fakeId, votes: Object.fromEntries(room.votes), cake: { name: room.cake.name, allowedToppings: room.cake.toppings, oddTopping: room.cake.oddTopping }, cards: room.players.map((p) => ({ playerId: p.id, nickname: p.nickname, ...room.cards.get(p.id) })), toppings: room.toppings.map((t) => ({ ...t })), offRecipeToppings: room.toppings.filter((t) => !room.cake.toppings.includes(t.topping)).map((t) => t.topping) };
    room.phase = 'results';
  }
  #room(code) { const room = this.rooms.get(String(code).trim().toUpperCase()); if (!room) fail('Room not found.'); return room; }
  #player(room, id) { const player = room.players.find((p) => p.id === id); if (!player) fail('Player not found.'); return player; }
  #host(room, id) { const player = this.#player(room, id); if (room.hostId !== id) fail('Only the host can do that.'); return player; }
  #code() { let code; do { code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(this.random() * CODE_CHARS.length)]).join(''); } while (this.rooms.has(code)); return code; }
  #shuffle(items) { const copy = [...items]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; }
}
