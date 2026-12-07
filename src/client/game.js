// Caseboard for Reddit: the web game's page script, kept as plain JavaScript.
// What changed from the web version: puzzles and answers live on the server. Every tap
// and every "Proceed" goes to /api/action, and the server answers with what the player
// may see (a PublicView). The render code below is the web game's, reading that view.
import { showToast } from '@devvit/web/client';
import { buildResultText, resultRows } from '../shared/game/shareText';
import { formatCountdown, secondsUntilMidnightET } from '../shared/game/dates';

var info = null;         // StateResponse without the view: date, case number, signed in...
var view = null;         // the current PublicView
var localActions = [];   // signed out only: the actions so far, sent with each move
var queue = Promise.resolve();
var pendingTiles = {};
var lastClueSignature = null;
var resultModalShown = false;
var latestStats = null;    // PersonalStats once a case is closed (signed in)
var tutorialChecked = false;

var boardEl = document.getElementById('board');
var cluePanelEl = document.getElementById('cluePanel');
var clueTextEl = document.getElementById('clueText');
var clueIndexLabel = document.getElementById('clueIndexLabel');
var clueDots = document.getElementById('clueDots');
var turnCaption = document.getElementById('turnCaption');
var passBtn = document.getElementById('passBtn');
var logEl = document.getElementById('log');
var historyLabelEl = document.getElementById('historyLabel');
var resultModal = document.getElementById('resultModal');
var resultCloseBtn = document.getElementById('resultCloseBtn');
var resultHeadline = document.getElementById('resultHeadline');
var resultStats = document.getElementById('resultStats');
var shareBtn = document.getElementById('shareBtn');
var postResultBtn = document.getElementById('postResultBtn');
var lbListEl = document.getElementById('lbList');
var lbNoteEl = document.getElementById('lbNote');
var lbTitleEl = document.getElementById('lbTitle');
var flairRowEl = document.getElementById('flairRow');
var flairToggleEl = document.getElementById('flairToggle');
var flairMsgEl = document.getElementById('flairMsg');
var toastEl = document.getElementById('toast');
var nextCaseEl = document.getElementById('nextCase');
var shareHeadingEl = document.getElementById('shareHeading');
var shareGridEl = document.getElementById('shareGrid');
var helpBtn = document.getElementById('helpBtn');
var helpCloseBtn = document.getElementById('helpCloseBtn');
var helpModal = document.getElementById('helpModal');
var confirmModal = document.getElementById('confirmModal');
var confirmHeader = document.getElementById('confirmHeader');
var confirmText = document.getElementById('confirmText');
var confirmBackBtn = document.getElementById('confirmBackBtn');
var confirmProceedBtn = document.getElementById('confirmProceedBtn');
var nextClueModal = document.getElementById('nextClueModal');
var nextClueLabelEl = document.getElementById('nextClueLabel');
var nextClueStatusEl = document.getElementById('nextClueStatus');
var nextClueOkBtn = document.getElementById('nextClueOkBtn');
var tutPlayEl = document.getElementById('tutPlay');
var tutClosingEl = document.getElementById('tutClosing');
var tutBoardEl = document.getElementById('tutBoard');
var tutPromptEl = document.getElementById('tutPrompt');
var tutPrimaryBtn = document.getElementById('tutPrimaryBtn');
var tutDotsEl = document.getElementById('tutDots');
var dotsRowEl = document.getElementById('dotsRow');
var headerShareRowEl = document.getElementById('headerShareRow');
var viewResultBtn = document.getElementById('viewResultBtn');
var appEl = document.querySelector('.app');
var mastheadEl = document.querySelector('.masthead');
var turnControlsEl = document.querySelector('.turn-controls');
var eyebrowLabelEl = document.getElementById('eyebrowLabel');
var feedbackToastEl = document.getElementById('feedbackToast');
var archiveBtn = document.getElementById('archiveBtn');
var statsBtn = document.getElementById('statsBtn');
var archiveModal = document.getElementById('archiveModal');
var archiveCloseBtn = document.getElementById('archiveCloseBtn');
var calPrevBtn = document.getElementById('calPrevBtn');
var calNextBtn = document.getElementById('calNextBtn');
var calMonthLabel = document.getElementById('calMonthLabel');
var calGridEl = document.getElementById('calGrid');
var calEmptyEl = document.getElementById('calEmpty');
var statsModal = document.getElementById('statsModal');
var statsCloseBtn = document.getElementById('statsCloseBtn');
var statGridEl = document.getElementById('statGrid');
var statsNoteEl = document.getElementById('statsNote');

// ---- Server calls ----

