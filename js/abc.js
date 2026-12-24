/*
 * Ядро «ABC-комби»: решатель, генератор, подсказки, файлы .abc старой программы.
 *
 * Поле n×n заполнено буквами (1 = A, 2 = B, ...). Для каждой строки и столбца известно,
 * сколько в ней каждой буквы. Одинаковые буквы не соседствуют по горизонтали и вертикали.
 *
 * Задача: { n, g, rows, cols }; rows[i][x] = сколько букв x+1 в строке i, null = неизвестно.
 * Работает и в браузере (window.Abc), и в Node (require).
 */
(function (root) {
  'use strict';

  var Core = typeof require === 'function' ? require('./core.js') : root.Core;
  var pick = Core.pick, shuffled = Core.shuffled;
  var cache = {};

  // На маленьких полях три буквы, на больших четыре, как в программе 2006 года.
  function lettersFor(n) { return n < 7 ? 3 : 4; }

  // Все линии без одинаковых соседей, подходящие к количествам букв.
  function linesFor(n, counts) {
    var key = n + ':' + counts.join(), exact = counts.indexOf(null) < 0;
    if (cache[key]) return cache[key];
    var out = [], cur = [], g = counts.length;
    var left = counts.map(function (c) { return c === null ? n : c; });
    // need: сколько клеток ещё обязаны занять буквы с известным количеством.
    var need = counts.reduce(function (s, c) { return s + (c || 0); }, 0);
    (function fill(i) {
      if (need > n - i) return;
      if (i === n) { out.push(cur.slice()); return; }
      for (var x = 0; x < g; x++) {
        if (!left[x] || cur[i - 1] === x + 1) continue;
        var known = counts[x] !== null;
        left[x]--; if (known) need--;
        cur.push(x + 1);
        fill(i + 1);
        cur.pop();
        left[x]++; if (known) need++;
      }
    })(0);
    if (exact || counts.every(function (c) { return c === null; })) cache[key] = out;
    return out;
  }

  function domains(p) {
    return p.rows.concat(p.cols).map(function (counts) { return linesFor(p.n, counts); });
  }

  function full(p) { return (1 << (p.g + 1)) - 2; }
  function solve(p, limit, maxMs) { return Core.solve(p.n, domains(p), full(p), limit, maxMs); }
  function looseness(p) { return Core.looseness(p.n, domains(p), full(p)); }

  function countsOf(line, g) {
    var c = Core.filled(g, 0);
    line.forEach(function (v) { if (v) c[v - 1]++; });
    return c;
  }

  function puzzleOf(grid, g) {
    var count = function (l) { return countsOf(l, g); };
    return { n: grid.length, g: g, rows: grid.map(count), cols: Core.transpose(grid).map(count) };
  }

  // Нарушения правил на готовом поле; пустой список = решение верное.
  function violations(p, grid) {
    var bad = [], real = puzzleOf(grid, p.g);
    grid.forEach(function (row, r) {
      row.forEach(function (v, c) {
        if (!(v >= 1 && v <= p.g)) bad.push('пусто ' + r + ',' + c);
        if (c && row[c - 1] === v) bad.push('соседи ' + r + ',' + c);
        if (r && grid[r - 1][c] === v) bad.push('соседи ' + r + ',' + c);
      });
    });
    ['rows', 'cols'].forEach(function (side) {
      p[side].forEach(function (counts, i) {
        counts.forEach(function (c, x) { if (c !== null && c !== real[side][i][x]) bad.push(side + i + ':' + x); });
      });
    });
    return bad;
  }

  // --- генератор ---

  function neighbours(n, r, c) {
    return [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(function (q) {
      return q[0] >= 0 && q[1] >= 0 && q[0] < n && q[1] < n;
    });
  }

  function allowed(grid, g, r, c) {
    var out = [];
    for (var v = 1; v <= g; v++) {
      if (neighbours(grid[0].length, r, c).every(function (q) { return !grid[q[0]] || grid[q[0]][q[1]] !== v; })) out.push(v);
    }
    return out;
  }

  function randomGrid(n, g, rng) {
    var grid = [], r, c;
    for (r = 0; r < n; r++) {
      grid.push(Core.filled(n, 0));
      for (c = 0; c < n; c++) {
        // Сверху и слева не больше двух разных букв, так что выбор есть всегда.
        var a = allowed(grid, g, r, c);
        grid[r][c] = a[pick(rng, a.length)];
      }
    }
    return grid;
  }

  function mutate(grid, g, rng) {
    var h = grid.map(function (r) { return r.slice(); });
    for (var i = 1 + pick(rng, 3); i > 0; i--) {
      var r = pick(rng, h.length), c = pick(rng, h.length);
      var a = allowed(h, g, r, c).filter(function (v) { return v !== h[r][c]; });
      if (a.length) h[r][c] = a[pick(rng, a.length)];
    }
    return h;
  }

  // Задача со всеми числами, которая решается без догадок (значит, решение единственное).
  function make(n, rng, end) {
    var g = lettersFor(n);
    while (Date.now() < end) {
      var grid = randomGrid(n, g, rng), score = looseness(puzzleOf(grid, g)), stuck = 0;
      while (score > 0 && stuck < 200 && Date.now() < end) {
        var next = mutate(grid, g, rng), s = looseness(puzzleOf(next, g));
        stuck = s < score ? 0 : stuck + 1;
        if (s <= score) { grid = next; score = s; }
      }
      if (score === 0) return { puzzle: puzzleOf(grid, g), solution: grid };
    }
    return null;
  }

  function thin(p, share, rng) {
    var spots = [], copy = function (l) { return l.map(function (c) { return c.slice(); }); };
    p = { n: p.n, g: p.g, rows: copy(p.rows), cols: copy(p.cols) };
    p.rows.concat(p.cols).forEach(function (counts) {
      counts.forEach(function (_, x) { spots.push([counts, x]); });
    });
    Core.thinOut(rng, spots, share, function (q) {
      var was = q[0][q[1]];
      q[0][q[1]] = null;
      return function () { q[0][q[1]] = was; };
    }, function () { return looseness(p) === 0; });
    return p;
  }

  // Новая задача: { n, level: 0..2, rng, maxMs } -> { puzzle, solution, grade } или null.
  function generate(o) {
    var rng = o.rng || Math.random;
    return Core.leveled(o.level || 0, o.maxMs || 15000,
      function (end) { return make(o.n, rng, end); },
      function (p, share) { return thin(p, share, rng); },
      function (m) {
        var doms = domains(m.puzzle);
        return Core.grade(m.solution, function (board) { return hint(m.puzzle, board, m.solution, doms); });
      });
  }

  // --- подсказка ---

  // board: строки, null = не решено, 1..g = буква (всё верное).
  function hint(p, board, solution, doms) {
    var masks = Core.masksOf(board, full(p)), n = p.n;
    var cols = Core.transpose(board);
    board.forEach(function (row, r) {
      row.forEach(function (v, c) {
        if (v !== null) {
          neighbours(n, r, c).forEach(function (q) { masks[q[0] * n + q[1]] &= ~(1 << v); });
          return;
        }
        // Букв, которых в строке или столбце уже набралось сколько нужно, здесь быть не может.
        var inRow = countsOf(row, p.g), inCol = countsOf(cols[c], p.g);
        for (var x = 0; x < p.g; x++) {
          if (p.rows[r][x] === inRow[x] || p.cols[c][x] === inCol[x]) masks[r * n + c] &= ~(2 << x);
        }
      });
    });
    return Core.hint(n, doms || domains(p), masks, board, solution);
  }

  // --- запись задачи строкой, для ссылок: «8-», количества по строкам, потом по столбцам ---

  function encode(p) {
    return p.n + '-' + p.rows.concat(p.cols).map(function (counts) {
      return counts.map(function (c) { return c === null ? '_' : c; }).join('');
    }).join('');
  }

  function decode(s) {
    var m = /^([5-8])-([0-4_]+)$/.exec(s);
    if (!m) return null;
    var n = +m[1], g = lettersFor(n), lines = [];
    if (m[2].length !== 2 * n * g) return null;
    for (var i = 0; i < 2 * n; i++) {
      lines.push(m[2].substr(i * g, g).split('').map(function (c) { return c === '_' ? null : +c; }));
    }
    return { n: n, g: g, rows: lines.slice(0, n), cols: lines.slice(n) };
  }

  /*
   * Файл .abc программы 2006 года, 128 байт: 8 строк по 4 количества (A, B, C, D),
   * 8 столбцов так же, затем поле 8×8 по строкам (0 = пусто, 1..4 = A..D).
   */
  function readFile(bytes) {
    if (bytes.length !== 128) return null;
    var b = [].slice.call(bytes), lines = [], cells = b.slice(64);
    for (var i = 0; i < 16; i++) lines.push(b.slice(i * 4, i * 4 + 4));
    if (b.some(function (v) { return v > 8; }) || cells.some(function (v) { return v > 4; })) return null;
    return {
      puzzle: { n: 8, g: 4, rows: lines.slice(0, 8), cols: lines.slice(8) },
      cells: cells.map(function (v) { return v || null; })
    };
  }

  // Старая программа не знает неизвестных чисел, поэтому они берутся из решения.
  function writeFile(solution, cells) {
    var p = puzzleOf(solution, 4);
    return [].concat.apply([], p.rows.concat(p.cols)).concat(cells.map(function (v) { return v || 0; }));
  }

  root.Abc = {
    solve: solve, generate: generate, hint: hint, violations: violations, looseness: looseness,
    encode: encode, decode: decode, readFile: readFile, writeFile: writeFile,
    puzzleOf: puzzleOf, countsOf: countsOf, neighbours: neighbours, lettersFor: lettersFor, randomGrid: randomGrid
  };
  if (typeof module !== 'undefined') module.exports = root.Abc;
})(typeof window !== 'undefined' ? window : {});
