// Inline feed view: kept small and fast. Opens the full game in the expanded view.
import { requestExpandedMode } from '@devvit/web/client';

document.getElementById('playBtn').addEventListener('click', function (e) {
  requestExpandedMode(e, 'game');
});
