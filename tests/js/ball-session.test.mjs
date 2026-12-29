// The server side of the ball game (resources/js/game/ball-session.js): the token given by the server at the start is the one sent
// back with the result, and an error never breaks the game (it is told, and the game ends without a reward).
import { test, vi, beforeEach } from 'vitest';
import { assertEqual } from './expect.mjs';

const calls = [];
let answers = [];
vi.mock('../../resources/js/shared/ui.js', () => ({
  toast: vi.fn(),
  postJson: vi.fn(async (url, body) => { calls.push({ url, body }); const next = answers.shift(); if (next instanceof Error) throw next; return next; }),
}));
const { ballSession } = await import('../../resources/js/game/ball-session.js');

beforeEach(() => { calls.length = 0; answers = []; });

test('Finish_AfterBegin_SendsTheTokenOfTheServer', async () => {
  // Given a session opened by the server with the token « t42 »
  answers = [{ token: 't42' }, { result: { coins: 2 } }];
  const session = ballSession();
  await session.begin();
  // When the game ends
  await session.finish({ catches: 3 });
  // Then the result goes back with that token
  assertEqual({ url: '/minigame/finish', body: { token: 't42', result: { catches: 3 } } }, calls[1]);
});

test('Begin_WhenTheServerRefuses_SaysNotOk', async () => {
  // Given a server that refuses to open the game
  answers = [Object.assign(new Error('Trop fatigué'), { status: 422 })];
  // When the game asks to begin
  const answer = await ballSession().begin();
  // Then the game does not start
  assertEqual({ ok: false }, answer);
});

test('Finish_WhenTheNetworkFails_GivesNull', async () => {
  // Given a session whose result cannot be sent
  answers = [{ token: 't1' }, new Error('réseau')];
  const session = ballSession();
  await session.begin();
  // When the game ends
  const answer = await session.finish({});
  // Then there is no answer (the game ends without a reward and refreshes the state)
  assertEqual(null, answer);
});