function api(path, body) {
  var opts = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
  return fetch('/api/' + path, opts).then(function (res) {
    return res.json().then(function (data) {
      if (!res.ok) throw new Error((data && data.message) || ('HTTP ' + res.status));
      return data;
    });
  });
}

// Moves go one at a time, in order, so the server always replays the full list.
function sendAction(action, onDone) {
  queue = queue.then(function () {
    var body = { dateKey: info.dateKey, action: action };
    if (!info.signedIn) body.prior = localActions.slice();
    return api('action', body).then(function (res) {
      if (res.changed && !info.signedIn) localActions.push(action);
      onDone(res);
    });
  }).catch(function (err) {
    pendingTiles = {};
    render();
    showToast('Could not reach Reddit. Try again.');
    console.error(err);
  });
}

// ---- Feedback after a guess ----

var HIT_PHRASES = ['Nice! 🎯', 'Got it! ✅', 'Sharp! 👀', 'Correct! 🎉', 'Nailed it!'];
var MISS_PHRASES = ['Oops! 😬', 'Not quite 🙈', 'Ouch! 😅', 'Nope!', 'Missed it!'];
var DOUBLE_PHRASES = ['Ouch, double! 😬💥', 'That one costs double! 😅', 'Red Herring! 😬'];
var feedbackTimer = null;

function showFeedback(kind) {
  var phrases = kind === 'hit' ? HIT_PHRASES : kind === 'miss-double' ? DOUBLE_PHRASES : MISS_PHRASES;
  var text = phrases[Math.floor(Math.random() * phrases.length)];
  clearTimeout(feedbackTimer);
  feedbackToastEl.classList.remove('show', 'hit', 'miss', 'miss-double');
  void feedbackToastEl.offsetWidth;
  feedbackToastEl.textContent = text;
  feedbackToastEl.classList.add('show', kind === 'hit' ? 'hit' : kind === 'miss-double' ? 'miss-double' : 'miss');
  feedbackTimer = setTimeout(function () {
    feedbackToastEl.classList.remove('show');
  }, 950);
}

// ---- Layout ----

// The whole game fits in the Reddit frame without scrolling: the board takes the height
// left after the header, the clue panel, the Proceed button and room for two history rows.
// Tiles are never taller than they are wide, and never shorter than 44px.
var BOARD_GAP = 5;
var HISTORY_RESERVE = 56;
function fitViewport() {
  var boardMax = appEl.clientWidth;
  var tileW = (boardMax - 4 * BOARD_GAP) / 5;
  var appStyle = getComputedStyle(appEl);
  var gap = parseFloat(appStyle.rowGap) || 8;
  var bodyStyle = getComputedStyle(document.body);
  var chrome = parseFloat(bodyStyle.paddingTop) + parseFloat(bodyStyle.paddingBottom);
  var used = mastheadEl.offsetHeight + cluePanelEl.offsetHeight + turnControlsEl.offsetHeight + 4 * gap + chrome + HISTORY_RESERVE;
  var avail = window.innerHeight - used;
  var tileH = Math.floor(Math.max(44, Math.min(tileW, (avail - 4 * BOARD_GAP) / 5)));
  boardEl.style.gridAutoRows = tileH + 'px';
  var tileFont = Math.max(12, Math.min(16, Math.min(tileW, tileH * 1.2) * 0.19));
  boardEl.style.setProperty('--tile-font', tileFont + 'px');
  if (view) fitTileWords();
}

function buildBoard() {
  boardEl.innerHTML = '';
  view.words.forEach(function (word, i) {
    var tile = document.createElement('button');
    tile.className = 'tile';
    tile.type = 'button';
    tile.textContent = word;
    tile.dataset.index = i;
    tile.addEventListener('click', function () { onTileTap(i); });
    boardEl.appendChild(tile);
  });
  fitViewport();
}

