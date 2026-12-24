// Запуск: node test/abc.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Abc = require('../js/abc.js');
const { seeded, sorted, run } = require('./helpers.js');

// Независимый решатель: перебор по клеткам, без кода из abc.js.
function bruteForce(p, limit) {
  const n = p.n, grid = Array.from({ length: n }, () => Array(n).fill(0)), found = [];
  const count = (l, v) => l.filter(x => x === v).length;
  const fits = (l, counts, done) => counts.every((c, x) => c === null || (done ? count(l, x + 1) === c : count(l, x + 1) <= c));
  (function put(i) {
    if (found.length >= limit) return;
    if (i === n * n) { found.push(grid.map(r => r.slice())); return; }
    const r = Math.floor(i / n), c = i % n;
    for (let v = 1; v <= p.g; v++) {
      if ((c && grid[r][c - 1] === v) || (r && grid[r - 1][c] === v)) continue;
      grid[r][c] = v;
      if (fits(grid[r], p.rows[r], c === n - 1) && fits(grid.map(x => x[c]), p.cols[c], r === n - 1)) put(i + 1);
    }
    grid[r][c] = 0;
  })(0);
  return found;
}

const SAMPLES = path.join(__dirname, '../../archive-clean/cpp/ABC-combi');
const sample = name => Abc.readFile(fs.readFileSync(path.join(SAMPLES, name)));
const old = fs.existsSync(SAMPLES);

