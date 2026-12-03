'use strict';
// Run once by the owner: BOT_TOKEN=... node bot/setup-profile.js
// Sets the command list and the texts shown on the bot page in Telegram.
const { makeTelegram } = require('./telegram');

async function setupProfile(token, base) {
  const tg = makeTelegram(token, base);
  await tg.call('setMyCommands', { commands: [
    { command: 'start', description: 'Открыть меню' },
    { command: 'menu', description: 'Показать меню' },
    { command: 'stop', description: 'Закончить переписку с сотрудником' },
  ] });
  await tg.call('setMyDescription', { description: 'Помощник новогодней игры Saule. Подскажу, как играть, проверю код из коробки, помогу вернуть прогресс или позову сотрудника.' });
  await tg.call('setMyShortDescription', { short_description: 'Помощь по новогодней игре Saule' });
}
if (require.main === module) {
  if (!process.env.BOT_TOKEN) { console.error('Не задан BOT_TOKEN. Запуск: BOT_TOKEN=ваш_токен node bot/setup-profile.js'); process.exit(1); }
  setupProfile(process.env.BOT_TOKEN, process.env.TELEGRAM_API_BASE || undefined).then(() => console.log('Готово: команды и описание бота обновлены.'), e => { console.error('Не получилось: ' + e.message); process.exit(1); });
}
module.exports = { setupProfile };