// Where to split a long word with one hyphen: the split nearest the middle where the
// second part starts like a syllable (THANK-FUL, CORN-BREAD, MAY-FLOWER, TRADI-TION).
// Where to break a word too long for its tile. Prefers a common suffix (GATHER-ING),
// else the consonant break nearest the middle that keeps blends and digraphs whole.
var BLENDS = ['BL', 'BR', 'CL', 'CR', 'DR', 'FL', 'FR', 'GL', 'GR', 'PL', 'PR', 'TR', 'SC', 'SK', 'SL', 'SM', 'SN', 'SP', 'ST', 'SW', 'TW', 'CH', 'SH', 'TH', 'WH', 'PH', 'QU'];
var KEEP_TOGETHER = ['BL', 'BR', 'CL', 'CR', 'DR', 'FL', 'FR', 'GL', 'GR', 'PL', 'PR', 'TR', 'TH', 'CH', 'SH', 'PH', 'WH', 'CK', 'GH', 'QU'];
var SUFFIXES = ['TION', 'SION', 'NESS', 'MENT', 'LESS', 'ABLE', 'ING', 'FUL'];
function splitPoint(word) {
  var vowel = /[AEIOUY]/;
  for (var s = 0; s < SUFFIXES.length; s++) {
    var suf = SUFFIXES[s], at = word.length - suf.length;
    if (at >= 4 && word.slice(at) === suf && /^[A-Z]+$/.test(word)) return at;
  }
  var best = -1, bestScore = Infinity;
  for (var i = 2; i <= word.length - 3; i++) {
    var b = word[i], next = word[i + 1] || '';
    if (!/[A-Z]/.test(word[i - 1]) || !/[A-Z]/.test(b) || vowel.test(b)) continue;
    if (KEEP_TOGETHER.indexOf(word.slice(i - 1, i + 1)) !== -1) continue;
    if (!vowel.test(next) && BLENDS.indexOf(b + next) === -1) continue;
    // A break between two consonants (CHRIS-TIAN) reads better than one after a vowel.
    var score = Math.abs(i - word.length / 2) + (vowel.test(word[i - 1]) ? 1.5 : 0);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  if (best === -1) best = Math.ceil(word.length / 2);
  return best;
}

// Words that do not fit on one line at the tile size get one hyphen, never a random break.
function fitTileWords() {
  Array.prototype.forEach.call(boardEl.children, function (tile, i) {
    var word = view.words[i];
    tile.textContent = word;
    if (word.indexOf(' ') !== -1 || !tile.clientWidth) return;
    // Measure the word on one line against the tile's inner width, with a little room.
    tile.style.whiteSpace = 'nowrap';
    var range = document.createRange();
    range.selectNodeContents(tile);
    var textWidth = range.getBoundingClientRect().width;
    tile.style.whiteSpace = '';
    var cs = getComputedStyle(tile);
    var inner = tile.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (textWidth <= inner - 2) return;
    var at = splitPoint(word);
    if (at > 0) tile.textContent = word.slice(0, at) + '-\n' + word.slice(at);
  });
}

function updateEyebrowLabel() {
  var bits = [];
  if (!info.isToday) bits.push('Archive');
  bits.push(info.caseLabel);
  bits.push(info.build);
  eyebrowLabelEl.textContent = bits.join(' · ');
}

function clueHtml(clue) {
  return escapeHtml(clue.label) + ' <span class="clue-count">&middot; ' + clue.count + '</span>';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// One segment of dots per opening clue, sized to its count. The server sends counts only.
function renderClueDots() {
  clueDots.innerHTML = '';
  view.dots.forEach(function (seg) {
    var segEl = document.createElement('span');
    segEl.className = 'dot-seg' + (seg.current ? ' current-seg' : '');
    for (var k = 0; k < seg.count; k++) {
      var d = document.createElement('span');
      var filled = k < seg.found;
      d.className = 'dot' + (filled ? ' filled' : (seg.shortfall ? ' dot-' + seg.shortfall : ''));
      segEl.appendChild(d);
    }
    clueDots.appendChild(segEl);
  });
}

function markGlyph(m) {
  return m === 'hit' ? '✓' : m === 'double' ? '×2' : m === 'skip' ? '–' : '✕';
}

function render() {
  var signature;

  if (view.over) {
    clueTextEl.textContent = 'CASE CLOSED';
    clueIndexLabel.textContent = 'done';
    turnCaption.textContent = 'see result below';
    signature = 'over';
  } else if (view.clue) {
    clueTextEl.innerHTML = clueHtml(view.clue);
    clueIndexLabel.textContent = view.roundLabel;
    turnCaption.textContent = view.guessesThisTurn + ' / ' + view.budget + ' guesses this turn';
    signature = 'clue:' + view.clueIndex;
  } else {
    clueTextEl.textContent = 'NO CLUES LEFT: GUESS FREELY';
    clueIndexLabel.textContent = 'open';
    var left = view.totalTargets - view.foundCount;
    turnCaption.textContent = left + (left === 1 ? ' word' : ' words') + ' left to find';
    signature = 'open';
  }
  renderClueDots();

  // A new scripted clue (not the first one shown on load) gets the flash and the modal.
  var isNewClueTransition = lastClueSignature !== null && lastClueSignature !== signature && signature.indexOf('clue:') === 0;
  if (lastClueSignature !== null && lastClueSignature !== signature) {
    cluePanelEl.classList.remove('flash');
    void cluePanelEl.offsetWidth;
    cluePanelEl.classList.add('flash');
  }
  lastClueSignature = signature;

  Array.prototype.forEach.call(boardEl.children, function (tile, i) {
    var mark = view.revealed[i];
    tile.classList.remove('hit', 'miss', 'miss-double', 'disabled', 'current-turn', 'pending');
    if (mark === 'hit') tile.classList.add('hit', 'disabled');
    else if (mark === 'double') tile.classList.add('miss-double', 'disabled');
    else if (mark === 'miss') tile.classList.add('miss', 'disabled');
    else if (view.over) tile.classList.add('disabled');
    if (pendingTiles[i]) tile.classList.add('pending');
    if (view.currentTurn[i]) tile.classList.add('current-turn');
    var label = view.words[i] + (mark === 'hit' ? ', found' : mark === 'double' ? ', Red Herring' : mark === 'miss' ? ', miss' : '');
    tile.setAttribute('aria-label', label);
  });

  passBtn.disabled = view.over || !view.clue;
  dotsRowEl.hidden = view.over;
  headerShareRowEl.hidden = !view.over;
  historyLabelEl.hidden = (view.turnLog.length === 0 && view.openMarks.length === 0);

  logEl.innerHTML = '';
  view.turnLog.forEach(function (turn) {
    var row = document.createElement('div');
    row.className = 'log-row';
    row.innerHTML = '<span class="label">' + clueHtml(turn) + '</span><span class="log-squares"></span>';
    row.lastChild.appendChild(squaresFor(turn.marks));
    logEl.appendChild(row);
  });
  if (view.openMarks.length) {
    var openRow = document.createElement('div');
    openRow.className = 'log-row';
    openRow.innerHTML = '<span class="label">No clues left</span><span class="log-squares"></span>';
    openRow.lastChild.appendChild(squaresFor(view.openMarks));
    logEl.appendChild(openRow);
  }

  if (view.over) renderResult();
  else toastEl.textContent = '';

  fitViewport();
  if (isNewClueTransition) showNextClueModal(view.clue);
}

// Small squares with a mark in each, so the history never relies on color alone.
function squaresFor(marks) {
  var wrap = document.createElement('span');
  wrap.className = 'share-row';
  marks.forEach(function (m) {
    var sq = document.createElement('span');
    sq.className = 'share-sq ' + (m === 'hit' ? 'sq-hit' : m === 'double' ? 'sq-double' : m === 'skip' ? 'sq-skip' : 'sq-miss');
    sq.textContent = markGlyph(m);
    sq.setAttribute('aria-label', m === 'hit' ? 'found' : m === 'double' ? 'Red Herring' : m === 'skip' ? 'skipped' : 'miss');
    wrap.appendChild(sq);
  });
  return wrap;
}

function renderResult() {
  var tally = view.tally;
  resultHeadline.textContent = 'Case cleared';
  resultStats.innerHTML =
    '<span>Score: ' + tally.score + ' (lower is better)</span>' +
    '<span>Clues used: ' + tally.cluesUsed + '</span>' +
    '<span>Plain misses: ' + tally.plainMisses + '</span>' +
    '<span>Red Herring misses: ' + tally.doubleMisses + ' (&times;2 = ' + (tally.doubleMisses * 2) + ' pts)</span>' +
    '<span>Words found: ' + view.foundCount + ' / ' + view.totalTargets + '</span>' +
    streakLine();

  shareHeadingEl.textContent = 'CASEBOARD #' + info.caseNumber + ' · SCORE ' + tally.score;
  shareGridEl.innerHTML = '';
  resultRows(view.turnLog, view.openMarks).forEach(function (marks) {
    shareGridEl.appendChild(squaresFor(marks));
  });
  updateCountdown();
  renderPostButton();
  loadLeaderboard();

  if (!resultModalShown) {
    resultModalShown = true;
    resultModal.showModal();
  }
}

// "Post my result" comments from the player's own account on the day's post.
function renderPostButton() {
  postResultBtn.hidden = !info.signedIn;
  postResultBtn.disabled = Boolean(info.posted);
  postResultBtn.textContent = info.posted ? 'Result posted \u2713' : 'Post my result';
}

var leaderboardRequest = 0;
function loadLeaderboard() {
  var mine = ++leaderboardRequest;
  lbTitleEl.textContent = info.isToday ? "Today's leaderboard" : 'Leaderboard for Case ' + info.caseNumber;
  lbListEl.innerHTML = '';
  if (!info.signedIn) {
    lbNoteEl.textContent = 'Log in to Reddit to join the leaderboard.';
    return;
  }
  lbNoteEl.textContent = 'Loading\u2026';
  api('leaderboard?date=' + encodeURIComponent(info.dateKey)).then(function (lb) {
    if (mine !== leaderboardRequest) return;
    renderLeaderboard(lb);
  }).catch(function () {
    if (mine === leaderboardRequest) lbNoteEl.textContent = 'Could not load the leaderboard.';
  });
}

function lbRow(e, isYou) {
  var li = document.createElement('li');
  li.className = 'lb-row' + (isYou ? ' lb-you' : '');
  li.innerHTML = '<span class="lb-rank">' + e.rank + '</span>' +
    '<span class="lb-name">u/' + escapeHtml(e.username) + (isYou ? ' (you)' : '') + '</span>' +
    '<span class="lb-score">' + e.score + '<small> pts</small></span>';
  return li;
}

function renderLeaderboard(lb) {
  lbListEl.innerHTML = '';
  if (lb.locked) {
    lbNoteEl.textContent = 'Close the case to see the leaderboard.';
    return;
  }
  var youName = lb.you ? lb.you.username : null;
  lb.entries.forEach(function (e) { lbListEl.appendChild(lbRow(e, e.username === youName)); });
  if (lb.you && lb.you.rank > lb.entries.length) {
    var gap = document.createElement('li');
    gap.className = 'lb-gap';
    gap.textContent = '\u22EF';
    gap.setAttribute('aria-hidden', 'true');
    lbListEl.appendChild(gap);
    lbListEl.appendChild(lbRow(lb.you, true));
  }
  var n = lb.total;
  var note = n === 0 ? 'No one has closed this case on its day yet.' : n + (n === 1 ? ' player' : ' players') + ' closed it on its day. Lower is better; ties go to fewer misses, then the earlier finish.';
  if (!lb.you && !info.isToday) note += ' Archive plays are not ranked.';
  lbNoteEl.textContent = note;
}

function streakLine() {
  if (!info.signedIn) return '<span class="signed-out-note">Log in to Reddit to keep your streak and stats.</span>';
  if (!info.isToday) return '<span>Archive play: your streak is unchanged.</span>';
  if (!latestStats) return '';
  var n = latestStats.currentStreak;
  return '<span>Streak: ' + n + ' day' + (n === 1 ? '' : 's') + ' (best ' + latestStats.maxStreak + ')</span>';
}

function updateCountdown() {
  nextCaseEl.textContent = 'New case at midnight ET, in ' + formatCountdown(secondsUntilMidnightET()) + '.';
}
setInterval(function () { if (view && view.over) updateCountdown(); }, 30000);

function showNextClueModal(clue) {
  nextClueLabelEl.innerHTML = clueHtml(clue);
  var left = view.totalTargets - view.foundCount;
  nextClueStatusEl.innerHTML = view.foundCount + ' found so far &middot; ' + left + ' still to go';
  nextClueModal.showModal();
}

// ---- Moves ----

function onTileTap(i) {
  if (!view || view.over || view.revealed[i] || pendingTiles[i]) return;
  pendingTiles[i] = true;
  render();
  sendAction(i, function (res) {
    delete pendingTiles[i];
    view = res.view;
    if (res.stats) latestStats = res.stats;
    if (res.mark) showFeedback(res.mark === 'double' ? 'miss-double' : res.mark);
    render();
  });
}

function proceed() {
  sendAction(-1, function (res) {
    view = res.view;
    if (res.stats) latestStats = res.stats;
    render();
  });
}

passBtn.addEventListener('click', function () {
  if (!view || view.over || !view.clue) return;
  var remaining = view.budget - view.guessesThisTurn;
  if (remaining > 0) {
    confirmHeader.textContent = remaining + (remaining === 1 ? ' guess left' : ' guesses left');
    if (view.guessesThisTurn > 0) {
      confirmText.textContent = 'Move on to the next clue now?';
    } else {
      confirmText.textContent = 'You can still make ' + remaining + ' more ' + (remaining === 1 ? 'guess' : 'guesses') + ' this turn. Proceed anyway?';
    }
    confirmModal.showModal();
  } else {
    proceed();
  }
});

confirmBackBtn.addEventListener('click', function () { confirmModal.close(); });
confirmProceedBtn.addEventListener('click', function () {
  confirmModal.close();
  proceed();
});
confirmModal.addEventListener('click', function (e) {
  if (e.target === confirmModal) confirmModal.close();
});

nextClueOkBtn.addEventListener('click', function () { nextClueModal.close(); });
nextClueModal.addEventListener('click', function (e) {
  if (e.target === nextClueModal) nextClueModal.close();
});

// ---- Result ----

function shareText() {
  return buildResultText(info.caseNumber, view.tally.score, view.turnLog, view.openMarks);
}

// Copies the result; if the clipboard is blocked, shows the text so it can be copied by hand.
function copyResult(reason) {
  var text = shareText();
  var lead = reason ? reason + ' ' : '';
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () {
      toastEl.textContent = lead + 'Copied to clipboard.';
      showToast('Result copied');
    }, function () {
      toastEl.textContent = lead + text;
    });
  } else {
    toastEl.textContent = lead + text;
  }
}

