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
var eyebrowLabelEl = document.getElementById('eyebrowLabel');
var feedbackToastEl = document.getElementById('feedbackToast');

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

// Tile words never go under 12px; wider tiles get a little more.
function fitViewport() {
  var boardMax = appEl.clientWidth;
  var tileSize = (boardMax - 4 * 5) / 5;
  var tileFont = Math.max(12, Math.min(14, tileSize * 0.17));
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

// Where to split a long word with a hyphen: near the middle, between syllables if we can.
function splitPoint(word) {
  var vowel = /[AEIOUY]/;
  var best = -1, bestScore = Infinity;
  for (var i = 3; i <= word.length - 3; i++) {
    var a = word[i - 1], b = word[i];
    if (!/[A-Z]/.test(a) || !/[A-Z]/.test(b)) continue;
    var syllable = (vowel.test(a) && !vowel.test(b)) || (!vowel.test(a) && !vowel.test(b) && vowel.test(word[i + 1] || ''));
    var score = Math.abs(i - word.length / 2) + (syllable ? 0 : 1.5);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}

// Words that do not fit on one line at the tile size get one hyphen, never a random break.
function fitTileWords() {
  Array.prototype.forEach.call(boardEl.children, function (tile, i) {
    var word = view.words[i];
    tile.textContent = word;
    tile.style.whiteSpace = 'nowrap';
    var fits = tile.scrollWidth <= tile.clientWidth;
    tile.style.whiteSpace = '';
    if (word.indexOf(' ') !== -1 || fits) return;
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
    '<span>Words found: ' + view.foundCount + ' / ' + view.totalTargets + '</span>';

  shareHeadingEl.textContent = 'CASEBOARD #' + info.caseNumber + ' · SCORE ' + tally.score;
  shareGridEl.innerHTML = '';
  resultRows(view.turnLog, view.openMarks).forEach(function (marks) {
    shareGridEl.appendChild(squaresFor(marks));
  });
  updateCountdown();

  if (!resultModalShown) {
    resultModalShown = true;
    resultModal.showModal();
  }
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
    if (res.mark) showFeedback(res.mark === 'double' ? 'miss-double' : res.mark);
    render();
  });
}

function proceed() {
  sendAction(-1, function (res) {
    view = res.view;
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

shareBtn.addEventListener('click', function () {
  var text = shareText();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () {
      toastEl.textContent = 'Copied to clipboard.';
      showToast('Result copied');
    }, function () {
      toastEl.textContent = text;
    });
  } else {
    toastEl.textContent = text;
  }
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
  localActions = [];
  lastClueSignature = null;
  resultModalShown = false;
  updateEyebrowLabel();
  buildBoard();
  render();
  var seen = info.signedIn ? info.tutorialSeen : localTutorialSeen();
  if (!seen && !view.over && view.actionCount === 0) openHelpModal();
}

function boot() {
  api('state').then(startWith).catch(function (err) {
    clueTextEl.innerHTML = '<span class="load-error">' + escapeHtml(err.message || 'Could not load the case.') + '</span>';
    eyebrowLabelEl.textContent = 'Caseboard';
  });
}

window.addEventListener('resize', fitViewport);
if (window.visualViewport) window.visualViewport.addEventListener('resize', fitViewport);
setTimeout(fitViewport, 60);

boot();
