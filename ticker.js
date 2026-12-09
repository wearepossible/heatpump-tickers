/*
 * ticker.js
 *
 * Runs the page's moving parts:
 *   1. Fills in every [data-figure] element from figures.js.
 *   2. Drives the two progress bars, their small % readouts and their
 *      "since you arrived" counters.
 *   3. Reveals the payoff line once the actual-pace bar first completes.
 *   4. Rewrites the share lede with the reader's own time on the page.
 *   5. Wires up the share buttons so they carry that personalised line.
 *
 * How the bars keep time
 * ----------------------
 * Everything is calculated from the time the page loaded, never by counting
 * ticks. Browsers slow or pause timers in background tabs, so counting ticks
 * would drift. Working from elapsed time means someone returning to the tab
 * sees the right numbers straight away.
 *
 * performance.now() is used rather than Date.now() because it can't jump if
 * the computer's clock changes.
 *
 * How the bars look
 * -----------------
 * Like a Windows 95 progress bar, each bar fills one block at a time. The
 * number of blocks depends on how wide the bar is (blocks are a fixed size,
 * set in style.css), so it's worked out again whenever the bar resizes.
 *
 * Because the bars only ever move in whole blocks, they never animate
 * smoothly, so there's nothing to tone down for reduced motion beyond
 * redrawing less often (see REDRAW_MS).
 */