shareBtn.addEventListener('click', function () { copyResult(''); });

postResultBtn.addEventListener('click', function () {
  postResultBtn.disabled = true;
  postResultBtn.textContent = 'Posting\u2026';
  api('post-result', { dateKey: info.dateKey }).then(function (r) {
    if (r.status === 'posted' || r.status === 'already') {
      info.posted = true;
      renderPostButton();
      toastEl.textContent = r.message;
      showToast(r.message);
      return;
    }
    renderPostButton();
    copyResult(r.message.replace(/ Copy it instead\.$/, ''));
  }).catch(function () {
    renderPostButton();
    toastEl.textContent = 'Could not post it. Copy it instead.';
  });
});

viewResultBtn.addEventListener('click', function () { resultModal.showModal(); });
resultCloseBtn.addEventListener('click', function () { resultModal.close(); });
resultModal.addEventListener('click', function (e) {
  if (e.target === resultModal) resultModal.close();
});

// ---- How to play: the web game's interactive tutorial on a fixed 3x3 sample board ----
// The sample is baked in and is never a real day's case.

var TUT_WORDS = ['APPLE', 'CHAIR', 'ONION', 'RIVER', 'PENCIL', 'CLOUD', 'BOWL', 'TIGER', 'MIRROR'];
var TUT_STEPS = [
  {
    requiredWord: 'APPLE',
    resultClass: 'hit',
    prompt: 'The clue is <b>FRUIT &middot; 2</b>. That means there are <b>TWO</b> words on the board related to <b>Fruit</b>. Tap <b>Apple</b>.',
    resultText: 'That’s a hit! Found words turn <b>orange</b> with a check mark, and as long as you keep guessing right, your turn keeps going.'
  },
  {
    requiredWord: 'CHAIR',
    resultClass: 'miss',
    prompt: 'Now since the clue was for TWO words, you have one more to go. But first, try a <b>wrong</b> guess on purpose: tap <b>CHAIR</b>.',
    resultText: 'That’s a <b>miss</b>. Guess wrong and your turn ends. So you want to guess <b>in order of confidence</b>.'
  },
  {
    requiredWord: 'ONION',
    resultClass: 'miss-double',
    prompt: 'Every board also hides two <b>Red Herrings</b> that are <i>close</i> but incorrect. Tap <b>ONION</b> (which is not a fruit as far as we know).',
    resultText: 'Red Herrings cost <b>double</b> and are marked ×2, so beware.'
  },
  {
    requiredWord: 'BOWL',
    resultClass: 'hit',
    prompt: 'There’s one more clue related to <b>Fruit</b> on this board. When playing, if you cannot figure it out and don’t want to guess, you can tap ‘Proceed to next clue’. It costs you a point, but it’s better than a Red Herring! Now see if you can find the final clue.',
    resultText: 'Correct, now you’ve completed this clue, and in the real game would proceed to the next round!'
  }
];
var TUT_TARGETS = ['APPLE', 'BOWL'];
var tutPhase = 0;
var tutTapped = false;
var tutRevealed = {};

