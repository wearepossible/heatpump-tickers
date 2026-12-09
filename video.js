/*
 * video.js
 *
 * Runs the media player window in section 6. The video comes from YouTube,
 * through YouTube's IFrame API:
 *   https://developers.google.com/youtube/iframe_api_reference
 * The API lets our own Windows 95-style buttons and sliders control the
 * video, so YouTube's controls are switched off.
 *
 * The video ID lives in one place: the fallback link in index.html
 * (id="player-link"). This file reads it from there.
 *
 * If JavaScript is off, or YouTube's script fails to load, nothing here
 * runs past that point: the screen keeps its link to the video on YouTube
 * and the controls stay hidden.
 */

(function () {
  'use strict';

  const root = document.getElementById('player');
  const link = document.getElementById('player-link');
  if (!root || !link) return;

  const videoId = new URL(link.href).searchParams.get('v');
  if (!videoId) return;

  /** Seconds skipped by the rewind and fast-forward buttons. */
  const SKIP_SECONDS = 10;

  /** How often the seek bar and status strip update while playing. */
  const UPDATE_MS = 250;

  // Controls
  const controls = document.getElementById('player-controls');
  const seek = document.getElementById('player-seek');
  const volume = document.getElementById('player-volume');
  const muteButton = document.getElementById('player-mute');
  const status = document.getElementById('player-status');

  let player = null;      // the YT.Player, once created
  let timer = null;       // interval that updates the display while playing
  let seeking = false;    // true while the reader is dragging the seek bar
  let stopped = true;     // "Stopped" rather than "Paused" after the stop button
  let muted = false;      // tracked here: isMuted() can lag just after mute()
  let restoreVolume = 100; // where the volume slider returns to on unmute

  /* ------------------------------------------------------------------ */
  /* Loading YouTube's API                                              */
  /* ------------------------------------------------------------------ */
  // The API script calls window.onYouTubeIframeAPIReady when it has
  // loaded. Chain onto any existing handler rather than replacing it.
  const previousReady = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = function () {
    if (typeof previousReady === 'function') previousReady();
    createPlayer();
  };

  const apiScript = document.createElement('script');
  apiScript.src = 'https://www.youtube.com/iframe_api';
  apiScript.async = true;
  document.head.appendChild(apiScript);

  function createPlayer() {
    player = new YT.Player('player-video', {
      // Privacy-enhanced mode: no YouTube cookies until the video plays.
      host: 'https://www.youtube-nocookie.com',
      videoId: videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        controls: 0,    // our controls replace YouTube's
        rel: 0,         // related videos only from the same channel
        playsinline: 1, // play in the page on iPhones, not full screen
      },
      events: {
        onReady: handleReady,
        onStateChange: handleStateChange,
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /* Player events                                                      */
  /* ------------------------------------------------------------------ */

  function handleReady() {
    // Name the iframe for screen readers (WCAG 4.1.2)
    player.getIframe().title = 'Video: ' +
      document.getElementById('video-heading').textContent.trim();

    link.hidden = true;
    controls.hidden = false;
    restoreVolume = player.getVolume() || 100;
    muted = player.isMuted();
    volume.value = muted ? 0 : restoreVolume;
    updateMute();
    updateDisplay();
  }

  function handleStateChange(event) {
    if (event.data === YT.PlayerState.PLAYING) {
      stopped = false;
      if (!timer) timer = window.setInterval(updateDisplay, UPDATE_MS);
    } else if (timer) {
      window.clearInterval(timer);
      timer = null;
    }
    if (event.data === YT.PlayerState.ENDED) stopped = true;
    updateDisplay();
  }

  /* ------------------------------------------------------------------ */
  /* Display: seek bar and status strip                                 */
  /* ------------------------------------------------------------------ */

  /** 75 -> "1:15" */
  function formatTime(totalSeconds) {
    const whole = Math.max(0, Math.floor(totalSeconds));
    const minutes = Math.floor(whole / 60);
    const seconds = String(whole % 60).padStart(2, '0');
    return minutes + ':' + seconds;
  }

  /** A word for what the player is doing, for the status strip. */
  function stateLabel() {
    if (stopped) return 'Stopped';
    switch (player.getPlayerState()) {
      case YT.PlayerState.PLAYING: return 'Playing';
      case YT.PlayerState.PAUSED: return 'Paused';
      case YT.PlayerState.BUFFERING: return 'Buffering';
      default: return 'Ready';
    }
  }

  function updateDisplay() {
    if (!player) return;
    const duration = player.getDuration() || 0;
    // While dragging, show where the thumb is rather than where the video is
    const time = seeking ? Number(seek.value) : player.getCurrentTime() || 0;

    seek.max = Math.floor(duration);
    if (!seeking) seek.value = Math.floor(time);
    seek.setAttribute('aria-valuetext', formatTime(time) + ' of ' + formatTime(duration));

    status.textContent = stateLabel() + '   ' + formatTime(time) + ' / ' + formatTime(duration);
  }

  function updateMute() {
    muteButton.setAttribute('aria-pressed', String(muted));
  }

  /* ------------------------------------------------------------------ */
  /* Controls                                                           */
  /* ------------------------------------------------------------------ */

  function skip(seconds) {
    const target = Math.min(player.getDuration(), Math.max(0, player.getCurrentTime() + seconds));
    player.seekTo(target, true);
    updateDisplay();
  }

  document.getElementById('player-play').addEventListener('click', () => {
    if (player) player.playVideo();
  });

  document.getElementById('player-pause').addEventListener('click', () => {
    if (player) player.pauseVideo();
  });

  // Stop: reload the video at the start without playing it. (seekTo(0)
  // isn't used here because it starts playback unless already paused.)
  document.getElementById('player-stop').addEventListener('click', () => {
    if (!player) return;
    player.cueVideoById(videoId);
    stopped = true;
    updateDisplay();
  });

  document.getElementById('player-rewind').addEventListener('click', () => {
    if (player) skip(-SKIP_SECONDS);
  });

  document.getElementById('player-forward').addEventListener('click', () => {
    if (player) skip(SKIP_SECONDS);
  });

  // Seek bar: show the time while dragging, jump when released. Arrow keys
  // fire both events, so keyboard seeking works too.
  seek.addEventListener('input', () => {
    seeking = true;
    updateDisplay();
  });
  seek.addEventListener('change', () => {
    seeking = false;
    if (player) player.seekTo(Number(seek.value), true);
    updateDisplay();
  });

  /**
   * Mutes or unmutes, keeping the volume slider in step: muting drops it
   * to zero, unmuting puts it back where it was.
   */
  function setMuted(on) {
    muted = on;
    if (on) {
      player.mute();
      volume.value = 0;
    } else {
      player.unMute();
      if (Number(volume.value) === 0) volume.value = restoreVolume;
      player.setVolume(Number(volume.value));
    }
    updateMute();
  }

  muteButton.addEventListener('click', () => {
    if (!player) return;
    if (!muted) restoreVolume = Number(volume.value) || restoreVolume;
    setMuted(!muted);
  });

  // Dragging the slider to zero mutes; moving it up from zero unmutes.
  volume.addEventListener('input', () => {
    if (!player) return;
    const level = Number(volume.value);
    if (level === 0) {
      if (!muted) setMuted(true);
      return;
    }
    restoreVolume = level;
    player.setVolume(level);
    if (muted) setMuted(false);
  });
})();
