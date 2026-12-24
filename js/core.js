/*
 * Общее ядро головоломок, где условия заданы для строк и столбцов.
 *
 * Линии нумеруются так: 0..n-1 строки, n..2n-1 столбцы. Для каждой линии есть список
 * вариантов заполнения (doms[a], массив массивов). Для каждой клетки есть маска
 * кандидатов: бит v = «здесь может стоять v».
 */
(function (root) {
  'use strict';

  function cellIndex(n, line, j) { return line < n ? line * n + j : j * n + line - n; }
  function digitOf(mask) { return 31 - Math.clz32(mask); }
  function single(mask) { return (mask & (mask - 1)) === 0; }
  function column(grid, c) { return grid.map(function (r) { return r[c]; }); }
  function transpose(grid) { return grid[0].map(function (_, c) { return column(grid, c); }); }

  function filled(count, value) {
    var a = [];
    for (var i = 0; i < count; i++) a.push(value);
    return a;
  }

  // Оставить варианты, совместимые с масками, и собрать, что они допускают. null = противоречие.
  function reduceLine(n, dom, masks, a) {
    var keep = [], union = filled(n, 0), j;
    for (var q = 0; q < dom.length; q++) {
      var l = dom[q];
      for (j = 0; j < n; j++) if (!(masks[cellIndex(n, a, j)] >> l[j] & 1)) break;
      if (j < n) continue;
      keep.push(l);
      for (j = 0; j < n; j++) union[j] |= 1 << l[j];
    }
    return keep.length ? { keep: keep, union: union } : null;
  }

  // Чистая логика без догадок: сужать линии, пока что-то меняется. false = противоречие.
  function propagate(n, doms, masks) {
    var dirty = filled(2 * n, true);
    for (var again = true; again;) {
      again = false;
      for (var a = 0; a < 2 * n; a++) {
        if (!dirty[a]) continue;
        dirty[a] = false;
        var res = reduceLine(n, doms[a], masks, a);
        if (!res) return false;
        doms[a] = res.keep;
        for (var j = 0; j < n; j++) {
          var c = cellIndex(n, a, j);
          if (res.union[j] !== masks[c]) {
            masks[c] = res.union[j];
            dirty[a < n ? n + j : j] = true;
            again = true;
          }
        }
      }
    }
    return true;
  }

  /*
   * Найти до limit решений. complete = false, если поиск оборван по maxMs.
   * nodes === 1 означает, что задача решается одной логикой, без догадок.
   */
  function solve(n, doms, full, limit, maxMs) {
    var end = maxMs ? Date.now() + maxMs : Infinity;
    var out = { solutions: [], nodes: 0, complete: true };
    (function search(doms, masks) {
      if (Date.now() > end) { out.complete = false; return; }
      out.nodes++;
      if (!propagate(n, doms, masks)) return;
      var best = -1, i;
      for (i = 0; i < doms.length; i++) {
        if (doms[i].length > 1 && (best < 0 || doms[i].length < doms[best].length)) best = i;
      }
      if (best < 0) {
        out.solutions.push(doms.slice(0, n).map(function (d) { return d[0].slice(); }));
        return;
      }
      for (i = 0; i < doms[best].length; i++) {
        var d = doms.slice();
        d[best] = [doms[best][i]];
        search(d, masks.slice());
        if (out.solutions.length >= (limit || 2) || !out.complete) return;
      }
    })(doms.slice(), filled(n * n, full));
    return out;
  }

  // Сколько лишних кандидатов остаётся после чистой логики. 0 = решается без догадок.
  function looseness(n, doms, full) {
    var masks = filled(n * n, full), s = -n * n;
    if (!propagate(n, doms.slice(), masks)) return Infinity;
    for (var i = 0; i < masks.length; i++) for (var m = masks[i]; m; m &= m - 1) s++;
    return s;
  }

  /*
   * Клетка с самым коротким выводом. board: строки, null = не решено.
   * masks: кандидаты с учётом того, что на поле уже видно. Возвращает { r, c, v, by, depth }:
   *   by: 'row' | 'col' (какая линия даёт ответ) или 'solution', если логикой не вывести;
   *   depth: 1 = хватает самой линии, 2 = нужны ещё условия пересекающих линий,
   *          больше = цепочка из нескольких шагов;
   *   size: сколько вариантов линии надо держать в уме, чем меньше, тем проще заметить.
   */
  function hint(n, doms, masks, board, solution) {
    var r, c, i;
    doms = doms.slice();
    // Каждый круг все линии сужаются независимо, по итогам предыдущего круга.
    for (var depth = 1, moved = true; moved; depth++) {
      var next = masks.slice(), best = null;
      moved = false;
      for (var a = 0; a < 2 * n; a++) {
        var res = reduceLine(n, doms[a], masks, a);
        if (!res) return fallback();
        doms[a] = res.keep;
        for (var j = 0; j < n; j++) {
          i = cellIndex(n, a, j);
          if ((next[i] & res.union[j]) !== next[i]) { next[i] &= res.union[j]; moved = true; }
          r = Math.floor(i / n); c = i % n;
          if (board[r][c] === null && single(res.union[j]) && (!best || res.keep.length < best.size)) {
            best = { r: r, c: c, v: digitOf(res.union[j]), by: a < n ? 'row' : 'col', size: res.keep.length };
          }
        }
      }
      if (best) return { r: best.r, c: best.c, v: best.v, by: best.by, depth: depth, size: best.size };
      masks = next;
    }
    return fallback();

    function fallback() {
      for (r = 0; r < n; r++) for (c = 0; c < n; c++) {
        if (board[r][c] === null) return { r: r, c: c, v: solution[r][c], by: 'solution', depth: 0 };
      }
      return null;
    }
  }

  // Маски по полю: в решённых клетках один кандидат, в остальных все.
  function masksOf(board, full) {
    return [].concat.apply([], board).map(function (v) { return v === null ? full : 1 << v; });
  }

  function pick(rng, n) { return Math.floor(rng() * n); }

  function shuffled(rng, a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = pick(rng, i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /*
   * Насколько трудно решать задачу человеку: пройти её подсказками от пустого поля.
   * deep: шаги, где одной строки или столбца мало; size: сколько вариантов линии
   * приходится держать в уме на самом трудном из остальных шагов.
   */
  function grade(solution, next) {
    var board = solution.map(function (r) { return r.map(function () { return null; }); });
    var deep = 0, size = 1;
    for (var h; (h = next(board));) {
      board[h.r][h.c] = h.v;
      if (h.depth !== 1) deep++; else size = Math.max(size, h.size);
    }
    return { deep: deep, size: size, score: 2 * deep + Math.log(size) / Math.LN2 };
  }

  /*
   * Задача нужного уровня: 0 лёгкая, 1 средняя, 2 сложная.
   * make(end): задача со всеми условиями { puzzle, solution } или null, если время вышло.
   * thin(puzzle, share): убрать долю share лишних условий. rate(made): см. grade.
   * Берём несколько заготовок и выбираем самую простую, среднюю или самую трудную.
   */
  function leveled(level, maxMs, make, thin, rate) {
    var start = Date.now(), made = [], m;
    while (made.length < 7 && (!made.length || Date.now() - start < 900)) {
      m = make(start + maxMs);
      if (!m) break;
      if (level) m.puzzle = thin(m.puzzle, level / 2);
      m.grade = rate(m);
      made.push(m);
    }
    made.sort(function (a, b) { return a.grade.score - b.grade.score; });
    return made[level === 2 ? made.length - 1 : level ? made.length >> 1 : 0] || null;
  }

  // Убрать лишние условия: drop(spot) убирает и возвращает функцию отмены, ok() = ещё решается.
  function thinOut(rng, spots, share, drop, ok) {
    var undo = [];
    shuffled(rng, spots).forEach(function (spot) {
      var back = drop(spot);
      if (ok()) undo.push(back); else back();
    });
    undo.slice(Math.round(undo.length * share)).forEach(function (back) { back(); });
  }

  root.Core = {
    grade: grade, leveled: leveled, thinOut: thinOut,
    solve: solve, looseness: looseness, hint: hint, masksOf: masksOf, column: column,
    transpose: transpose, filled: filled, pick: pick, shuffled: shuffled
  };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof window !== 'undefined' ? window : {});