function renderTutorial() {
  var isClosing = tutPhase >= TUT_STEPS.length;
  tutPlayEl.hidden = isClosing;
  tutClosingEl.hidden = !isClosing;

  if (!isClosing) {
    var step = TUT_STEPS[tutPhase];
    tutDotsEl.innerHTML = '';
    var tutSeg = document.createElement('span');
    tutSeg.className = 'dot-seg current-seg';
    TUT_TARGETS.forEach(function (w) {
      var d = document.createElement('span');
      d.className = 'dot' + (tutRevealed[w] === 'hit' ? ' filled' : '');
      tutSeg.appendChild(d);
    });
    tutDotsEl.appendChild(tutSeg);

    tutBoardEl.innerHTML = '';
    TUT_WORDS.forEach(function (word) {
      var tile = document.createElement('button');
      tile.type = 'button';
      var revealedClass = tutRevealed[word];
      var isRequired = word === step.requiredWord && !tutTapped;
      tile.className = 'tile' + (revealedClass ? ' ' + revealedClass : (isRequired ? '' : ' disabled'));
      tile.textContent = word;
      tile.addEventListener('click', function () { onTutTileTap(word); });
      tutBoardEl.appendChild(tile);
    });
    // Static copy above, never player input.
    tutPromptEl.innerHTML = tutTapped ? step.resultText : step.prompt;
    tutPrimaryBtn.hidden = !tutTapped;
    tutPrimaryBtn.textContent = 'Continue';
  } else {
    tutPrimaryBtn.hidden = false;
    tutPrimaryBtn.textContent = 'Start Playing';
  }
}

