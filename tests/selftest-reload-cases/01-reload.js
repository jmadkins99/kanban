// Made-up case for check-runner.sh (TEST_SLOT_CHROME=1): passes on its first
// attempt, but only because the board-shown helper reloaded. The seed hides the
// board on the first load only (sessionStorage outlives the reload), so the
// helper's first 15 s wait times out and its real reload brings the board back.
const { openApp } = require('../lib');

const hideBoardOnce = () => {
    if (sessionStorage.getItem('selftest-hid')) return;
    sessionStorage.setItem('selftest-hid', '1');
    new MutationObserver(() => document.querySelectorAll('.board').forEach((e) => e.remove()))
        .observe(document, { childList: true, subtree: true });
};

(async () => {
    const app = await openApp(hideBoardOnce);
    try {
        console.log('selftest reload case: board shown after the reload');
    } finally {
        await app.close();
    }
})().catch((e) => { console.error(e); process.exit(1); });
