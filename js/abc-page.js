// «ABC-комби»: что показывать и как вводить. Логика в abc.js, экран в game.js.
(function () {
  'use strict';

  var LETTERS = 'ABCD';

  // Слева и сверху по одному ряду чисел на букву, A дальше всего от поля.
  function spot(p, r, c) {
    var row = c < 0, x = (row ? c : r) + p.g;
    return { counts: row ? p.rows[r] : p.cols[c], x: x, name: (row ? 'Строка ' + (r + 1) : 'Столбец ' + (c + 1)) };
  }

  function draftProblem(p) {
    var bad = '';
    p.rows.concat(p.cols).forEach(function (counts, i) {
      var where = i < p.n ? 'В строке ' + (i + 1) : 'В столбце ' + (i - p.n + 1), most = Math.ceil(p.n / 2);
      var sum = counts.reduce(function (s, c) { return s + (c || 0); }, 0);
      if (bad) return;
      counts.forEach(function (c, x) {
        if (c > most) bad = where + ' не поместится больше ' + most + ' букв ' + LETTERS[x] + ': они не могут стоять рядом.';
      });
      if (!bad && (sum > p.n || (sum < p.n && counts.indexOf(null) < 0))) {
        bad = where + ' в сумме ' + sum + ', а клеток ' + p.n + '.';
      }
    });
    return bad;
  }

  function extra(api) {
    var openButton = document.createElement('button'), saveButton = document.createElement('button');
    var file = document.createElement('input');
    openButton.textContent = 'Открыть .abc';
    saveButton.textContent = 'Сохранить .abc';
    saveButton.id = 'saveFile';
    file.type = 'file'; file.accept = '.abc'; file.hidden = true; file.id = 'openFile';
    api.actions.appendChild(openButton);
    api.actions.appendChild(saveButton);
    api.actions.appendChild(file);

    openButton.onclick = function () { file.click(); };
    file.onchange = function () {
      if (!file.files[0]) return;
      var reader = new FileReader();
      reader.onload = function () {
        var data = Abc.readFile(new Uint8Array(reader.result));
        file.value = '';
        if (!data) { api.say('Это не файл .abc из программы «ABC-комби».'); return; }
        var problem = draftProblem(data.puzzle), res = problem ? null : Abc.solve(data.puzzle, 2, 5000);
        if (res && res.complete && res.solutions.length === 1) {
          api.play(data.puzzle, res.solutions[0], data.cells);
          api.say('Файл открыт.');
        } else api.openDraft(data.puzzle, problem || 'У задачи из файла нет единственного решения. Условия можно исправить.');
      };
      reader.readAsArrayBuffer(file.files[0]);
    };

    saveButton.onclick = function () {
      var g = api.game(), a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([new Uint8Array(Abc.writeFile(g.solution, g.cells))]));
      a.download = 'abc-combi.abc';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      api.say('Файл сохранён. Его откроет и программа 2006 года.');
    };
  }

  startGame({
    store: 'puzzles.abc',
    sizes: [5, 6, 7, 8],
    defaultSize: 6,
    before: function (p) { return p.g; },
    after: 0,
    ratio: 0.62,

    encode: Abc.encode,
    decode: Abc.decode,
    solve: Abc.solve,
    hint: Abc.hint,
    generate: function (n, level) { return Abc.generate({ n: n, level: level }); },
    empty: function (n) {
      var g = Abc.lettersFor(n), none = function () {
        return Core.filled(n, 0).map(function () { return Core.filled(g, null); });
      };
      return { n: n, g: g, rows: none(), cols: none() };
    },
    draftProblem: draftProblem,

    text: function (v) { return LETTERS[v - 1]; },
    cellKeys: function (p) { return [1, 2, 3, 4].slice(0, p.g); },
    clueKeys: function () { return [0, 1, 2, 3, 4]; },
    // По положению клавиши, чтобы буквы работали и в русской раскладке.
    keyValue: function (e) {
      var m = /^Key([A-D])$/.exec(e.code);
      return m ? LETTERS.indexOf(m[1]) + 1 : /^[1-4]$/.test(e.key) ? +e.key : undefined;
    },
    // Буквы подписаны в углу: у верхних рядов справа, у левых снизу, последняя общая.
    heading: function (p, r, c) { return c === -1 ? LETTERS[r + p.g] : r === -1 ? LETTERS[c + p.g] : ''; },
    clue: function (p, r, c) {
      var s = spot(p, r, c);
      return { value: s.counts[s.x], label: s.name + ', букв ' + LETTERS[s.x], set: function (v) { s.counts[s.x] = v; } };
    },
    // Числа, которые уже набраны, бледнеют, а превышенные краснеют.
    clueState: function (p, board, r, c) {
      var s = spot(p, r, c), need = s.counts[s.x];
      if (need === null) return '';
      var have = Abc.countsOf(c < 0 ? board[r] : Core.column(board, c), p.g)[s.x];
      return have > need ? 'over' : have === need && need ? 'done' : '';
    },
    peers: Abc.neighbours,

    summary: function (p) {
      return 'Заполните всё поле буквами ' + (p.g === 3 ? 'A, B и C' : 'A, B, C и D') + '. Одинаковые буквы не могут стоять рядом.';
    },
    words: {
      start: 'Выберите клетку и поставьте букву.',
      solved: 'Все буквы на своих местах.',
      symbol: ['букву', 'буквы', 'букв'],
      draft: 'Впишите, сколько каждой буквы в столбцах и строках. Неизвестные оставьте пустыми.'
    },
    extra: extra,
    painted: function (game, busy) {
      var b = document.getElementById('saveFile');
      if (!b) return;
      b.hidden = !game || game.puzzle.n !== 8; // старый формат только для 8×8
      b.disabled = busy;
    }
  });
})();
