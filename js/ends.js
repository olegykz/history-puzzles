/*
 * Ядро головоломок «встречная»: решатель, генератор, подсказки.
 *
 * Поле n×n. В каждой строке и столбце цифры 1..g по одному разу, остальные клетки пустые.
 * Число на краю: k-я цифра, которую встретишь, глядя с этой стороны
 * («Первая встречная»: k = 1, «Вторая встречная»: k = 2). 0 на краю означает «условия нет».
 *
 * Задача: { n, g, k, clues: { t, b, l, r } }, в каждом списке n чисел.
 * Поле: массив строк, 0 = пустая клетка, 1..g = цифра.
 * Работает и в браузере (window.Ends), и в Node (require).
 */
(function (root) {
  'use strict';

  var Core = typeof require === 'function' ? require('./core.js') : root.Core;
  var column = Core.column, transpose = Core.transpose, pick = Core.pick, shuffled = Core.shuffled;
  var cache = {};

  // Цифр в линии: в «Первой» две клетки пустые, во «Второй» одна.
  function digits(n, k) { return n - (k === 2 ? 1 : 2); }

  // Все допустимые строки поля и k-я цифра слева и справа для каждой.
  function lineSet(n, g, k) {
    var key = n + '/' + g + '/' + k;
    if (cache[key]) return cache[key];
    var lines = [], cur = [], left = [n - g];
    for (var d = 1; d <= g; d++) left.push(1);
    (function fill(i) {
      if (i === n) { lines.push(cur.slice()); return; }
      for (var v = 0; v <= g; v++) {
        if (!left[v]) continue;
        left[v]--; cur.push(v);
        fill(i + 1);
        cur.pop(); left[v]++;
      }
    })(0);
    var set = {
      lines: lines,
      head: lines.map(function (l) { return seen(l, k); }),
      tail: lines.map(function (l) { return seen(l.slice().reverse(), k); })
    };
    cache[key] = set;
    return set;
  }

  function seen(line, k) {
    for (var i = 0; i < line.length; i++) if (line[i] && --k === 0) return line[i];
    return 0;
  }

  function cluesOf(grid, k) {
    var c = { t: [], b: [], l: [], r: [] };
    for (var i = 0; i < grid.length; i++) {
      var col = column(grid, i);
      c.t.push(seen(col, k));
      c.b.push(seen(col.reverse(), k));
      c.l.push(seen(grid[i], k));
      c.r.push(seen(grid[i].slice().reverse(), k));
    }
    return c;
  }

  function full(p) { return (1 << (p.g + 1)) - 1; }

  // Варианты каждой линии, подходящие к числам на её краях.
  function domains(p) {
    var set = lineSet(p.n, p.g, p.k), out = [];
    for (var a = 0; a < 2 * p.n; a++) {
      var i = a % p.n;
      var h = a < p.n ? p.clues.l[i] : p.clues.t[i];
      var t = a < p.n ? p.clues.r[i] : p.clues.b[i];
      out.push(set.lines.filter(function (_, q) {
        return (!h || set.head[q] === h) && (!t || set.tail[q] === t);
      }));
    }
    return out;
  }

  function solve(p, limit, maxMs) { return Core.solve(p.n, domains(p), full(p), limit, maxMs); }
  function looseness(p) { return Core.looseness(p.n, domains(p), full(p)); }

  // Нарушения правил на готовом поле; пустой список = решение верное.
  function violations(p, grid) {
    var bad = [], real = cluesOf(grid, p.k), i;
    for (i = 0; i < p.n; i++) {
      [[grid[i], 'row'], [column(grid, i), 'col']].forEach(function (x) {
        for (var d = 1; d <= p.g; d++) {
          if (x[0].filter(function (v) { return v === d; }).length !== 1) bad.push(x[1] + i + ':' + d);
        }
      });
      ['t', 'b', 'l', 'r'].forEach(function (s) {
        if (p.clues[s][i] && p.clues[s][i] !== real[s][i]) bad.push(s + i);
      });
    }
    return bad;
  }

  // --- генератор ---

  // Обменять части двух строк, сохранив оба правила.
  function mixRows(p, grid, rng) {
    var h = grid.map(function (r) { return r.slice(); });
    var a = pick(rng, p.n), b = (a + 1 + pick(rng, p.n - 1)) % p.n, c = pick(rng, p.n), done = {};
    for (;;) {
      var gone = h[a][c], came = h[b][c];
      h[a][c] = came; h[b][c] = gone; done[c] = true;
      var count = h[a].filter(function (v) { return v === came; }).length;
      if (count <= (came ? 1 : p.n - p.g)) return h;
      var next = [];
      for (var j = 0; j < p.n; j++) if (!done[j] && h[a][j] === came) next.push(j);
      if (!next.length) return h;
      c = next[pick(rng, next.length)];
    }
  }

  function randomGrid(p, rng) {
    var base = [], order = [], r, c;
    for (r = 0; r < p.n; r++) order.push(r);
    var rows = shuffled(rng, order), cols = shuffled(rng, order);
    for (r = 0; r < p.n; r++) {
      base.push([]);
      for (c = 0; c < p.n; c++) {
        var v = (rows[r] + cols[c]) % p.n;
        base[r].push(v < p.g ? v + 1 : 0);
      }
    }
    for (var i = 0; i < p.n * 12; i++) {
      base = mixRows(p, base, rng);
      if (i % 2) base = transpose(base);
    }
    return base;
  }

  // Задача со всеми числами, которая решается без догадок (значит, решение единственное).
  function make(o, rng, end) {
    var puzzleOf = function (grid) { return { n: o.n, g: o.g, k: o.k || 1, clues: cluesOf(grid, o.k || 1) }; };
    while (Date.now() < end) {
      var grid = randomGrid(o, rng), score = looseness(puzzleOf(grid)), stuck = 0;
      while (score > 0 && stuck < 150 && Date.now() < end) {
        var next = rng() < 0.5 ? mixRows(o, grid, rng) : transpose(mixRows(o, transpose(grid), rng));
        var s = looseness(puzzleOf(next));
        stuck = s < score ? 0 : stuck + 1;
        if (s <= score) { grid = next; score = s; }
      }
      if (score === 0) return { puzzle: puzzleOf(grid), solution: grid };
    }
    return null;
  }

  function thin(p, share, rng) {
    var spots = [], c = p.clues;
    c = { t: c.t.slice(), b: c.b.slice(), l: c.l.slice(), r: c.r.slice() };
    p = { n: p.n, g: p.g, k: p.k, clues: c };
    ['t', 'b', 'l', 'r'].forEach(function (s) { for (var i = 0; i < p.n; i++) spots.push([s, i]); });
    Core.thinOut(rng, spots, share, function (q) {
      var was = c[q[0]][q[1]];
      c[q[0]][q[1]] = 0;
      return function () { c[q[0]][q[1]] = was; };
    }, function () { return looseness(p) === 0; });
    return p;
  }

  // Новая задача: { n, g, k, level: 0..2, rng, maxMs } -> { puzzle, solution, grade } или null.
  function generate(o) {
    var rng = o.rng || Math.random;
    return Core.leveled(o.level || 0, o.maxMs || 15000,
      function (end) { return make(o, rng, end); },
      function (p, share) { return thin(p, share, rng); },
      function (m) {
        var doms = domains(m.puzzle);
        return Core.grade(m.solution, function (board) { return hint(m.puzzle, board, m.solution, doms); });
      });
  }

  // --- подсказка ---

  // board: строки, null = не решено, 0 = отмечено пустым, 1..g = цифра (всё верное).
  function hint(p, board, solution, doms) {
    var masks = Core.masksOf(board, full(p)), n = p.n;
    // Цифра, уже стоящая в строке или столбце, повториться не может.
    board.forEach(function (row, r) {
      row.forEach(function (v, c) {
        for (var i = 0; v && i < n; i++) {
          if (i !== c) masks[r * n + i] &= ~(1 << v);
          if (i !== r) masks[i * n + c] &= ~(1 << v);
        }
      });
    });
    return Core.hint(n, doms || domains(p), masks, board, solution);
  }

  // --- запись задачи строкой, для ссылок: «8-» и 4·8 цифр: верх, низ, лево, право ---

  function encode(p) {
    return p.n + '-' + p.clues.t.concat(p.clues.b, p.clues.l, p.clues.r).join('');
  }

  function decode(s, k) {
    var m = /^([5-8])-([0-6]+)$/.exec(s);
    if (!m) return null;
    var n = +m[1], g = digits(n, k), d = m[2].split('').map(Number);
    if (d.length !== 4 * n || d.some(function (v) { return v > g; })) return null;
    return { n: n, g: g, k: k || 1, clues: { t: d.slice(0, n), b: d.slice(n, 2 * n), l: d.slice(2 * n, 3 * n), r: d.slice(3 * n) } };
  }

  root.Ends = {
    solve: solve, generate: generate, hint: hint, violations: violations, looseness: looseness,
    cluesOf: cluesOf, digits: digits, encode: encode, decode: decode, randomGrid: randomGrid
  };
  if (typeof module !== 'undefined') module.exports = root.Ends;
})(typeof window !== 'undefined' ? window : {});
