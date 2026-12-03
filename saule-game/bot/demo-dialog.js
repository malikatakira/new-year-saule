'use strict';
// Scripted conversation on the mocks (fake Telegram + real game server on a temp DB).
// Run: node bot/demo-dialog.js   Prints the chat the way people would see it.
const { startWorld, closeGame, SUPPORT } = require('./test/harness');
const { createBot } = require('./bot');

(async () => {
  const w = await startWorld(), tg = w.tg;
  const bot = createBot(w.botConfig()); bot.start();
  const buyer = { id: 5001, name: 'Айгерим', username: 'aigerim' }, staff = { id: 9001, name: 'Сотрудник Saule' };

  const shown = new Set();
  const flush = () => {
    for (const s of tg.sent) {
      if (shown.has(s)) continue; shown.add(s);
      const to = s.chat.id === SUPPORT ? 'ЧАТ ПОДДЕРЖКИ' : s.chat.id === buyer.id ? 'ПОКУПАТЕЛЬ' : String(s.chat.id);
      const body = s.photo ? '[фото]' + (s.text ? ' ' + s.text : '') : s.text;
      console.log(`  Бот -> ${to}:\n${body.split('\n').map(l => '      ' + l).join('\n')}`);
      if (s.kb) console.log('      ' + s.kb.inline_keyboard.flat().map(b => `[${b.text}]`).join(' '));
    }
  };
  const step = async (title, fn) => { console.log(`\n=== ${title}`); await fn(); await tg.idle(); flush(); };
  const you = t => console.log(`  ${buyer.name}: ${t}`);

  await step('Покупатель открывает бота', async () => { you('/start'); tg.say(buyer, '/start'); });
  await step('Нажимает «Как играть»', async () => { you('[Как играть]'); tg.press(buyer, 'faq:how'); });
  await step('Нажимает «Что я получу в конце» (приз ещё не подтверждён, это черновик)', async () => { you('[Что я получу в конце]'); tg.press(buyer, 'faq:prize'); });
  await step('Нажимает «Код не принимается» и шлёт код, который уже кто-то ввёл', async () => {
    you('[Код не принимается]'); tg.press(buyer, 'faq:code');
    await tg.idle(); flush(); you('sl cccc ccc2'); tg.say(buyer, 'sl cccc ccc2');
  });
  await step('Шлёт код, который ещё не использован', async () => { you('SL-CCCC-CCC4'); tg.say(buyer, 'SL-CCCC-CCC4'); });
  await step('Шлёт несуществующий код', async () => { you('SL-ZZZZ-ZZZZ'); tg.say(buyer, 'SL-ZZZZ-ZZZZ'); });
  await step('«Потерял прогресс»: шлёт код игрока', async () => {
    you('[Потерял прогресс]'); tg.press(buyer, 'faq:lost'); await tg.idle(); flush();
    you(w.player.pcode); tg.say(buyer, w.player.pcode);
  });
  await step('«Позвать человека»: вопрос с фото уходит в чат поддержки', async () => {
    you('[Позвать человека]'); tg.press(buyer, 'faq:human'); await tg.idle(); flush();
    you('Код не принимается, хотя коробку я только открыла'); tg.say(buyer, 'Код не принимается, хотя коробку я только открыла');
    await tg.idle(); flush(); you('[фото коробки]'); tg.photo(buyer, 'фото коробки');
  });
  await step('Сотрудник отвечает в чате поддержки (ответ на сообщение бота)', async () => {
    const copy = tg.sent.find(s => s.kind === 'copy' && s.chat.id === SUPPORT);
    console.log(`  ${staff.name} (в чате поддержки, ответ на сообщение): Здравствуйте! Пришлите, пожалуйста, чек, мы откроем точку вручную.`);
    tg.supportReply(staff, copy.message_id, 'Здравствуйте! Пришлите, пожалуйста, чек, мы откроем точку вручную.');
  });
  await step('Покупатель выходит в меню', async () => { you('[Закончить и в меню]'); tg.press(buyer, 'stop'); });

  await bot.stop(); await w.stop(); await closeGame();
  console.log('\nДиалог завершён. Токен и реальный Telegram не использовались.');
})().catch(e => { console.error(e); process.exit(1); });
