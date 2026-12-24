// Запуск: node test/ends.test.js
const assert = require('assert');
const Ends = require('../js/ends.js');
const { seeded, sorted, run } = require('./helpers.js');

// Независимый решатель: перебор по клеткам, без кода из ends.js.
function bruteForce(p, limit) {
  const { n, g, k } = p, grid = Array.from({ length: n }, () => Array(n).fill(0)), found = [];
  const nth = l => l.filter(Boolean)[k - 1];
  const fits = (l, a, b) => (!a || nth(l) === a) && (!b || nth(l.slice().reverse()) === b);
  (function put(i) {
    if (found.length >= limit) return;
    if (i === n * n) { found.push(grid.map(r => r.slice())); return; }
    const r = Math.floor(i / n), c = i % n;
    for (let v = 0; v <= g; v++) {
      const row = grid[r].slice(0, c), col = grid.slice(0, r).map(x => x[c]);
      const cap = v ? 1 : n - g;
      if (row.filter(x => x === v).length >= cap || col.filter(x => x === v).length >= cap) continue;
      grid[r][c] = v;
      if (c === n - 1 && !fits(grid[r], p.clues.l[r], p.clues.r[r])) continue;
      if (r === n - 1 && !fits(grid.map(x => x[c]), p.clues.t[c], p.clues.b[c])) continue;
      put(i + 1);
    }
    grid[r][c] = 0;
  })(0);
  return found;
}

