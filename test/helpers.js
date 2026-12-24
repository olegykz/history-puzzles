// Общее для тестов: повторяемая случайность и запуск списка проверок.
exports.seeded = a => () => {
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

exports.sorted = list => list.map(g => JSON.stringify(g)).sort();

exports.run = tests => {
  let failed = 0;
  Object.keys(tests).forEach(name => {
    const start = Date.now();
    try { const note = tests[name](); console.log('ok   ' + name + ' (' + (Date.now() - start) + ' мс)' + (note ? ': ' + note : '')); }
    catch (e) { failed++; console.log('СБОЙ ' + name + '\n' + e.stack); }
  });
  console.log(failed ? 'Сбоев: ' + failed : 'Все тесты прошли: ' + Object.keys(tests).length);
  process.exitCode = failed ? 1 : 0;
};
