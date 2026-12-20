var MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function fmt(d) {
  var p = d.split('-');
  return p[2] + ' ' + MONTHS[parseInt(p[1], 10) - 1] + ' ' + p[0];
}
function pad(x) { return x < 10 ? '0' + x : '' + x; }
function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
var BOARDS = [
  { id: 'board', name: 'Board', buckets: [ { id: 'inbox', name: 'Inbox' }, { id: 'open', name: 'Open' }, { id: 'doing', name: 'Doing' }, { id: 'done', name: 'Done' } ] },
  { id: 'dropped', name: 'Dropped', buckets: [ { id: 'dropped', name: 'Dropped' } ] }
];
var BUCKET_NAMES = { inbox: 'Inbox', open: 'Open', doing: 'Doing', done: 'Done', dropped: 'Dropped' };
var PRIOS = ['Unset', 'Low', 'Medium', 'High', 'Urgent', 'DO NOW'];
var CLIPS = { 3: '#d9822b', 4: '#c0392b', 5: '#c0392b' };
function parseDesc(text) {
  var blocks = [], para = [];
  function flush() { if (para.length) { blocks.push({ isPara: true, isCheck: false, text: para.join('\n') }); para = []; } }
  (text || '').split('\n').forEach(function (line, i) {
    var m = line.match(/^\s*[-*] \[( |x|X)\] (.*)$/);
    if (m) { flush(); blocks.push({ isPara: false, isCheck: true, text: m[2], checked: m[1] !== ' ', line: i }); }
    else if (line.trim() === '') { flush(); }
    else { para.push(line); }
  });
  flush();
  return blocks;
}
var STAMPS = { inbox: 'Received', open: 'Shelved', doing: 'On loan', done: 'Completed', dropped: 'Withdrawn' };
function boardOf(bucket) { return bucket === 'dropped' ? 'dropped' : 'board'; }
var SEED = [
  { id: 221, bucket: 'inbox', title: 'Find a replacement for the broken balcony lamp.', created: '2026-11-28', est: '1 h', priority: 3, labels: ['Household', 'Balcony'], description: 'The solar one gave up in October. Something warm-white, weatherproof, ideally with a timer.', comments: [], history: [['2026-11-28', 'Created.']] },
  { id: 226, bucket: 'inbox', title: 'Back up the old laptop before selling it.', created: '2026-12-02', est: '2 h', priority: 2, labels: ['Tech'], description: 'Before it goes on the classifieds:\n- [x] Copy the home folder to the NAS\n- [ ] Export the browser bookmarks\n- [ ] Wipe the disk properly', comments: [['2026-12-03', 'check the photos folder twice']], history: [['2026-12-02', 'Created.']] },
  { id: 230, bucket: 'inbox', title: 'Look into a better bike lock.', created: '2026-12-09', est: '30 min', priority: 1, labels: ['Bike'], description: 'Folding lock or a heavy chain? Compare weight and how it mounts on the frame.', comments: [], history: [['2026-12-09', 'Created.']] },
  { id: 142, bucket: 'open', title: 'Replace the silicone seal around the bathtub.', created: '2026-03-14', est: '2 h', priority: 1, labels: ['Household', 'Bathroom', 'Repairs'], description: 'Old seal is greying at the corners.\n- [x] Buy mould-resistant white silicone\n- [ ] Scraper and masking tape\n- [ ] Remove the old bead completely', comments: [['2026-09-02', 'wait for the DIY store sale']], history: [['2026-03-14', 'Created.'], ['2026-03-20', 'Refiled to Open.'], ['2026-09-02', 'Retyped.']] },
  { id: 171, bucket: 'open', title: 'Oil the wooden cutting boards.', created: '2026-05-08', est: '30 min', priority: 1, labels: ['Kitchen', 'Maintenance'], description: 'Two thin coats of food-safe mineral oil, dry overnight. Sand the big board lightly first.', comments: [], history: [['2026-05-08', 'Created.'], ['2026-05-09', 'Refiled to Open.']] },
  { id: 188, bucket: 'open', title: 'Sort the drawer of old cables.', created: '2026-06-21', est: '1 h', priority: 1, labels: ['Household', 'Decluttering'], description: 'Keep one of each kind and label the chargers. The rest goes to the recycling centre.', comments: [['2026-07-30', 'who still owns Mini-USB?']], history: [['2026-06-21', 'Created.'], ['2026-07-30', 'Refiled to Open.']] },
  { id: 215, bucket: 'open', title: 'Repot the big monstera.', created: '2026-10-03', est: '45 min', priority: 1, labels: ['Plants'], description: 'Next pot size up, about 30 cm, with fresh chunky soil mix. Best done in spring; until then just leave it be.', comments: [['2026-10-04', 'not before March!']], history: [['2026-10-03', 'Created.'], ['2026-10-04', 'Refiled to Open.']] },
  { id: 167, bucket: 'doing', title: 'Rip the remaining CDs to FLAC.', created: '2026-04-02', est: '6 h', priority: 4, labels: ['Music', 'Archive'], description: 'About forty discs left on the lower shelf. Tag them before copying to the server.\n- [x] Jazz shelf\n- [ ] Classical\n- [ ] Everything else', comments: [['2026-08-11', 'jazz shelf done, classical next']], history: [['2026-04-02', 'Created.'], ['2026-05-19', 'Refiled to Doing.']] },
  { id: 203, bucket: 'doing', title: 'Try a recipe for rye crackers.', created: '2026-08-15', est: '1.5 h', priority: 0, labels: ['Kitchen', 'Baking'], description: 'Thin, seeded, baked until crisp. Could use up the leftover rye flour from the pantry.', comments: [], history: [['2026-08-15', 'Created.'], ['2026-12-06', 'Refiled to Doing.']] },
  { id: 119, bucket: 'done', title: 'Descale the kettle.', created: '2026-02-11', est: '20 min', priority: 1, labels: ['Kitchen'], description: 'Citric acid, let it sit, boil twice with fresh water afterwards.', comments: [], history: [['2026-02-11', 'Created.'], ['2026-11-30', 'Refiled to Done.']] },
  { id: 131, bucket: 'done', title: 'Replace the hallway light bulb.', created: '2026-03-02', est: '10 min', priority: 1, labels: ['Household'], description: 'E27, warm white, not brighter than the old one.', comments: [['2026-12-01', 'finally']], history: [['2026-03-02', 'Created.'], ['2026-12-01', 'Refiled to Done.']] },
  { id: 98, bucket: 'dropped', title: 'Build a shelf for the record player from scrap wood.', created: '2025-11-20', est: '1 day', priority: 1, labels: ['Household', 'DIY'], description: 'Two boards, four legs, something solid enough to stop the needle from skipping.', comments: [['2026-04-12', 'bought one instead']], history: [['2025-11-20', 'Created.'], ['2026-04-12', 'Withdrawn to Dropped.']] },
  { id: 105, bucket: 'dropped', title: 'Learn to juggle three balls.', created: '2026-01-05', est: '???', priority: 0, labels: ['Fun'], description: 'Start with two, then the cascade. Ten minutes a day.', comments: [['2026-06-30', 'maybe never']], history: [['2026-01-05', 'Created.'], ['2026-06-30', 'Withdrawn to Dropped.']] }
];
var START = JSON.parse(JSON.stringify(SEED));
function callNumber(t) {
  var pre = (t.labels[0] || 'GEN').slice(0, 3).toUpperCase();
  var cut = (t.title.charAt(0) || 'X').toUpperCase() + (10 + (t.id % 89));
  return { stacked: pre + '\n' + t.id + '\n' + cut, inline: pre + ' ' + t.id + ' ' + cut };
}
class Component extends DCLogic {
  renderVals() {
    var s = this.state || {};
    var self = this;
    var tasks = s.tasks || START;
    var boardId = s.board || 'board';
    var board = BOARDS[boardId === 'dropped' ? 1 : 0];
    var bucket = s.bucket || board.buckets[0].id;
    var list = tasks.filter(function (t) { return t.bucket === bucket; });
    var n = list.length;
    var pos = Math.min(s.pos || 0, Math.max(n - 1, 0));
    var t = n ? list[pos] : null;
    var flipped = !!s.flipped;
    var editing = !!s.editing;
    var tick = (s.tick || 0) + 1;
    var ab = tick % 2 ? 'A' : 'B';
    var dragX = s.dx || 0;
    var base = { flipped: false, editing: false, sheet: false, dx: 0, dragging: false, tick: tick };
    function set(extra) { var o = {}; var k; for (k in base) o[k] = base[k]; for (k in extra) o[k] = extra[k]; self._x = null; self.setState(o); }
    function go(k, dir) { if (!n) return; set({ pos: (k + n) % n, anim: 'anim-' + dir + ab }); }
    function turn() { if (!t) return; set({ flipped: !flipped, anim: 'anim-flip' + ab }); }
    function showToast(msg) {
      var id = (self._toastId || 0) + 1; self._toastId = id;
      setTimeout(function () { if (self._toastId === id) self.setState({ toast: '' }); }, 2800);
      return msg;
    }
    function update(fn) { return tasks.map(function (x) { return x.id === t.id ? fn(JSON.parse(JSON.stringify(x))) : x; }); }
    function moveTo(target) {
      if (!t || target === t.bucket) return;
      var verb = target === 'dropped' ? 'Withdrawn to Dropped.' : (t.bucket === 'dropped' ? 'Restored to ' + BUCKET_NAMES[target] + '.' : 'Refiled to ' + BUCKET_NAMES[target] + '.');
      var next = update(function (x) { x.bucket = target; x.history.push([today(), verb]); return x; });
      var msg = target === 'dropped' ? 'Card #' + t.id + ' withdrawn to Dropped.' : 'Card #' + t.id + (t.bucket === 'dropped' ? ' restored to Board › ' : ' refiled to ') + BUCKET_NAMES[target] + '.';
      set({ tasks: next, pos: Math.min(pos, Math.max(n - 2, 0)), anim: 'anim-next' + ab, toast: showToast(msg) });
    }
    var card = null;
    if (t) {
      var cn = callNumber(t);
      var blocks = parseDesc(t.description);
      var checks = blocks.filter(function (b) { return b.isCheck; });
      var last = t.history[t.history.length - 1];
      var note = t.comments.length ? t.comments[t.comments.length - 1][1] : '';
      card = {
        id: t.id, title: t.title, description: t.description, priority: PRIOS[t.priority], prioValue: String(t.priority),
        hasClip: !!CLIPS[t.priority], clip: CLIPS[t.priority] || 'transparent', doNow: t.priority === 5,
        call: cn.stacked, callInline: cn.inline, note: note,
        imprint: board.name + ' › ' + BUCKET_NAMES[t.bucket] + ', ' + t.created.slice(0, 4) + '. — est. ' + t.est + '.' + (checks.length ? ' Checklist ' + checks.filter(function (b) { return b.checked; }).length + '/' + checks.length + '.' : ''),
        tracings: t.labels.map(function (l, k) { return (k + 1) + '. ' + l + '.'; }).join(' ') + ' I. Title.',
        stampText: STAMPS[t.bucket] + '\n' + fmt(t.bucket === 'inbox' ? t.created : last[0]),
        withdrawn: t.bucket === 'dropped', normalStamp: t.bucket !== 'dropped'
      };
    }
    var onBoard = boardId === 'board';
    return {
      stampInk: this.props.stampInk ?? '#5e3a86',
      cabinetName: board.name.toUpperCase(),
      drawerName: BUCKET_NAMES[bucket],
      counter: n ? 'Card ' + (pos + 1) + ' of ' + n : 'Empty drawer',
      boardTabs: BOARDS.map(function (b) {
        return { name: b.name, selected: b.id === boardId, other: b.id !== boardId, pick: function () { if (b.id !== boardId) set({ board: b.id, bucket: b.buckets[0].id, pos: 0, anim: 'anim-next' + ab }); } };
      }),
      drawers: board.buckets.map(function (bk) {
        var c = tasks.filter(function (x) { return x.bucket === bk.id; }).length;
        return { name: bk.name, count: c, selected: bk.id === bucket, other: bk.id !== bucket, pick: function () { if (bk.id !== bucket) set({ bucket: bk.id, pos: 0, anim: 'anim-next' + ab }); } };
      }),
      tabs: list.map(function (x, k) {
        return { hasClip: !!CLIPS[x.priority], clip: CLIPS[x.priority] || 'transparent', num: '#' + x.id, short: x.title.length > 22 ? x.title.slice(0, 20) + '…' : x.title, selected: k === pos, other: k !== pos, pick: function () { if (k !== pos) go(k, k > pos ? 'next' : 'prev'); } };
      }),
      hasCard: !!t, noCard: !t,
      card: card || {},
      showFront: !!t && !flipped && !editing,
      showBack: !!t && flipped && !editing,
      showEdit: !!t && editing,
      anim: s.anim || '',
      dragX: dragX,
      dragRot: Math.round(dragX / 2.5) / 10,
      dragTransition: s.dragging ? 'none' : 'transform 220ms cubic-bezier(.2,.8,.2,1)',
      flipLabel: flipped ? 'Front' : 'Turn over',
      prev: function () { go(pos - 1, 'prev'); },
      next: function () { go(pos + 1, 'next'); },
      flip: turn,
      down: function (e) {
        if (e.target && e.target.closest && e.target.closest('input,textarea,button,label,select,option')) return;
        self._x = e.clientX; self._y = e.clientY;
        if (e.currentTarget && e.currentTarget.setPointerCapture) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} }
        self.setState({ dragging: true, dx: 0 });
      },
      move: function (e) {
        if (self._x == null) return;
        var dx = e.clientX - self._x, dy = e.clientY - self._y;
        if (Math.abs(dx) > Math.abs(dy)) self.setState({ dx: dx });
      },
      up: function (e) {
        if (self._x == null) return;
        var dx = e.clientX - self._x, dy = e.clientY - self._y;
        self._x = null;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) go(pos + 1, 'next'); else go(pos - 1, 'prev'); }
        else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { turn(); }
        else { self.setState({ dx: 0, dragging: false }); }
      },
      cancel: function () { self._x = null; self.setState({ dx: 0, dragging: false }); },
      history: t ? t.history.slice(-5).map(function (h) { return { date: fmt(h[0]), what: h[1] }; }) : [],
      notes: t ? t.comments.map(function (c) { return { date: fmt(c[0]), text: c[1] }; }) : [],
      hasNotes: !!t && t.comments.length > 0,
      noNotes: !t || t.comments.length === 0,
      noteDraft: s.noteDraft || '',
      onNote: function (e) { self.setState({ noteDraft: e.target.value }); },
      addNote: function (e) {
        if (e && e.preventDefault) e.preventDefault();
        var txt = (s.noteDraft || '').trim();
        if (!t || !txt) return;
        var next = update(function (x) { x.comments.push([today(), txt]); return x; });
        self.setState({ tasks: next, noteDraft: '', toast: showToast('Pencil note added to card #' + t.id + '.') });
      },
      showNotes: function () { if (t) set({ flipped: true, anim: 'anim-flip' + ab }); },
      moveHeading: onBoard ? 'Move to a drawer in “Board”' : 'Restore to a drawer in “Board”',
      sheet: !!s.sheet,
      openSheet: function () { if (t) self.setState({ sheet: true, dx: 0, dragging: false }); },
      closeSheet: function () { self.setState({ sheet: false }); },
      onBoard: onBoard, onDropped: !onBoard,
      moveTargets: BOARDS[0].buckets.map(function (bk) {
        var cur = !!t && t.bucket === bk.id;
        return { name: bk.name, label: onBoard ? bk.name : 'Restore to ' + bk.name, isCurrent: cur, notCurrent: !cur, pick: function () { moveTo(bk.id); } };
      }),
      withdraw: function () { moveTo('dropped'); },
      startEdit: function () { if (t) set({ editing: true, draftTitle: t.title, draftDesc: t.description, anim: 'anim-flip' + ab }); },
      draftTitle: s.draftTitle ?? '',
      draftDesc: s.draftDesc ?? '',
      onTitle: function (e) { self.setState({ draftTitle: e.target.value }); },
      onDesc: function (e) { self.setState({ draftDesc: e.target.value }); },
      cancelEdit: function () { set({ anim: 'anim-flip' + ab }); },
      saveEdit: function (e) {
        if (e && e.preventDefault) e.preventDefault();
        var title = (s.draftTitle || '').trim();
        if (!t || !title) return;
        var desc = (s.draftDesc || '').trim();
        var next = update(function (x) { x.title = title; x.description = desc; x.history.push([today(), 'Retyped.']); return x; });
        set({ tasks: next, anim: 'anim-flip' + ab, toast: showToast('Card #' + t.id + ' retyped.') });
      },
      prioOptions: PRIOS.map(function (p, k) { return { value: String(k), label: p }; }),
      setPrio: function (e) {
        var v = parseInt(e.target.value, 10);
        if (!t || isNaN(v) || v === t.priority) return;
        var next = update(function (x) { x.priority = v; x.history.push([today(), 'Priority set to ' + PRIOS[v] + '.']); return x; });
        self.setState({ tasks: next, toast: showToast('Card #' + t.id + ': priority ' + PRIOS[v] + '.') });
      },
      descBlocks: t ? parseDesc(t.description).map(function (b, k) {
        b.id = 'chk-' + t.id + '-' + k;
        b.toggle = function () {
          var next = update(function (x) {
            var lines = x.description.split('\n');
            lines[b.line] = lines[b.line].replace(/\[( |x|X)\]/, b.checked ? '[ ]' : '[x]');
            x.description = lines.join('\n');
            return x;
          });
          self.setState({ tasks: next });
        };
        return b;
      }) : [],
      toast: s.toast || '',
      hasToast: !!s.toast
    };
  }
}
