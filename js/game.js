/*
 * Общий игровой экран: поле, ввод, заметки, отмена, проверка, подсказки, свои условия.
 * Правила конкретной головоломки приходят в rules, см. ends-page.js и abc-page.js.
 *
 * Поле: клетки 0..n-1, условия на строках и столбцах с отрицательными номерами
 * (слева и сверху) и с номерами от n (справа и снизу).
 */
window.startGame = function (rules) {
  'use strict';

  var LEVELS = ['Лёгкая', 'Средняя', 'Сложная'];

  document.getElementById('game').innerHTML =
    '<div class="bar" id="playBar">' +
      '<div class="sizes" id="sizes" role="group" aria-label="Размер поля"></div>' +
      '<div class="sizes" id="levels" role="group" aria-label="Сложность"></div>' +
      '<button class="main" id="new">Новая задача</button><button id="own">Свои условия</button>' +
    '</div>' +
    '<div class="bar" id="editBar" hidden>' +
      '<div class="sizes" id="editSizes" role="group" aria-label="Размер поля"></div>' +
      '<button class="main" id="ready">Проверить и играть</button><button id="clear">Очистить</button><button id="cancel">Отмена</button>' +
    '</div>' +
    '<div class="game">' +
      '<div class="board" id="board" role="grid" aria-label="Поле головоломки"></div>' +
      '<div class="panel">' +
        '<div class="status"><span id="message" role="status"></span><button id="messageAction" hidden></button></div>' +
        '<div class="keys digits" id="digits"></div><div class="keys" id="tools"></div>' +
        '<div class="actions" id="actions">' +
          '<button id="check">Проверить</button><button id="hint">Подсказка</button>' +
          '<button id="reveal">Показать решение</button><button id="restart">Начать заново</button>' +
          '<button id="share">Скопировать ссылку</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  var $ = function (id) { return document.getElementById(id); };
  var game = null;   // { puzzle, solution, cells, notes, undo, redo, over }
  var draft = null;  // свои условия: { puzzle, shown } или null
  var sel = { r: 0, c: 0 };
  var marks = { bad: {}, hint: null };
  var noteMode = false;
  var size = rules.defaultSize, level = 0;
  var busy = false;

  function key(r, c) { return r + ',' + c; }
  function at(r, c) { return r * game.puzzle.n + c; }
  function current() { return draft ? draft.puzzle : game.puzzle; }
  function rowsOf(cells) {
    var out = [], n = game.puzzle.n;
    for (var r = 0; r < n; r++) out.push(cells.slice(r * n, r * n + n));
    return out;
  }
  function plural(n, forms) {
    var d = n % 10, h = n % 100;
    return n + ' ' + forms[d === 1 && h !== 11 ? 0 : d > 1 && d < 5 && (h < 12 || h > 14) ? 1 : 2];
  }

  function say(text, label, action) {
    $('message').textContent = text;
    var b = $('messageAction');
    b.hidden = !label;
    b.textContent = label || '';
    b.onclick = action || null;
  }

  // --- партия ---

  function newGame(puzzle, solution, cells) {
    var total = puzzle.n * puzzle.n, none = [], notes = [];
    for (var i = 0; i < total; i++) { none.push(null); notes.push(0); }
    return { puzzle: puzzle, solution: solution, cells: cells || none, notes: notes, undo: [], redo: [], over: false };
  }

  function start(next) {
    game = next;
    draft = null;
    size = game.puzzle.n;
    sel = { r: 0, c: 0 };
    marks = { bad: {}, hint: null };
    try { history.replaceState(null, '', '#' + rules.encode(game.puzzle)); } catch (e) { /* открыто как файл */ }
    save();
    build();
  }

  function snapshot() { return { cells: game.cells.slice(), notes: game.notes.slice(), over: game.over }; }

  function change(fn) {
    game.undo.push(snapshot());
    game.redo = [];
    fn();
    marks.hint = null;
    save();
    paint();
  }

  function travel(from, to) {
    if (!from.length) return;
    to.push(snapshot());
    var s = from.pop();
    game.cells = s.cells; game.notes = s.notes; game.over = s.over;
    marks = { bad: {}, hint: null };
    say('');
    save();
    paint();
  }

  function save() {
    try {
      localStorage.setItem(rules.store, JSON.stringify({
        code: rules.encode(game.puzzle), cells: game.cells, notes: game.notes, over: game.over, level: level
      }));
    } catch (e) { /* хранилище недоступно: играть можно и без него */ }
  }

  function saved() {
    try {
      var s = JSON.parse(localStorage.getItem(rules.store)), total = s.cells.length;
      var p = rules.decode(s.code);
      var ok = p && total === p.n * p.n && s.notes.length === total && s.cells.every(function (v) {
        return v === null || (Number.isInteger(v) && v >= 0 && v <= p.g);
      }) && s.notes.every(Number.isInteger);
      return ok ? s : null;
    } catch (e) { return null; }
  }

  // Партия по строке из ссылки. null, если условия негодные.
  function fromCode(code) {
    var p = rules.decode(code);
    if (!p) return null;
    var res = rules.solve(p, 2, 5000);
    if (res.solutions.length !== 1 || !res.complete) return null;
    var g = newGame(p, res.solutions[0]), s = saved();
    if (s && s.code === code) { g.cells = s.cells; g.notes = s.notes; g.over = !!s.over; }
    return g;
  }

  function cellsLeft() {
    var left = 0;
    game.solution.forEach(function (row, r) {
      row.forEach(function (v, c) { if (v && game.cells[at(r, c)] !== v) left++; });
    });
    return left;
  }

  function mistakes() {
    var bad = {};
    game.cells.forEach(function (v, i) {
      var r = Math.floor(i / game.puzzle.n), c = i % game.puzzle.n;
      if (v !== null && v !== game.solution[r][c]) bad[key(r, c)] = true;
    });
    return bad;
  }

  function put(v) {
    if (game.over || busy) return;
    var i = at(sel.r, sel.c);
    if (noteMode && v !== null) {
      if (game.cells[i] !== null) return;
      change(function () { game.notes[i] ^= 1 << v; });
      say('');
      return;
    }
    if (game.cells[i] === v && (v !== null || !game.notes[i])) {
      if (v === null) return;
      v = null; // повторное нажатие стирает
    }
    change(function () {
      game.cells[i] = v;
      if (v === null) game.notes[i] = 0;
      delete marks.bad[key(sel.r, sel.c)];
      // Там, где эта цифра или буква теперь невозможна, убираем её из заметок.
      if (v) rules.peers(game.puzzle.n, sel.r, sel.c).forEach(function (q) { game.notes[at(q[0], q[1])] &= ~(1 << v); });
    });
    say('');
    if (!cellsLeft() && !Object.keys(mistakes()).length) {
      game.over = true;
      save();
      paint();
      say('Решено! ' + rules.words.solved, 'Ещё одну', create);
    } else if (!cellsLeft() || game.cells.every(function (x) { return x !== null; })) {
      say('Поле заполнено, но где-то есть ошибка.', 'Показать', check);
    }
  }

  function create() {
    if (busy) return;
    var before = game, n = size;
    busy = true;
    say('Составляю задачу…');
    paint();
    setTimeout(function () {
      var made = rules.generate(n, level);
      busy = false;
      if (!made) {
        paint();
        say('Не получилось составить задачу. Попробуйте ещё раз.', 'Повторить', create);
        return;
      }
      start(newGame(made.puzzle, made.solution));
      var worth = before && !before.over && before.cells.some(function (v) { return v !== null; });
      if (worth) say('Новая задача готова.', 'Вернуть прежнюю', function () { start(before); say('Прежняя задача на месте.'); });
      else say(rules.words.start);
    }, 30);
  }

  function check() {
    marks.bad = mistakes();
    marks.hint = null;
    var n = Object.keys(marks.bad).length, left = cellsLeft();
    paint();
    if (n) say('Неверно: ' + plural(n, ['клетка', 'клетки', 'клеток']) + ', отмечено красным.');
    else if (left) say('Пока всё верно. Осталось поставить ' + plural(left, rules.words.symbol) + '.');
    else say('Всё верно!');
  }

  function hint() {
    var wrong = Object.keys(mistakes());
    if (wrong.length) {
      marks.bad = {};
      marks.bad[wrong[0]] = true;
      var rc = wrong[0].split(',');
      sel = { r: +rc[0], c: +rc[1] };
      marks.hint = null;
      paint();
      say('Сначала исправьте эту клетку: в ней ошибка.');
      return;
    }
    var h = rules.hint(game.puzzle, rowsOf(game.cells), game.solution);
    if (!h) return;
    marks.hint = h;
    marks.bad = {};
    sel = { r: h.r, c: h.c };
    paint();
    var what = h.v ? 'здесь может стоять только ' + rules.text(h.v) : 'эта клетка может быть только пустой';
    var row = h.by === 'row', line = row ? 'строку ' + (h.r + 1) : 'столбец ' + (h.c + 1);
    var why = h.by === 'solution' ? 'Из решения: ' + what + '.'
      : h.depth === 1 ? 'Посмотрите на ' + line + ': ' + what + '.'
      : h.depth === 2 ? 'Сопоставьте ' + line + ' с числами на краях ' + (row ? 'столбцов' : 'строк') + ': ' + what + '.'
      : 'Здесь нужна цепочка в несколько шагов. Начните со ' + (row ? 'строки ' + (h.r + 1) : 'столбца ' + (h.c + 1)) + ': ' + what + '.';
    say(why, 'Поставить', function () {
      var notes = noteMode;
      sel = { r: h.r, c: h.c };
      noteMode = false;
      put(h.v);
      noteMode = notes;
      paint();
    });
  }

  function reveal() {
    change(function () {
      game.cells = [].concat.apply([], game.solution);
      game.over = true;
      marks.bad = {};
    });
    say('Это решение.', 'Вернуться к игре', function () { travel(game.undo, game.redo); });
  }

  function restart() {
    change(function () {
      game.cells = game.cells.map(function () { return null; });
      game.notes = game.notes.map(function () { return 0; });
      game.over = false;
      marks.bad = {};
    });
    say('Поле очищено.', 'Вернуть', function () { travel(game.undo, game.redo); });
  }

  function share() {
    var url = location.href.split('#')[0] + '#' + rules.encode(game.puzzle);
    var shown = function () { say('Ссылка на задачу: ' + url); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { say('Ссылка на эту задачу скопирована.'); }, shown);
    else shown();
  }

  // --- свои условия ---

  function openDraft(puzzle, text) {
    draft = { puzzle: puzzle, shown: null };
    marks = { bad: {}, hint: null };
    var first = clueOrder()[0];
    sel = { r: first[0], c: first[1] };
    build();
    say(text || rules.words.draft);
  }

  // Порядок ввода: сверху по столбцам, слева по строкам, потом справа и снизу.
  function clueOrder() {
    var p = current(), n = p.n, before = rules.before(p), out = [], i, k;
    for (i = 0; i < n; i++) for (k = -before; k < 0; k++) out.push([k, i]);
    for (i = 0; i < n; i++) for (k = -before; k < 0; k++) out.push([i, k]);
    for (k = 0; k < rules.after; k++) for (i = 0; i < n; i++) out.push([i, n + k]);
    for (k = 0; k < rules.after; k++) for (i = 0; i < n; i++) out.push([n + k, i]);
    return out;
  }

  function nextClue() {
    var order = clueOrder(), i = 0;
    while (order[i][0] !== sel.r || order[i][1] !== sel.c) i++;
    var to = order[(i + 1) % order.length];
    select(to[0], to[1]);
  }

  function putClue(v) {
    rules.clue(draft.puzzle, sel.r, sel.c).set(v);
    draft.shown = null;
    say('');
    if (v === null) paint(); else nextClue();
  }

  function ready() {
    var problem = rules.draftProblem ? rules.draftProblem(draft.puzzle) : '';
    if (problem) { say(problem); return; }
    say('Ищу решение…');
    setTimeout(function () {
      if (!draft) return;
      var res = rules.solve(draft.puzzle, 2, 5000), found = res.solutions;
      if (found.length === 1 && res.complete) {
        start(newGame(draft.puzzle, found[0]));
        say('Решение одно, можно играть.');
      } else if (found.length > 1) {
        say('Решений больше одного. Добавьте числа по краям.', 'Показать одно', function () {
          draft.shown = found[0];
          paint();
          say('Одно из возможных решений.');
        });
      } else if (res.complete) say('У этих условий нет решения. Проверьте числа.');
      else say('За 5 секунд разобраться не удалось. Добавьте чисел по краям.');
    }, 30);
  }

  // --- отрисовка ---

  function build() {
    var p = current(), n = p.n, before = rules.before(p), after = rules.after, board = $('board');
    var edge = 'calc(var(--cell) * ' + rules.ratio + ')';
    var tracks = 'repeat(' + before + ', ' + edge + ') repeat(' + n + ', var(--cell))' + (after ? ' repeat(' + after + ', ' + edge + ')' : '');
    board.style.setProperty('--tracks', n + (before + after) * rules.ratio);
    board.style.gridTemplateColumns = board.style.gridTemplateRows = tracks;
    board.textContent = '';
    for (var r = -before; r < n + after; r++) {
      var row = document.createElement('div');
      row.setAttribute('role', 'row');
      row.style.display = 'contents';
      for (var c = -before; c < n + after; c++) {
        var el = document.createElement('div');
        var edgeR = r < 0 || r >= n, edgeC = c < 0 || c >= n;
        if (!(edgeR && edgeC)) {
          el.dataset.pos = key(r, c);
          el.setAttribute('role', edgeR || edgeC ? 'rowheader' : 'gridcell');
        } else if (rules.heading) {
          el.textContent = rules.heading(p, r, c);
          el.className = 'heading';
        }
        row.appendChild(el);
      }
      board.appendChild(row);
    }

    $('digits').textContent = $('tools').textContent = '';
    var add = function (where, id, text, label, fn) {
      var b = document.createElement('button');
      b.id = id; b.textContent = text;
      if (where === 'digits') b.className = 'digit';
      if (label) b.setAttribute('aria-label', label);
      b.onclick = fn;
      $(where).appendChild(b);
    };
    var keys = draft ? rules.clueKeys(p) : rules.cellKeys(p);
    $('digits').style.setProperty('--n', keys.length);
    keys.forEach(function (v) {
      if (draft) add('digits', 'key' + v, String(v), '', function () { putClue(v); });
      else add('digits', 'key' + v, rules.text(v), v ? '' : 'Пустая клетка', function () { put(v); });
    });
    add('tools', 'keyErase', 'Стереть', '', function () { draft ? putClue(null) : put(null); });
    if (draft) add('tools', 'keyNext', 'Дальше', 'Перейти к следующему числу', nextClue);
    else {
      add('tools', 'keyNotes', 'Заметки', '', function () { noteMode = !noteMode; paint(); });
      add('tools', 'keyUndo', 'Отменить', '', function () { travel(game.undo, game.redo); });
      add('tools', 'keyRedo', 'Вернуть', '', function () { travel(game.redo, game.undo); });
    }

    $('playBar').hidden = !!draft;
    $('editBar').hidden = !draft;
    $('actions').hidden = !!draft;
    board.classList.toggle('editing', !!draft);
    $('summary').textContent = rules.summary(p);
    paint();
  }

  function paint() {
    var p = current(), n = p.n, h = marks.hint;
    var board = draft ? null : rowsOf(game.cells);
    document.querySelectorAll('#board [data-pos]').forEach(function (el) {
      var rc = el.dataset.pos.split(','), r = +rc[0], c = +rc[1];
      var isClue = r < 0 || c < 0 || r >= n || c >= n, here = r === sel.r && c === sel.c;
      var cls = [isClue ? 'clue' : 'cell'], label;
      if (here) cls.push('picked');
      else if (!draft && (r === sel.r || c === sel.c)) cls.push('near');
      if (h && !here && ((h.by === 'row' && r === h.r) || (h.by === 'col' && c === h.c))) cls.push('hinted');
      if (isClue) {
        var clue = rules.clue(p, r, c);
        el.textContent = clue.value === null ? '' : clue.value;
        label = clue.label + ': ' + (clue.value === null ? 'неизвестно' : clue.value);
        var state = board && rules.clueState ? rules.clueState(p, board, r, c) : '';
        if (state) cls.push(state);
      } else {
        if (r === 0) cls.push('top');
        if (c === 0) cls.push('left');
        if (r === n - 1) cls.push('bottom');
        if (c === n - 1) cls.push('right');
        var value = draft ? (draft.shown ? draft.shown[r][c] : null) : game.cells[at(r, c)];
        var notes = draft ? 0 : game.notes[at(r, c)];
        el.textContent = value === null ? '' : rules.text(value);
        if (value === 0) cls.push('blank');
        if (value === null && notes) el.appendChild(noteBox(notes, rules.cellKeys(p)));
        if (marks.bad[key(r, c)]) cls.push('bad');
        label = 'Строка ' + (r + 1) + ', столбец ' + (c + 1) + ': ' +
          (value ? rules.text(value) : value === 0 ? 'пусто' : 'не заполнено') + (marks.bad[key(r, c)] ? ', ошибка' : '');
      }
      el.className = cls.join(' ');
      el.setAttribute('aria-label', label);
      el.tabIndex = here ? 0 : -1;
      if (here) el.setAttribute('aria-selected', 'true'); else el.removeAttribute('aria-selected');
    });

    var press = function (id, on) {
      [].forEach.call($(id).children, function (b, i) { b.setAttribute('aria-pressed', on(i)); b.disabled = busy; });
    };
    press('sizes', function (i) { return rules.sizes[i] === size; });
    press('editSizes', function (i) { return rules.sizes[i] === n; });
    press('levels', function (i) { return i === level; });
    // Фокус внутри поля всегда на выбранной клетке.
    var active = document.activeElement;
    if (active && active.dataset.pos && active.dataset.pos !== key(sel.r, sel.c)) focusCell();
    if (rules.painted) rules.painted(draft ? null : game, busy);
    $('new').disabled = $('own').disabled = busy;
    if (draft) return;
    $('keyNotes').setAttribute('aria-pressed', noteMode);
    $('keyUndo').disabled = busy || !game.undo.length;
    $('keyRedo').disabled = busy || !game.redo.length;
    ['check', 'hint', 'reveal'].forEach(function (id) { $(id).disabled = busy || game.over; });
    $('restart').disabled = $('share').disabled = busy;
  }

  function noteBox(mask, keys) {
    var box = document.createElement('div');
    box.className = 'notes';
    keys.forEach(function (v) {
      var s = document.createElement('span');
      s.textContent = mask >> v & 1 ? rules.text(v) : '';
      box.appendChild(s);
    });
    return box;
  }

  // --- ввод ---

  function isSpot(r, c) {
    var p = current(), n = p.n, before = rules.before(p), last = n + rules.after - 1;
    var edgeR = r < 0 || r >= n, edgeC = c < 0 || c >= n;
    if (r < -before || c < -before || r > last || c > last) return false;
    return draft ? edgeR !== edgeC : !edgeR && !edgeC;
  }

  function move(dr, dc) {
    var r = sel.r, c = sel.c;
    for (var i = 0; i < 20; i++) {
      r += dr; c += dc;
      if (isSpot(r, c)) { select(r, c); return; }
    }
  }

  function focusCell() {
    document.querySelector('[data-pos="' + key(sel.r, sel.c) + '"]').focus({ preventScroll: true });
  }

  function select(r, c) {
    sel = { r: r, c: c };
    paint();
    focusCell();
  }

  $('board').addEventListener('click', function (e) {
    var el = e.target.closest('[data-pos]');
    if (!el || busy) return;
    var rc = el.dataset.pos.split(',');
    if (isSpot(+rc[0], +rc[1])) select(+rc[0], +rc[1]);
  });

  document.addEventListener('keydown', function (e) {
    if (busy || !game) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !draft) {
      e.preventDefault();
      e.shiftKey ? travel(game.redo, game.undo) : travel(game.undo, game.redo);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var onControl = e.target.closest('button, input, a');
    var arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    var act = null, p = current(), v;
    if (arrows[e.key]) act = function () { move(arrows[e.key][0], arrows[e.key][1]); };
    else if (e.key === 'Backspace' || e.key === 'Delete') act = function () { draft ? putClue(null) : put(null); };
    else if (e.key === ' ' && onControl) return;
    else if (draft) {
      if (e.key === ' ') act = nextClue;
      else if (/^\d$/.test(e.key) && rules.clueKeys(p).indexOf(+e.key) >= 0) act = function () { putClue(+e.key); };
    } else if (e.code === 'KeyN') act = function () { noteMode = !noteMode; paint(); };
    else {
      v = rules.keyValue(e);
      if (v !== undefined && rules.cellKeys(p).indexOf(v) >= 0) act = function () { put(v); };
    }
    if (!act) return;
    e.preventDefault();
    act();
  });

  function segment(id, labels, fn) {
    labels.forEach(function (text, i) {
      var b = document.createElement('button');
      b.textContent = text;
      b.onclick = function () { if (!busy) fn(i); };
      $(id).appendChild(b);
    });
  }
  var sizeNames = rules.sizes.map(function (n) { return n + '×' + n; });
  segment('sizes', sizeNames, function (i) { size = rules.sizes[i]; create(); });
  segment('editSizes', sizeNames, function (i) { openDraft(rules.empty(rules.sizes[i])); });
  segment('levels', LEVELS, function (i) { level = i; create(); });
  $('new').onclick = create;
  $('own').onclick = function () { openDraft(rules.empty(size)); };
  $('clear').onclick = function () { openDraft(rules.empty(draft.puzzle.n)); };
  $('cancel').onclick = function () { draft = null; sel = { r: 0, c: 0 }; build(); say(''); };
  $('ready').onclick = ready;
  $('check').onclick = check;
  $('hint').onclick = hint;
  $('reveal').onclick = reveal;
  $('restart').onclick = restart;
  $('share').onclick = share;
  if (rules.extra) rules.extra({
    actions: $('actions'), say: say, openDraft: openDraft,
    play: function (puzzle, solution, cells) { start(newGame(puzzle, solution, cells)); },
    game: function () { return game; }
  });

  function open() {
    var code = location.hash.slice(1), s = saved();
    if (s && LEVELS[s.level]) level = s.level;
    var g = code && fromCode(code), broken = code && !g;
    if (!g && s) g = fromCode(s.code);
    if (!g) {
      var made = rules.generate(rules.defaultSize, 0);
      g = newGame(made.puzzle, made.solution);
    }
    start(g);
    if (broken) say('Ссылка с ошибкой: у такой задачи нет единственного решения. Открыта другая.');
    else if (g.over) say('Эта задача уже решена.', 'Ещё одну', create);
    else say(rules.words.start);
  }

  window.addEventListener('hashchange', function () {
    if (location.hash.slice(1) !== rules.encode(game.puzzle)) open();
  });
  open();
};