run({
  'числа на краях: первая и вторая встреченная цифра'() {
    const grid = [[0, 2, 1, 0], [1, 0, 0, 2], [2, 1, 0, 0], [0, 0, 2, 1]];
    assert.deepStrictEqual(Ends.cluesOf(grid, 1), { t: [1, 2, 1, 2], b: [2, 1, 2, 1], l: [2, 1, 2, 2], r: [1, 2, 1, 1] });
    assert.deepStrictEqual(Ends.cluesOf(grid, 2), { t: [2, 1, 2, 1], b: [1, 2, 1, 2], l: [1, 2, 1, 1], r: [2, 1, 2, 2] });
  },

  'случайное поле всегда соблюдает правила'() {
    const rng = seeded(1);
    [[5, 3], [6, 4], [7, 5], [8, 6], [7, 6]].forEach(([n, g]) => {
      for (let i = 0; i < 100; i++) {
        const grid = Ends.randomGrid({ n, g }, rng);
        assert.deepStrictEqual(Ends.violations({ n, g, k: 1, clues: Ends.cluesOf(grid, 1) }, grid), []);
      }
    });
  },

  'решатель находит те же решения, что и независимый перебор'() {
    const rng = seeded(2);
    let several = 0;
    [[4, 2, 1], [5, 3, 1], [5, 4, 2]].forEach(([n, g, k]) => {
      for (let i = 0; i < 25; i++) {
        const clues = Ends.cluesOf(Ends.randomGrid({ n, g }, rng), k);
        // Часть условий убираем, чтобы попадались задачи с несколькими решениями.
        Object.keys(clues).forEach(s => { clues[s] = clues[s].map(v => (rng() < 0.25 ? 0 : v)); });
        const p = { n, g, k, clues };
        const mine = Ends.solve(p, 1e6), brute = bruteForce(p, 1e6);
        assert.deepStrictEqual(sorted(mine.solutions), sorted(brute));
        if (brute.length > 1) several++;
      }
    });
    assert(several > 10, 'в выборке мало задач с несколькими решениями');
  },

  'противоречивые условия: решений нет'() {
    const p = { n: 8, g: 6, k: 1, clues: { t: [1, 1, 1, 1, 0, 0, 0, 0], b: Array(8).fill(0), l: Array(8).fill(0), r: Array(8).fill(0) } };
    // Единица первой видна сверху в четырёх столбцах, но выше третьей строки помещаются только три единицы.
    const res = Ends.solve(p, 1, 20000);
    assert.strictEqual(res.solutions.length, 0);
    assert(res.complete);
  },

  'пустые условия: решений много, ответ быстрый'() {
    const z = () => Array(8).fill(0), p = { n: 8, g: 6, k: 1, clues: { t: z(), b: z(), l: z(), r: z() } };
    const start = Date.now(), res = Ends.solve(p, 2, 20000);
    assert.strictEqual(res.solutions.length, 2);
    res.solutions.forEach(s => assert.deepStrictEqual(Ends.violations(p, s), []));
    assert(Date.now() - start < 5000, 'слишком долго: ' + (Date.now() - start) + ' мс');
  },

  'проверка поля замечает ошибки'() {
    const { puzzle, solution } = Ends.generate({ n: 6, g: 4, rng: seeded(3) });
    assert.deepStrictEqual(Ends.violations(puzzle, solution), []);
    const swapped = solution.slice(); [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    assert(Ends.violations(puzzle, swapped).length > 0);
  },

  'задачи генератора: одно решение, решаются без догадок'() {
    [[5, 6], [6, 6], [7, 4], [8, 1]].forEach(([n, count]) => [0, 1, 2].forEach(level => {
      const rng = seeded(n * 10 + level);
      for (let i = 0; i < count; i++) {
        const made = Ends.generate({ n, g: n - 2, level, rng });
        assert(made, 'не составилась задача ' + n);
        const res = Ends.solve(made.puzzle, 2);
        assert.deepStrictEqual(res.solutions, [made.solution]);
        assert.strictEqual(res.nodes, 1);
        if (n === 5) assert.strictEqual(bruteForce(made.puzzle, 2).length, 1);
        const given = [].concat(...Object.values(made.puzzle.clues)).filter(Boolean).length;
        if (level) assert(given < 4 * n); else assert.strictEqual(given, 4 * n);
      }
    }));
  },

  'уровни сложности идут по возрастанию'() {
    const rng = seeded(8), mean = level => {
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Ends.generate({ n: 6, g: 4, level, rng }).grade.score;
      return sum / 12;
    };
    const s = [0, 1, 2].map(mean);
    assert(s[0] < s[1] && s[1] < s[2], s.join(' '));
    return s.map(x => x.toFixed(1)).join(' < ');
  },

  '«Вторая встречная»: пустая клетка не считается, число не стоит первым'() {
    const line = [4, 0, 2, 5, 1, 3], grid = line.map((_, r) => line.map((_, c) => line[(r + c) % 6]));
    const c = Ends.cluesOf(grid, 2);
    assert.strictEqual(c.l[0], 2);
    assert.strictEqual(c.r[0], 1);
    // Строка «пусто, 2, …»: первая цифра 2, значит число слева уже следующее. Старая программа здесь ошибалась.
    assert.strictEqual(c.l[1], 5);
  },

  '«Вторая встречная»: одно решение, решается без догадок и подсказками'() {
    let deeper = 0, steps = 0;
    [[5, 6], [6, 4], [7, 2]].forEach(([n, count]) => [0, 1, 2].forEach(level => {
      const rng = seeded(n * 100 + level);
      for (let i = 0; i < count; i++) {
        const { puzzle, solution } = Ends.generate({ n, g: Ends.digits(n, 2), k: 2, level, rng });
        const res = Ends.solve(puzzle, 2);
        assert.deepStrictEqual(res.solutions, [solution]);
        assert.strictEqual(res.nodes, 1);
        assert.deepStrictEqual(Ends.violations(puzzle, solution), []);
        assert.deepStrictEqual(Ends.decode(Ends.encode(puzzle), 2), puzzle);
        if (n === 5) assert.strictEqual(bruteForce(puzzle, 2).length, 1);
        const board = solution.map(r => r.map(() => null));
        for (let h; (h = Ends.hint(puzzle, board, solution)); steps++) {
          assert.strictEqual(h.v, solution[h.r][h.c]);
          assert(h.by !== 'solution', 'подсказка без объяснения');
          if (h.depth > 1) deeper++;
          board[h.r][h.c] = h.v;
        }
        assert(board.every(r => r.every(v => v !== null)));
      }
    }));
    return 'шагов ' + steps + ', из них не по одной линии ' + deeper;
  },

  '«Вторая встречная»: уровни сложности идут по возрастанию'() {
    const rng = seeded(9), s = [0, 1, 2].map(level => {
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Ends.generate({ n: 6, g: 5, k: 2, level, rng }).grade.score;
      return sum / 12;
    });
    assert(s[0] < s[1] && s[1] < s[2], s.join(' '));
    return s.map(x => x.toFixed(1)).join(' < ');
  },

  'подсказки верны, объяснимы и доводят до решения'() {
    const depths = { 1: 0, 2: 0, 3: 0 };
    [[5, 2], [6, 2], [7, 2], [8, 0]].forEach(([n, level]) => {
      const { puzzle, solution } = Ends.generate({ n, g: n - 2, level, rng: seeded(n) });
      const board = solution.map(r => r.map(() => null));
      let steps = 0;
      for (let h; (h = Ends.hint(puzzle, board, solution)); steps++) {
        assert.strictEqual(board[h.r][h.c], null);
        assert.strictEqual(h.v, solution[h.r][h.c], JSON.stringify(h));
        assert(h.by !== 'solution' && h.depth >= 1, 'подсказка без объяснения');
        depths[Math.min(h.depth, 3)]++;
        board[h.r][h.c] = h.v;
      }
      assert.strictEqual(steps, n * n);
    });
    assert(depths[1] > depths[2] + depths[3], 'обычно должно хватать одной линии: ' + JSON.stringify(depths));
    return 'шагов глубины 1, 2, 3+: ' + [depths[1], depths[2], depths[3]].join(', ');
  },

  'запись задачи строкой и обратно'() {
    const { puzzle } = Ends.generate({ n: 7, g: 5, level: 2, rng: seeded(5) });
    assert.deepStrictEqual(Ends.decode(Ends.encode(puzzle), 1), puzzle);
    ['', '8-123', '9-1', '5-' + '4'.repeat(20), '5-' + '1'.repeat(21), '<b>'].forEach(s => assert.strictEqual(Ends.decode(s), null));
  }
});