function onTutTileTap(word) {
  if (tutPhase >= TUT_STEPS.length || tutTapped) return;
  var step = TUT_STEPS[tutPhase];
  if (word !== step.requiredWord) return;
  tutTapped = true;
  tutRevealed[word] = step.resultClass;
  renderTutorial();
}

var TUTORIAL_SEEN_KEY = 'caseboard_tutorialSeen_v1';

function localTutorialSeen() {
  try { return localStorage.getItem(TUTORIAL_SEEN_KEY) !== null; } catch { return false; }
}

// Written when the dialog closes by any route, never on open.
function markTutorialSeen() {
  try { localStorage.setItem(TUTORIAL_SEEN_KEY, '1'); } catch { /* storage can be blocked in the frame */ }
  if (info && info.signedIn && !info.tutorialSeen) {
    info.tutorialSeen = true;
    api('tutorial-seen', {}).catch(function () {});
  }
}

function openHelpModal() {
  tutPhase = 0;
  tutTapped = false;
  tutRevealed = {};
  renderTutorial();
  helpModal.showModal();
}

helpBtn.addEventListener('click', openHelpModal);
helpCloseBtn.addEventListener('click', function () { helpModal.close(); });
helpModal.addEventListener('close', markTutorialSeen);
helpModal.addEventListener('click', function (e) {
  if (e.target === helpModal) helpModal.close();
});
tutPrimaryBtn.addEventListener('click', function () {
  if (tutPhase < TUT_STEPS.length) {
    tutPhase += 1;
    tutTapped = false;
    renderTutorial();
  } else {
    helpModal.close();
  }
});

