// The server side of the ball game (pet/ball/fetch.js): the server opens a « ball » session (a token) and judges the result at the end,
// as for the other mini-games (App\Services\MiniGames). The browser never decides a reward.
import { toast, postJson } from '../shared/ui.js';

export function ballSession() {
  let token = '';
  return {
    async begin() {
      try {
        token = (await postJson('/minigame/start', { game: 'ball', level: '' })).token;
        return { ok: true };
      } catch (e) {
        if (e.status === 401) window.location.href = '/login';
        toast(e.message, 'error');
        return { ok: false };
      }
    },
    async finish(result) {
      try {
        return await postJson('/minigame/finish', { token, result });
      } catch (e) {
        toast(e.message, 'error');
        return null;
      }
    },
  };
}
