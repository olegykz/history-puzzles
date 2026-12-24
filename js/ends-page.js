// «Первая» и «Вторая встречная»: что показывать и как вводить. Логика в ends.js, экран в game.js.
// k: какую по счёту цифру видно с края, 1 или 2.
window.startEnds = function (k) {
  'use strict';

  function side(p, r, c) {
    if (r < 0) return ['t', c, 'Сверху, столбец '];
    if (r >= p.n) return ['b', c, 'Снизу, столбец '];
    return c < 0 ? ['l', r, 'Слева, строка '] : ['r', r, 'Справа, строка '];
  }

  function range(from, to) {
    var a = [];
    for (var i = from; i <= to; i++) a.push(i);
    return a;
  }

  startGame({
    store: k === 1 ? 'puzzles.first' : 'puzzles.second',
    sizes: k === 1 ? [5, 6, 7, 8] : [5, 6, 7],
    defaultSize: 6,
    before: function () { return 1; },
    after: 1,
    ratio: 0.75,

    encode: Ends.encode,
    decode: function (code) { return Ends.decode(code, k); },
    solve: Ends.solve,
    hint: Ends.hint,
    generate: function (n, level) { return Ends.generate({ n: n, g: Ends.digits(n, k), k: k, level: level }); },
    empty: function (n) {
      var z = function () { return Core.filled(n, 0); };
      return { n: n, g: Ends.digits(n, k), k: k, clues: { t: z(), b: z(), l: z(), r: z() } };
    },

    text: function (v) { return v ? String(v) : '×'; },
    cellKeys: function (p) { return range(1, p.g).concat(0); },
    clueKeys: function (p) { return range(1, p.g); },
    keyValue: function (e) { return /^\d$/.test(e.key) ? +e.key : e.key === ' ' ? 0 : undefined; },
    clue: function (p, r, c) {
      var s = side(p, r, c), list = p.clues[s[0]];
      return { value: list[s[1]] || null, label: s[2] + (s[1] + 1), set: function (v) { list[s[1]] = v || 0; } };
    },
    peers: function (n, r, c) {
      var out = [];
      for (var i = 0; i < n; i++) out.push([r, i], [i, c]);
      return out;
    },

    summary: function (p) { return 'В каждой строке и столбце цифры от 1 до ' + p.g + (k === 1 ? ' и две пустые клетки.' : ' и одна пустая клетка.'); },
    words: {
      start: 'Выберите клетку и поставьте цифру.',
      solved: 'Все цифры на своих местах.',
      symbol: ['цифру', 'цифры', 'цифр'],
      draft: 'Впишите числа по краям. Неизвестные оставьте пустыми.'
    }
  });
};
