import { describe, expect, it } from 'vitest';
import { RoomService } from '../src/room-service.js';

const names = ['Ada', 'Bea', 'Cy', 'Dee'];
function makeStartedRoom(options = {}) {
  const games = new RoomService({ random: () => 0, ...options });
  const host = games.createRoom('Ada');
  names.slice(1).forEach((name) => games.joinRoom(host.code, name));
  games.startGame(host.code, host.playerId);
  return { games, room: games.getRoom(host.code), host };
}

describe('RoomService', () => {
  it('creates code rooms and only lets a 4–8 player host start', () => {
    const games = new RoomService({ random: () => 0 });
    const host = games.createRoom('  Ada  ');
    expect(host.code).toMatch(/^[A-Z0-9]{4}$/);
    expect(games.getPublicRoom(host.code).players[0].nickname).toBe('Ada');
    expect(() => games.startGame(host.code, host.playerId)).toThrow(/4 players/);
    ['Bea', 'Cy', 'Dee'].forEach((name) => games.joinRoom(host.code, name));
    expect(games.startGame(host.code, host.playerId).phase).toBe('namedPass');
  });
  it('keeps cards private, uses a blank card for exactly one fake chef, and advances named turns', () => {
    const { games, room } = makeStartedRoom();
    const cards = room.players.map((p) => games.getPrivateState(room.code, p.id).card);
    expect(cards.filter((card) => card.role === 'fake')).toHaveLength(1);
    // The faker cannot learn the recipe name from their intentionally blank card.
    expect(cards.find((card) => card.role === 'fake')).toEqual({ role: 'fake', instructions: '' });
    expect(games.getPublicRoom(room.code).players[0]).not.toHaveProperty('card');
    const first = room.turnOrder[0];
    expect(() => games.submitNamedTopping(room.code, room.turnOrder[1], 'Sprinkles')).toThrow(/turn/);
    games.submitNamedTopping(room.code, first, 'Sprinkles');
    expect(games.getRoom(room.code).currentTurnIndex).toBe(1);
  });
  it('reveals secret toppings anonymously, then resolves vote and fake win condition', () => {
    const { games, room } = makeStartedRoom();
    for (const id of room.turnOrder) games.submitNamedTopping(room.code, id, 'Vanilla frosting');
    expect(games.getRoom(room.code).phase).toBe('secretPass');
    const fake = room.players.find((player) => games.getPrivateState(room.code, player.id).card.role === 'fake');
    for (const player of room.players) games.submitSecretTopping(room.code, player.id, player.id === fake.id ? 'Anchovies' : 'Strawberries');
    const publicRoom = games.getPublicRoom(room.code);
    expect(publicRoom.phase).toBe('discussion');
    expect(publicRoom.secretReveal).toHaveLength(4);
    expect(publicRoom.secretReveal[0]).not.toHaveProperty('playerId');
    expect(publicRoom.secretReveal[0].anonymousLabel).toMatch(/^Anonymous baker #/);
    games.beginVoting(room.code, room.hostId);
    for (const player of room.players) {
      const suspect = room.players.find((p) => p.id !== fake.id && p.id !== player.id);
      games.castVote(room.code, player.id, suspect.id);
    }
    const result = games.getPublicRoom(room.code);
    expect(result.phase).toBe('results');
    expect(result.result.winner).toBe('fake');
    expect(result.result.offRecipeToppings).toContain('Anchovies');
    expect(result.result.cards).toHaveLength(4);
    expect(result.result.toppings.find((t) => t.topping === 'Anchovies').playerId).toBe(fake.id);
  });

  it('keeps recipe cards and secret topping authors hidden until results', () => {
    const { games, room } = makeStartedRoom();
    const publicRoom = games.getPublicRoom(room.code);
    expect(publicRoom).not.toHaveProperty('cake');
    expect(publicRoom).not.toHaveProperty('cards');
    for (const id of room.turnOrder) games.submitNamedTopping(room.code, id, 'Vanilla frosting');
    for (const player of room.players) games.submitSecretTopping(room.code, player.id, 'Strawberries');
    expect(games.getPublicRoom(room.code).secretReveal).not.toContainEqual(expect.objectContaining({ playerId: expect.any(String) }));
    expect(games.getPrivateState(room.code, room.players[0].id).card).toBeTruthy();
  });

  it('shares lightweight player reactions without exposing cards or secret authors', () => {
    const { games, room } = makeStartedRoom();
    const sender = room.players[1];
    games.submitReaction(room.code, sender.id, '🎉');
    const publicRoom = games.getPublicRoom(room.code);
    expect(publicRoom.reactions).toEqual([{ playerId: sender.id, emoji: '🎉' }]);
    expect(publicRoom).not.toHaveProperty('cake');
    expect(() => games.submitReaction(room.code, sender.id, 'not an emoji')).toThrow(/reaction/i);
  });

  it('limits host phase progression to the host after anonymous toppings are revealed', () => {
    const { games, room } = makeStartedRoom();
    for (const id of room.turnOrder) games.submitNamedTopping(room.code, id, 'Vanilla frosting');
    for (const player of room.players) games.submitSecretTopping(room.code, player.id, 'Strawberries');
    expect(() => games.beginVoting(room.code, room.players.find((player) => player.id !== room.hostId).id)).toThrow(/Only the host/);
    expect(games.beginVoting(room.code, room.hostId).phase).toBe('voting');
  });
});