(function () {
  'use strict';

  // Elapsed time is measured from here. With "defer", this runs as soon as
  // the page has been parsed.
  const startTime = performance.now();

  const F = window.FIGURES;
  if (!F) {
    // figures.js didn't load; leave the fallback text in the HTML in place.
    console.error('ticker.js: window.FIGURES is missing. Is figures.js loaded first?');
    return;
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                           */
  /* ------------------------------------------------------------------ */

  // How often to redraw, in milliseconds. A block on the faster bar lasts
  // well over a second, so four times a second is plenty to look prompt;
  // with reduced motion on, once a second is enough.
  const REDRAW_MS = 250;
  const REDRAW_MS_REDUCED = 1000;

  /* ------------------------------------------------------------------ */
  /* Formatting helpers                                                 */
  /* ------------------------------------------------------------------ */

  /** Whole number with thousands separators, e.g. 450000 → "450,000". */
  function formatNumber(n) {
    return n.toLocaleString('en-GB');
  }

  /** One decimal place, e.g. 70.0778 → "70.1". */
  function formatOneDecimal(n) {
    return n.toLocaleString('en-GB', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }

  /**
   * A fraction as a whole percentage in words, e.g. 0.07 → "7 percent".
   * The page writes "percent" as a word everywhere except in the small
   * interface labels, which use "%" (see sharePercent below).
   */
  function formatPercent(fraction) {
    return Math.round(fraction * 100) + ' percent';
  }

  /** Pounds in millions or billions, e.g. 15e9 → "£15bn", 4e8 → "£400m". */
  function formatPounds(n) {
    if (n >= 1e9) return '£' + formatNumber(n / 1e9) + 'bn';
    return '£' + formatNumber(n / 1e6) + 'm';
  }

  /** "1 heat pump" or "3 heat pumps". */
  function pluralise(count, singular, plural) {
    return count + ' ' + (count === 1 ? singular : plural);
  }

  /** Seconds as "10 minutes 8 seconds". */
  function formatDuration(totalSeconds) {
    const rounded = Math.round(totalSeconds);
    const minutes = Math.floor(rounded / 60);
    const seconds = rounded % 60;
    const parts = [];
    if (minutes > 0) parts.push(pluralise(minutes, 'minute', 'minutes'));
    if (seconds > 0 || minutes === 0) parts.push(pluralise(seconds, 'second', 'seconds'));
    return parts.join(' ');
  }

  /* ------------------------------------------------------------------ */
  /* 1. Fill in figures                                                 */
  /* ------------------------------------------------------------------ */

  // How each data-figure name is shown on the page. To show a new figure,
  // add it to figures.js, add a line here, and use data-figure="name".
  const DISPLAY = {
    // Inputs
    installsPerYear: () => formatNumber(F.installsPerYear),
    annualGrowth: () => formatPercent(F.annualGrowth),
    targetPerYear: () => formatNumber(F.targetPerYear),
    targetYear: () => String(F.targetYear),
    warmHomesPlanFunding: () => formatPounds(F.warmHomesPlanFunding),
    warmHomesPlanCut: () => formatPounds(F.warmHomesPlanCut),
    busBudget2027: () => formatPounds(F.busBudget2027),
    busBudget2027Previous: () => formatPounds(F.busBudget2027Previous),
    busBudget2029Previous: () => formatPounds(F.busBudget2029Previous),
    gasSetsPriceShare: () => formatPercent(F.gasSetsPriceShare),
    nordicOwnershipShare: () => formatPercent(F.nordicOwnershipShare),

    // Derived
    secondsPerYear: () => formatNumber(F.secondsPerYear),
    targetIntervalSeconds: () => formatOneDecimal(F.targetIntervalSeconds),
    targetIntervalRounded: () => String(Math.round(F.targetIntervalSeconds)), // "70", for prose
    actualIntervalSeconds: () => formatOneDecimal(F.actualIntervalSeconds),
    actualInterval: () => formatDuration(F.actualIntervalSeconds),
    targetMultiple: () => String(Math.round(F.targetMultiple)),
    targetMultipleExact: () => formatOneDecimal(F.targetMultiple),
    sharePercent: () => F.sharePercent + '%', // interface labels only
    sharePercentWords: () => F.sharePercent + ' percent',
    sharePercentExact: () =>
      formatOneDecimal((F.installsPerYear / F.targetPerYear) * 100) + ' percent',
    yearsRemaining: () => pluralise(F.yearsRemaining, 'year', 'years'),
    targetReachedYear: () => String(F.targetReachedYear),
    targetPerActualInterval: () => String(F.targetPerActualInterval),
    homesPerTargetInstall: () => formatNumber(F.homesPerTargetInstall),
  };

  document.querySelectorAll('[data-figure]').forEach((el) => {
    const name = el.dataset.figure;
    const display = DISPLAY[name];
    if (display) {
      el.textContent = display();
    } else {
      console.warn('ticker.js: no display rule for data-figure="' + name + '"');
    }
  });

  /* ------------------------------------------------------------------ */
  /* 2. Progress bars                                                   */
  /* ------------------------------------------------------------------ */

  // Block size, read from the CSS variables in style.css so the two files
  // can't disagree. Each block takes up its width plus the gap after it.
  const rootStyle = getComputedStyle(document.documentElement);
  const GAP_PX = parseFloat(rootStyle.getPropertyValue('--bar-gap'));
  const BLOCK_PX = parseFloat(rootStyle.getPropertyValue('--bar-block')) + GAP_PX;

  /**
   * Sets up one bar. Returns a render(elapsedSeconds) function that draws
   * the bar for that moment. It only touches the page when something
   * visible or spoken has actually changed.
   *
   * @param {string} id            id of the .bar element in index.html
   * @param {number} interval      seconds per heat pump at this pace
   * @param {string} spokenName    start of the screen reader text
   * @param {Function} [onCount]   called with the new count when it changes
   */
  function createBar(id, interval, spokenName, onCount) {
    const root = document.getElementById(id);
    const track = root.querySelector('[role="progressbar"]');
    const fill = root.querySelector('.bar__fill');
    const percentEl = root.querySelector('.bar__percent');
    const countEl = root.querySelector('.bar__count');

    // Last values written to the page, to skip needless updates.
    let lastCount = -1;
    let lastBlocks = -1;
    let lastPercent = -1;

    // How many whole blocks fit inside the track. Recalculated when the
    // track changes size (phone rotated, window resized).
    let totalBlocks = 1;

    function measure() {
      // clientWidth includes padding; the fill sits inside it.
      const style = getComputedStyle(track);
      const inner =
        track.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      // The last block needs no gap after it, hence the extra GAP_PX.
      totalBlocks = Math.max(1, Math.floor((inner + GAP_PX) / BLOCK_PX));
      lastBlocks = -1; // force a redraw at the new size
    }

    measure();
    if ('ResizeObserver' in window) {
      new ResizeObserver(measure).observe(track);
    }

    return function render(elapsedSeconds) {
      // Completed heat pumps, and how far through the current one we are.
      const count = Math.floor(elapsedSeconds / interval);
      const fraction = (elapsedSeconds - count * interval) / interval;

      // Whole blocks lit. The fill's width is a whole number of blocks, so
      // the bar jumps a block at a time. Width changes only every few
      // seconds, so the cost of the layout this triggers is negligible.
      const blocks = Math.floor(fraction * totalBlocks);
      if (blocks !== lastBlocks) {
        fill.style.width = blocks * BLOCK_PX + 'px';
        lastBlocks = blocks;
      }

      // The % readout and the progressbar's value track the true
      // fraction, not the blocks, so they keep ticking between blocks.
      const percent = Math.floor(fraction * 100);
      if (percent !== lastPercent) {
        percentEl.textContent = percent + '%';
        track.setAttribute('aria-valuenow', String(percent));
        lastPercent = percent;
      }

      if (count !== lastCount) {
        countEl.textContent = String(count);
        track.setAttribute(
          'aria-valuetext',
          spokenName + ': ' + pluralise(count, 'heat pump', 'heat pumps') + ' since you arrived'
        );
        lastCount = count;
        if (onCount) onCount(count);
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 3. Payoff                                                          */
  /* ------------------------------------------------------------------ */

  // Shown, quietly and without flashing, once the first heat pump at the
  // actual pace is done. It stays visible after that.
  const payoff = document.getElementById('payoff');

  function revealPayoff(actualCount) {
    if (actualCount >= 1 && payoff.hidden) {
      payoff.hidden = false;
    }
  }

  const bars = [
    createBar('bar-target', F.targetIntervalSeconds, 'Target pace'),
    createBar('bar-actual', F.actualIntervalSeconds, 'Actual pace', revealPayoff),
  ];

  /* ------------------------------------------------------------------ */
  /* 4. Share lede                                                      */
  /* ------------------------------------------------------------------ */
  // Until the target pace has completed three heat pumps (about 3.5
  // minutes), the counts are too small to make the point, so the static
  // sentence about the two rates in index.html stays. After that, the line is rewritten with the reader's
  // own time on the page and how far behind Britain fell in that time.
  const shareLede = document.getElementById('share-lede');
  let lastShareSecond = -1;

  function renderShare(elapsedSeconds) {
    if (!shareLede) return;
    const target = Math.floor(elapsedSeconds / F.targetIntervalSeconds);
    if (target < 3) return; // keep the static sentence

    const second = Math.floor(elapsedSeconds);
    if (second === lastShareSecond) return; // update at most once a second
    lastShareSecond = second;

    const actual = Math.floor(elapsedSeconds / F.actualIntervalSeconds);
    shareLede.textContent =
      'In the ' + formatDuration(second) + " you've been on this page, " +
      'Britain should have installed ' + pluralise(target, 'heat pump', 'heat pumps') +
      '. It managed ' + (actual === 0 ? 'none' : actual) + '.';
  }

  /* ------------------------------------------------------------------ */
  /* 5. Share buttons                                                   */
  /* ------------------------------------------------------------------ */
  // The page's public address. Set it explicitly: the page is served
  // through a proxy, so location.href may not be the address to share.
  const SHARE_URL = 'https://interactive.wearepossible.org/heatpumps';
  const SHARE_SUBJECT = '[Email subject]';

  /** The current lede plus the URL, so shares carry the reader's own numbers. */
  function shareText() {
    const lede = shareLede ? shareLede.textContent.replace(/\s+/g, ' ').trim() : '';
    return lede + ' ' + SHARE_URL;
  }

  const nativeButton = document.getElementById('share-native');
  const copyButton = document.getElementById('share-copy');
  const shareStatus = document.getElementById('share-status');

  // Native share sheet (mostly phones). Shown only where supported.
  if (nativeButton && navigator.share) {
    nativeButton.hidden = false;
    nativeButton.addEventListener('click', () => {
      navigator.share({ text: shareText() }).catch(() => {
        // Reader cancelled, or sharing failed: nothing to do.
      });
    });
  }

  // Copy link. Needs a secure context (https), so it won't show on file://.
  if (copyButton && navigator.clipboard) {
    copyButton.hidden = false;
    copyButton.addEventListener('click', () => {
      navigator.clipboard.writeText(SHARE_URL).then(
        () => { shareStatus.textContent = 'Link copied'; },
        () => { shareStatus.textContent = 'Could not copy. The address is ' + SHARE_URL; }
      );
    });
  }

  // Refresh link targets just before they're followed, so they carry the
  // numbers at the moment of the click rather than at page load.
  function setHref(id, makeHref) {
    const link = document.getElementById(id);
    if (!link) return;
    const update = () => { link.href = makeHref(encodeURIComponent(shareText())); };
    link.addEventListener('pointerdown', update);
    link.addEventListener('focus', update); // keyboard users
    update();
  }
  setHref('share-bluesky', (t) => 'https://bsky.app/intent/compose?text=' + t);
  setHref('share-whatsapp', (t) => 'https://wa.me/?text=' + t);
  setHref('share-email', (t) =>
    'mailto:?subject=' + encodeURIComponent(SHARE_SUBJECT) + '&body=' + t);

  /* ------------------------------------------------------------------ */
  /* Drawing loop                                                       */
  /* ------------------------------------------------------------------ */

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  /** Draws every bar for the current moment. */
  function draw() {
    const elapsedSeconds = (performance.now() - startTime) / 1000;
    bars.forEach((render) => render(elapsedSeconds));
    renderShare(elapsedSeconds);
  }

  /**
   * Draws, then books the next draw. Because draw() works from elapsed
   * time, it doesn't matter if the browser delays or skips some of these
   * (as it does in background tabs).
   */
  function loop() {
    draw();
    window.setTimeout(loop, reducedMotionQuery.matches ? REDRAW_MS_REDUCED : REDRAW_MS);
  }

  loop();
})();
