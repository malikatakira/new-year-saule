'use strict';
// Tiny Telegram Bot API client (global fetch). The token is never put into error text.
class TgError extends Error {}

function makeTelegram(token, base = 'https://api.telegram.org', defaultTimeoutMs = 15000) {
  async function call(method, params = {}, opts = {}) {
    const signals = [AbortSignal.timeout(opts.timeoutMs || defaultTimeoutMs)];
    if (opts.signal) signals.push(opts.signal);
    let res;
    try {
      res = await fetch(`${base}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.any(signals),
      });
    } catch (e) {
      throw new TgError(`${method}: сеть недоступна (${e.name})`);
    }
    let data = null;
    try { data = await res.json(); } catch { /* not json */ }
    if (!data || !data.ok) throw new TgError(`${method}: ошибка ${res.status} ${data && data.description ? data.description : ''}`.trim());
    return data.result;
  }
  return { call };
}
module.exports = { makeTelegram, TgError };
