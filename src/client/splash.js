// Inline feed view: kept small and fast. Shows the day and this player's progress,
// never words or clues, and opens the full game in the expanded view.
import { requestExpandedMode } from '@devvit/web/client';

var eyebrowEl = document.getElementById('splashEyebrow');
var statusEl = document.getElementById('splashStatus');
var metaEl = document.getElementById('splashMeta');
var playBtn = document.getElementById('playBtn');
var teaserEl = document.getElementById('teaser');

// A 5x5 board of blank cards; found words show as checked cards, in a fixed scatter.
var SCATTER = [6, 18, 2, 23, 12, 9, 15, 20];
function drawTeaser(found) {
  teaserEl.innerHTML = '';
  for (var i = 0; i < 25; i++) {
    var cell = document.createElement('span');
    var n = SCATTER.indexOf(i);
    cell.className = 'teaser-tile' + (n !== -1 && n < found ? ' found' : '');
    if (n !== -1 && n < found) cell.textContent = '✓';
    teaserEl.appendChild(cell);
  }
}

function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

function show(s) {
  eyebrowEl.textContent = s.caseLabel + ' · ' + s.longDate;
  drawTeaser(s.found);
  if (s.status === 'closed') {
    statusEl.textContent = 'Case closed with a score of ' + s.score + (s.rank ? '. You ranked #' + s.rank + ' today.' : '.');
    playBtn.textContent = 'See your result';
  } else if (s.status === 'playing') {
    statusEl.textContent = 'You have found ' + s.found + ' of ' + s.totalTargets + ' words. Pick up where you left off.';
    playBtn.textContent = 'Continue the case';
  } else {
    playBtn.textContent = s.isToday ? 'Open today’s case' : 'Open this case';
  }
  var bits = [];
  if (s.closedToday > 0) bits.push(plural(s.closedToday, 'player has', 'players have') + ' closed it');
  if (s.signedIn && s.streak > 0) bits.push('🔍 Your streak: ' + s.streak);
  metaEl.textContent = bits.join(' · ');
}

drawTeaser(0);
fetch('/api/splash')
  .then(function (r) { return r.ok ? r.json() : null; })
  .then(function (s) { if (s && s.type === 'splash') show(s); })
  .catch(function () { /* the default text still works */ });

playBtn.addEventListener('click', function (e) {
  requestExpandedMode(e, 'game');
});