// ---- Start ----

function startWith(state) {
  info = state;
  view = state.view;
  latestStats = state.stats;
  localActions = [];
  pendingTiles = {};
  lastClueSignature = null;
  resultModalShown = false;
  queue = Promise.resolve();
  updateEyebrowLabel();
  archiveBtn.hidden = false;
  statsBtn.hidden = false;
  buildBoard();
  render();
  if (tutorialChecked) return;
  tutorialChecked = true;
  var seen = info.signedIn ? info.tutorialSeen : localTutorialSeen();
  if (!seen && !view.over && view.actionCount === 0) openHelpModal();
}

// A case from the Archive (or today's, to go back). The post's own day is the default.
function loadCase(dateKey) {
  var path = dateKey ? 'state?date=' + encodeURIComponent(dateKey) : 'state';
  return api(path).then(startWith);
}

function boot() {
  loadCase(null).catch(function (err) {
    clueTextEl.innerHTML = '<span class="load-error">' + escapeHtml(err.message || 'Could not load the case.') + '</span>';
    eyebrowLabelEl.textContent = 'Caseboard';
  });
}

// ---- Archive: the web game's calendar, fed by /api/archive ----

var archiveData = null;
var archiveViewMonth = null; // "YYYY-MM"

function monthKeyOf(iso) { return iso.slice(0, 7); }