run({
  'случайное поле всегда соблюдает правила'() {
    const rng = seeded(1);
    [[5, 3], [6, 3], [7, 4], [8, 4]].forEach(([n, g]) => {
      for (let i = 0; i < 100; i++) {
        const grid = Abc.randomGrid(n, g, rng);
        assert.deepStrictEqual(Abc.violations(Abc.puzzleOf(grid, g), grid), []);
      }
    });
  },

  'решатель находит те же решения, что и независимый перебор'() {
    const rng = seeded(2);
    let several = 0;
    [[4, 3], [5, 3], [4, 4]].forEach(([n, g]) => {
      for (let i = 0; i < 25; i++) {
        const p = Abc.puzzleOf(Abc.randomGrid(n, g, rng), g);
        // Часть чисел стираем: так проверяются и неизвестные количества.
        [p.rows, p.cols].forEach(side => side.forEach(l => l.forEach((_, x) => { if (rng() < 0.35) l[x] = null; })));
        const mine = Abc.solve(p, 1e6), brute = bruteForce(p, 1e6);
        assert.deepStrictEqual(sorted(mine.solutions), sorted(brute));
        if (brute.length > 1) several++;
      }
    });
    assert(several > 10, 'в выборке мало задач с несколькими решениями');
  },

  'старый my01.abc: сохранённое поле верное, решение единственное'() {
    if (!old) return 'ПРОПУЩЕН, рядом нет archive-clean';
    const { puzzle, cells } = sample('my01.abc');
    const grid = puzzle.rows.map((_, r) => cells.slice(r * 8, r * 8 + 8));
    assert.deepStrictEqual(Abc.violations(puzzle, grid), []);
    const res = Abc.solve(puzzle, 2);
    assert.deepStrictEqual(res.solutions, [grid]);
    assert.strictEqual(res.nodes, 1);
  },

  'старый my001.abc: те же условия, пустое поле, файл пишется байт в байт'() {
    if (!old) return 'ПРОПУЩЕН, рядом нет archive-clean';
    const a = sample('my001.abc'), b = sample('my01.abc');
    assert.deepStrictEqual(a.puzzle, b.puzzle);
    assert(a.cells.every(v => v === null));
    const solution = Abc.solve(a.puzzle, 1).solutions[0];
    [['my001.abc', a], ['my01.abc', b]].forEach(([name, x]) => {
      assert.deepStrictEqual(Buffer.from(Abc.writeFile(solution, x.cells)), fs.readFileSync(path.join(SAMPLES, name)));
    });
  },

  'негодные файлы не читаются'() {
    assert.strictEqual(Abc.readFile(new Uint8Array(10)), null);
    assert.strictEqual(Abc.readFile(new Uint8Array(128).fill(77)), null);
  },

  'противоречивые условия: решений нет'() {
    const p = Abc.puzzleOf(Abc.randomGrid(8, 4, seeded(6)), 4);
    p.rows = p.rows.map(() => [4, 4, 0, 0]);
    p.cols = p.cols.map(() => [0, 0, 4, 4]);
    assert.strictEqual(Abc.solve(p, 1).solutions.length, 0);
    p.rows[0] = [5, 1, 1, 1];
    assert.strictEqual(Abc.solve(p, 1).solutions.length, 0);
  },

  'совсем без чисел: решений много, ответ быстрый'() {
    const none = () => Array.from({ length: 8 }, () => Array(4).fill(null));
    const p = { n: 8, g: 4, rows: none(), cols: none() }, start = Date.now();
    const res = Abc.solve(p, 2, 20000);
    assert.strictEqual(res.solutions.length, 2);
    res.solutions.forEach(s => assert.deepStrictEqual(Abc.violations(p, s), []));
    assert(Date.now() - start < 5000);
  },

  'задачи генератора: одно решение, решаются без догадок'() {
    [[5, 6], [6, 5], [7, 3], [8, 2]].forEach(([n, count]) => [0, 1, 2].forEach(level => {
      const rng = seeded(n * 10 + level);
      for (let i = 0; i < count; i++) {
        const made = Abc.generate({ n, level, rng }), res = Abc.solve(made.puzzle, 2);
        assert.deepStrictEqual(res.solutions, [made.solution]);
        assert.strictEqual(res.nodes, 1);
        assert.deepStrictEqual(Abc.violations(made.puzzle, made.solution), []);
        if (n === 5) assert.strictEqual(bruteForce(made.puzzle, 2).length, 1);
        const hidden = [].concat(...made.puzzle.rows, ...made.puzzle.cols).filter(c => c === null).length;
        assert.strictEqual(hidden > 0, level > 0);
      }
    }));
  },

  'уровни сложности идут по возрастанию'() {
    const rng = seeded(9), mean = level => {
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Abc.generate({ n: 6, level, rng }).grade.score;
      return sum / 12;
    };
    const s = [0, 1, 2].map(mean);
    assert(s[0] < s[1] && s[1] < s[2], s.join(' '));
    return s.map(x => x.toFixed(1)).join(' < ');
  },

  'подсказки верны, объяснимы и доводят до решения'() {
    const depths = [0, 0, 0, 0];
    [[5, 2], [6, 2], [7, 1], [8, 2]].forEach(([n, level]) => {
      const { puzzle, solution } = Abc.generate({ n, level, rng: seeded(n) });
      const board = solution.map(r => r.map(() => null));
      let steps = 0;
      for (let h; (h = Abc.hint(puzzle, board, solution)); steps++) {
        assert.strictEqual(board[h.r][h.c], null);
        assert.strictEqual(h.v, solution[h.r][h.c], JSON.stringify(h));
        assert(h.by !== 'solution' && h.depth >= 1, 'подсказка без объяснения');
        depths[Math.min(h.depth, 3)]++;
        board[h.r][h.c] = h.v;
      }
      assert.strictEqual(steps, n * n);
    });
    return 'шагов глубины 1, 2, 3+: ' + depths.slice(1).join(', ');
  },

  'запись задачи строкой и обратно'() {
    [5, 8].forEach(n => {
      const { puzzle } = Abc.generate({ n, level: 2, rng: seeded(5) });
      assert.deepStrictEqual(Abc.decode(Abc.encode(puzzle)), puzzle);
    });
    ['', '8-123', '9-1', '5-' + '1'.repeat(31), '5-' + '9'.repeat(30), '<b>'].forEach(s => assert.strictEqual(Abc.decode(s), null));
  }
});
