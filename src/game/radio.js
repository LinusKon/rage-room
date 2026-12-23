function station(genre, tracks) {
  // Exit reloads the page. Remember the last song actually heard, not a
  // pending request, and leave stations the player never used untouched.
  const key = `rage-room:radio:${genre}`;
  let last;
  try {
    last = localStorage.getItem(key);
  } catch {
    // Storage may be disabled.
  }
  const index = (tracks.indexOf(last) + 1) % tracks.length;
  return { genre, tracks, key, index, offset: 0, missing: new Set() };
}

const titles = {
  'jingle-bells':'Jingle Bells', 'deck-the-halls':'Deck the Halls',
  'wear-and-tear': 'Wear and Tear',
  'stud-finder': 'Stud Finder',
  deadbolt: 'Deadbolt',
  'double-parked': 'Double Parked',
  curbside: 'Curbside',
  'drop-cloth': 'Drop Cloth',
};

// One streaming element, permanently routed through the ducking bus. The
// inactive station retains just a position, not a decoder or a PCM buffer.
export function createRadio(media,urls,availability,seasonal=false) {
  const drill=seasonal?station('christmas',['jingle-bells','deck-the-halls']):station('drill', ['wear-and-tear', 'stud-finder', 'deadbolt']);
  const spray = seasonal?drill:station('spray', ['double-parked', 'curbside', 'drop-cloth']);
  let current = drill,
    active = false,
    loaded = false,
    playing = false;
  let request, restoring, announce;
  const track = () => current.tracks[current.index];
  const failed = () => current.missing.size === current.tracks.length;
  const offset = () => (loaded && !restoring ? media.currentTime : current.offset);

  function status() {
    return {
      genre: current.genre,
      index: current.index,
      track: track(),
      title: titles[track()],
      offset: offset(),
      playing,
      failed: failed(),
    };
  }
  function pause() {
    request = null;
    playing = false;
    if (loaded) media.pause();
  }
  function start() {
    if (!active || request || failed()) return;
    if (loaded && media.ended) return advance();
    if (!loaded) {
      restoring = current.offset > 0;
      media.src = urls[track()];
      // Cancel the previous resource, including its queued media events.
      media.load();
      loaded = true;
    }
    const attempt = (request = media.play());
    attempt.then(
      () => {
        if (attempt !== request) return;
        playing = true;
        announce = null;
        try {
          localStorage.setItem(current.key, track());
        } catch {
          // Play without persistence.
        }
      },
      (error) => {
        if (attempt !== request) return;
        request = null;
        // A browser requiring another user gesture hasn't lost the file.
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') missing(error);
      },
    );
  }
  function select(painting) {
    const next = painting ? spray : drill;
    if (next === current) return;
    announce = null;
    pause();
    current.offset = offset();
    loaded = false;
    current = next;
    availability(failed());
    start();
  }
  function advance() {
    pause();
    loaded = false;
    current.offset = 0;
    const { tracks, missing } = current;
    do current.index = (current.index + 1) % tracks.length;
    while (missing.has(track()));
    announce?.(status());
    start();
  }
  function next(onSelection) {
    // Update an R announcement if loading has to skip a missing song.
    announce = onSelection;
    // Only an explicit request retries an entirely unavailable station.
    if (failed()) {
      current.missing.clear();
      availability(false);
    }
    advance();
  }
  function missing(error) {
    console.warn(`Music: ${track()}`, error);
    current.missing.add(track());
    if (!failed()) {
      advance();
      return;
    }
    pause();
    loaded = false;
    availability(true);
    announce?.(status());
    announce = null;
  }
  media.onloadedmetadata = () => {
    // readyState can change before this event runs. Until the seek, keep
    // the saved cursor even if the player switches away again.
    if (!loaded || !media.readyState || !restoring) return;
    media.currentTime = current.offset;
    restoring = false;
  };
  media.onended = () => {
    if (active && loaded && media.ended) advance();
  };
  media.onerror = () => {
    if (loaded && media.error) missing(media.error);
  };

  function setActive(value) {
    active = value;
    if (active) start();
    else pause();
  }
  return { select, next, status, setActive };
}