function renderArchiveCalendar() {
  calGridEl.innerHTML = '';
  var byDate = {};
  archiveData.days.forEach(function (d) { byDate[d.dateKey] = d; });
  var todayStr = archiveData.todayKey;
  var parts = archiveViewMonth.split('-').map(Number);
  var year = parts[0], month = parts[1];
  var monthStart = Date.UTC(year, month - 1, 1);
  calMonthLabel.textContent = new Date(monthStart).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  var firstWeekday = new Date(monthStart).getUTCDay();
  var daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  for (var i = 0; i < firstWeekday; i++) {
    var blank = document.createElement('div');
    blank.className = 'cal-cell cal-empty';
    calGridEl.appendChild(blank);
  }

  var anyPlayable = false;
  for (var day = 1; day <= daysInMonth; day++) {
    var iso = year + '-' + (month < 10 ? '0' + month : month) + '-' + (day < 10 ? '0' + day : day);
    var entry = byDate[iso];
    var isToday = iso === todayStr;
    var cell = document.createElement('div');
    cell.className = 'cal-cell' + (entry ? '' : ' cal-unplayed');

    if (entry) {
      anyPlayable = true;
      var label = 'Case ' + entry.caseNumber + (entry.theme ? ': ' + entry.theme : '') + (isToday ? ' (today)' : '') +
        (entry.score !== null ? ', closed, score ' + entry.score : '');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day' + (isToday ? ' cal-today' : '') + (entry.theme ? ' cal-themed' : '') + (entry.score !== null ? ' cal-done' : '');
      btn.innerHTML = '<span class="cal-num">' + day + '</span>' + (entry.score !== null ? '<span class="cal-score">' + entry.score + '</span>' : '');
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.addEventListener('click', (function (clickedIso) {
        return function () {
          archiveModal.close();
          loadCase(clickedIso).catch(function () { showToast('Could not open that case.'); });
        };
      })(iso));
      cell.appendChild(btn);
    } else {
      var span = document.createElement('span');
      span.className = 'cal-day';
      span.textContent = String(day);
      cell.appendChild(span);
    }
    calGridEl.appendChild(cell);
  }

  calEmptyEl.hidden = anyPlayable;
  var dates = archiveData.days.map(function (d) { return d.dateKey; }).sort();
  var earliestMonth = dates.length ? monthKeyOf(dates[0]) : archiveViewMonth;
  calPrevBtn.disabled = archiveViewMonth <= earliestMonth;
  calNextBtn.disabled = archiveViewMonth >= monthKeyOf(todayStr);
}

function shiftArchiveMonth(delta) {
  var parts = archiveViewMonth.split('-').map(Number);
  var d = new Date(Date.UTC(parts[0], parts[1] - 1 + delta, 1));
  var mm = d.getUTCMonth() + 1;
  archiveViewMonth = d.getUTCFullYear() + '-' + (mm < 10 ? '0' + mm : mm);
  renderArchiveCalendar();
}

function openArchive() {
  api('archive').then(function (data) {
    archiveData = data;
    archiveViewMonth = monthKeyOf(info ? info.dateKey : data.todayKey);
    renderArchiveCalendar();
    archiveModal.showModal();
  }).catch(function () { showToast('Could not load the Archive.'); });
}

archiveBtn.addEventListener('click', openArchive);
archiveCloseBtn.addEventListener('click', function () { archiveModal.close(); });
archiveModal.addEventListener('click', function (e) { if (e.target === archiveModal) archiveModal.close(); });
calPrevBtn.addEventListener('click', function () { shiftArchiveMonth(-1); });
calNextBtn.addEventListener('click', function () { shiftArchiveMonth(1); });

// ---- Stats ----

function openStats() {
  api('stats').then(function (data) {
    var st = data.stats;
    var cells = [
      ['Cases closed', st.played],
      ['Current streak', st.currentStreak],
      ['Best streak', st.maxStreak],
      ['Average score', st.averageScore === null ? '-' : st.averageScore],
      ['Best score', st.bestScore === null ? '-' : st.bestScore]
    ];
    statGridEl.innerHTML = cells.map(function (c) {
      return '<div class="stat-cell"><b>' + c[1] + '</b><span>' + c[0] + '</span></div>';
    }).join('');
    flairRowEl.hidden = !data.signedIn;
    flairToggleEl.checked = Boolean(data.flairOn);
    flairMsgEl.textContent = '';
    statsNoteEl.textContent = data.signedIn
      ? 'Lower scores are better. Your streak counts cases closed on their own day; Archive plays do not change it.'
      : 'Log in to Reddit to keep your streak and stats.';
    statsModal.showModal();
  }).catch(function () { showToast('Could not load your stats.'); });
}

flairToggleEl.addEventListener('change', function () {
  var want = flairToggleEl.checked;
  flairToggleEl.disabled = true;
  api('flair', { enabled: want }).then(function (r) {
    flairToggleEl.checked = r.enabled;
    flairMsgEl.textContent = r.message;
  }).catch(function () {
    flairToggleEl.checked = !want;
    flairMsgEl.textContent = 'Could not change your flair.';
  }).then(function () { flairToggleEl.disabled = false; });
});

statsBtn.addEventListener('click', openStats);
statsCloseBtn.addEventListener('click', function () { statsModal.close(); });
statsModal.addEventListener('click', function (e) { if (e.target === statsModal) statsModal.close(); });

window.addEventListener('resize', fitViewport);
if (window.visualViewport) window.visualViewport.addEventListener('resize', fitViewport);
setTimeout(fitViewport, 60);

boot();
