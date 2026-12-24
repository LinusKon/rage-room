"""Validate the static site and play the apartment under its GitHub Pages path."""
import argparse
import gzip
import hashlib
import json
import math
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import zlib
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


SLUG = 'rage-room'
SITE = f'https://linuskon.github.io/{SLUG}/'
TITLE = 'Rage Room'
MAX_BYTES = 1_000_000_000


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def check_room_packs(site, sizes, groups, required):
    capacity = 2 * 1024 * 1024
    segments = {}
    for name in sizes:
        if not name.startswith('assets/room/'):
            continue
        match = re.fullmatch(r'assets/room/((?:cold-)?flat\d+)-(\d{3})-([a-f0-9]{16})\.bin', name, re.ASCII)
        require(match, f'Unexpected room segment: {name}')
        group, index, digest = match.groups()
        segments.setdefault(group + '.bin', []).append((int(index), name, digest))
    require(segments.keys() == groups.keys(), 'Packed room groups do not match the apartment manifest')
    for filename, (length, blocks) in groups.items():
        parts = sorted(segments[filename])
        require(0 < length <= 22_000_000, f'Invalid apartment chunk: {filename}')
        with tempfile.TemporaryFile() as mesh:
            for ordinal, (index, name, digest) in enumerate(parts):
                require(index == ordinal and 0 < sizes[name] <= capacity and
                        (ordinal == len(parts) - 1 or sizes[name] == capacity), f'Invalid room segment: {name}')
                data = (site / name).read_bytes()
                require(hashlib.sha256(data).hexdigest()[:16] == digest, f'Invalid room segment digest: {name}')
                mesh.write(data)
                required.add(name)
            mesh.seek(0)
            if blocks:
                for offset, count, expected in blocks:
                    stream = zlib.decompressobj()
                    data = stream.decompress(mesh.read(count), expected + 1)
                    require(stream.eof and not stream.unused_data and len(data) == expected and
                            mesh.tell() == offset + count, f'Invalid block in {filename} at {offset}')
                require(not mesh.read(1), f'Trailing data in {filename}')
            else:
                with gzip.GzipFile(fileobj=mesh, mode='rb') as raw:
                    require(len(raw.read(length + 1)) == length, f'Invalid apartment chunk length: {filename}')


def validate(site):
    require(site.is_dir() and not site.is_symlink(), 'Run npm run build first')
    sizes = {}
    for path in site.rglob('*'):
        require(not path.is_symlink(), 'No links allowed in the site')
        if path.is_dir():
            require(path in (site / 'assets', site / 'assets/room'), 'Unexpected directory in build')
            continue
        require(path.is_file() and path.stat().st_size, 'Expected a nonempty regular file')
        sizes[path.relative_to(site).as_posix()] = path.stat().st_size
    total = sum(sizes.values())
    require(total < MAX_BYTES, 'Site exceeds the 1 GB budget')
    required = {'index.html', 'share.jpg', 'assets/licenses.txt'}
    icons = [name for name in sizes if re.fullmatch(r'assets/icon-[\w-]{8}\.png', name, re.ASCII)]
    require(len(icons) == 1, 'Missing or ambiguous favicon')
    required.update(icons)
    manifests = [name for name in sizes if re.fullmatch(r'assets/flat-[\w-]{8}\.json', name, re.ASCII)]
    require(len(manifests) == 1, 'Missing or ambiguous apartment manifest')
    required.update(manifests)
    chunks = {}
    manifest = json.loads((site / manifests[0]).read_bytes())
    require(manifest.get('compression') == 'gzip', 'Unexpected mesh encoding')
    for piece in manifest['pieces']:
        filename = piece['file']
        require(re.fullmatch(r'(?:cold-)?flat\d+\.bin', filename, re.ASCII), 'Unexpected apartment chunk')
        cold = filename.startswith('cold-')
        require(cold == (piece['shard'] or piece['role'] == 'brick'), 'Wrong mesh stream')
        length, blocks = chunks.get(filename, (0, []))
        size = piece['vertices'] * 32 + piece['indices'] * 4
        if cold:
            # One independent deflate stream per brick or consecutive run of fragments.
            if 'block' in piece:
                offset, count = piece['block']
                require(count > 0 and offset == (sum(blocks[-1][:2]) if blocks else 0), 'Invalid block offset')
                blocks.append([offset, count, 0])
            require(blocks and ('block' in piece or piece['shard']), 'Missing compressed block')
            blocks[-1][2] += size
        else:
            require(piece['offset'] == length, 'Unexpected mesh offset')
        chunks[filename] = length + size, blocks
    require(chunks, 'Empty apartment')
    check_room_packs(site, sizes, chunks, required)
    for prefix, ext, budget in [('hearth', 'webm', 4_000_000), ('5b-bruno', 'bin', 4_000_000),
                                ('CREDITS', 'txt', 100_000), ('bout', 'wav', 800_000), ('festive', 'wav', 900_000),
                                ('sleigh-bell-brawl', 'mp3', 1_200_000),
                                ('fitout.worker', 'js', 1_500_000), ('three.module', 'js', 1_500_000)]:
        matches = [p for p in sizes if re.fullmatch(rf'assets/{re.escape(prefix)}-[\w-]{{8}}\.{ext}', p, re.ASCII)]
        require(len(matches) == 1 and sizes[matches[0]] <= budget, f'Missing or oversized {prefix}')
        required.update(matches)
    movies = [p for p in sizes if p.endswith('.webm') and p not in required]
    require(len(movies) == 1 and re.fullmatch(r'assets/flight-[\w-]{8}\.webm', movies[0], re.ASCII) and
            sizes[movies[0]] < 4_000_000, 'Expected a single menu loop under 4 MB')
    fire = [name for name in sizes if re.fullmatch(r'assets/fire-en-[a-f0-9]{16}\.mp3', name, re.ASCII)]
    require(len(fire) == 1, 'Missing or ambiguous fire recording')
    required.update(fire)
    require(required <= sizes.keys(), f'Missing files: {sorted(required - sizes.keys())}')
    for name in sizes.keys() - required:
        require(re.fullmatch(r'assets/[\w-]+-[\w-]{8}\.(?:js|css|webp|wav|mp3|webm)', name, re.ASCII),
                'Unexpected file outside the public build allowlist')
    # Also catch lazy audio, scenery and chunk references that one playthrough cannot exercise.
    for name in sizes:
        if name.endswith(('.js', '.css', '.html')):
            text = (site / name).read_text(encoding='utf-8')
            require('sourceMappingURL=' not in text, 'Unexpected source map')
            for part in re.findall(r"""["'](?:\./)?(room/[\w-]+\.bin)["']""", text, re.ASCII):
                require('assets/' + part in sizes, f'Missing linked segment: {part}')
            for asset in re.findall(r'''["'](?:\./)?(?:assets/)?([\w-]+-[\w-]{8}\.(?:js|css|webp|wav|mp3|webm|jpg|png|bin|json))["']''', text, re.ASCII):
                require('assets/' + asset in sizes, f'Missing linked asset: {asset}')
    require(sizes['share.jpg'] < 5_000_000, 'X preview exceeds 5 MB')
    print(f'{len(sizes)} files · {total:,} bytes · {TITLE}')
    return sum(1 for p in manifest['pieces'] if not p['shard'] and p['profile'] not in ('instrument', 'exterior'))


def keep_cached_assets(site, previous, expected):
    # A tab can stay in the menu across a deploy and only then request its
    # session, meshes and audio. Never replace the new entry point or a live URL.
    digest = hashlib.sha256()
    missing = []
    old_assets = previous / 'assets'
    for source in sorted(old_assets.rglob('*')):
        require(not source.is_symlink(), 'Invalid previous asset')
        if source.is_dir():
            continue
        require(source.is_file(), 'Invalid previous asset')
        with source.open('rb') as f:
            data = hashlib.file_digest(f, 'sha256').digest()
        asset = source.relative_to(old_assets).as_posix()
        digest.update(asset.encode() + b'\0' + data)
        dest = site / 'assets' / asset
        if not dest.exists():
            missing.append((source, dest))
            continue
        with dest.open('rb') as f:
            require(hashlib.file_digest(f, 'sha256').digest() == data, f'Asset URL reused: {source.name}')
    require(digest.hexdigest() == expected, 'The previous build does not match the published assets')
    for source, dest in missing:
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, dest)
    require(sum(p.stat().st_size for p in site.rglob('*') if p.is_file()) < MAX_BYTES, 'Site exceeds the 1 GB budget')
    print(f'Preserved {len(missing)} asset URLs for previously loaded menus', flush=True)


class PreviewServer(ThreadingHTTPServer):
    # Leave room for Chromium's concurrent mesh, texture and audio connections.
    request_queue_size = 64


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            pass  # Closing the browser interrupts active responses.


def check_christmas(browser, url, options):
    # No test camera or preloaded room. Reach the upstairs fight through
    # the same link, loading door and controls used by a visitor.
    page = browser.new_page(viewport={'width': 960, 'height': 600}, has_touch=True,
                            service_workers='block', accept_downloads=False)
    errors, read = [], set()

    def local(route):
        if route.request.method != 'GET' or not route.request.url.startswith(url):
            errors.append('Request outside the Pages path')
            route.abort()
        else:
            read.add(route.request.url.rsplit('/', 1)[-1])
            route.continue_()

    def on_console(message):
        if message.type == 'error':
            errors.append(message.text[:300])
        elif message.type == 'warning' and message.text.startswith(('Foley:', 'AudioContext', '5B audio')):
            print('Audio:', message.text[:300], flush=True)

    page.context.route('**/*', local)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', on_console)
    page.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url}') if r.status >= 400 else None)
    timeout = 120000 if sys.platform == 'darwin' else 300000
    page.set_default_timeout(timeout)
    try:
        page.goto(url + options + '&edition=christmas&start=5b&lang=de')
        page.locator('#lobby[data-edition=christmas]').wait_for()
        require(page.locator('#stage video').is_hidden(), 'Wrong edition at 5B')
        credits = page.locator('#game-credits').evaluate('a=>a.href')
        require(credits.startswith(url) and 'CC BY-SA 4.0' in page.request.get(credits).text(),
                'Missing fireplace attribution')
        observe_startup(page)
        page.locator('#quick-play').tap()
        page.locator('#start .loading-bauble').wait_for(state='visible')
        require(page.locator('#start progress').is_visible(), 'No progress under the Christmas ornament')
        page.locator('#game[data-state=running]').wait_for()
        page.locator('#start .loading-bauble').wait_for(state='detached')
        require(page.evaluate('!window.__christmas && __rage().tool === "cane"'), 'Wrong session')
        require(not any(p.startswith('5b-bruno-') for p in read), 'Loaded opponent before knocking')
        # Subscribe before the tap. On a slow GPU the driver's first draw of
        # 5B can outlast the spoken line between two Playwright queries.
        admission = page.locator('.duel-entry').evaluate_handle('''el => {
            const phases = new Set();
            const bar = el.querySelector('progress');
            const observe = new MutationObserver(() => {
                if (!el.checkVisibility()) { if (phases.size) observe.disconnect(); return; }
                if (el.dataset.phase !== 'linking' || (bar.checkVisibility() && bar.max > 0)) {
                    phases.add(el.dataset.phase);
                }
            });
            observe.observe(el, {subtree:true, attributes:true});
            return phases;
        }''')
        page.locator('.ringside output').evaluate('''el => {
            const changes = new MutationObserver(() => {
                if (!el.checkVisibility({visibilityProperty: true})) return;
                const line = el.innerText;
                console.info('Room: 5B: ' + line);
                if (line.includes('I said a silent night')) changes.disconnect();
            });
            changes.observe(el, {childList: true, subtree: true, attributes: true});
        }''')
        with page.expect_console_message(lambda m: m.type == 'error' or m.text.startswith('Room: webglcontextlost') or
                                         (m.text.startswith('Room: 5B: ') and 'I said a silent night' in m.text)) as answer:
            page.get_by_role('button', name='Klopfen').tap()
        require(answer.value.text.startswith('Room: 5B: '), '5B entry failed: ' + answer.value.text[:300])
        require({'loading', 'linking'} <= set(admission.evaluate('phases => [...phases]'))
                and page.locator('.duel-entry').is_hidden(), 'Missing or stuck 5B loading indicator')
        admission.dispose()
        page.keyboard.down('w')
        try:
            page.evaluate('''async timeout => {
                const deadline=performance.now()+timeout;
                while(__rage().feet[0]>3.8 || !__rage().steps){
                    if(performance.now()>deadline)throw Error('Could not enter 5B');
                    await new Promise(requestAnimationFrame);
                }
            }''', timeout)
        finally:
            page.keyboard.up('w')
        page.keyboard.press('Escape')
        page.locator('#undo').click()
        page.locator('#resume').click()
        page.get_by_role('button', name='Klopfen').wait_for()
        require(page.evaluate('__rage().undo===0 && __rage().feet[0]>4.4'), 'Undo left player inside 5B')
        for name in ('5b-bruno-', '5b-door-', '5b-entrance-', 'bout-'):
            if not any(p.startswith(name) for p in read):
                sound = page.locator('#sound').text_content()
                loaded = sorted(p for p in read if p.startswith(('5b-', 'bout-')))
                raise ValueError(f'Missing {name} ({sound}, downloaded {loaded})')
        require(page.evaluate("document.querySelector('figure canvas').getContext('webgl2').getError()") == 0,
                'WebGL error in 5B')
        require(not errors, f'Christmas: {errors[:5]}')
        print('Christmas: project path, audio, touch knock, entry and undo OK', flush=True)
    finally:
        if errors:
            print(f'Christmas errors: {errors[:5]}', flush=True)
        page.close()


def check_title(page):
    require(page.title() == TITLE and page.locator('#room-name').inner_text().strip() == TITLE, 'Wrong game title')
    require(page.locator('#quick-play').is_visible(), 'Play button missing')
    require(page.locator('video').count() == 1 and page.evaluate("""() => {
        const clip = document.querySelector('#stage[aria-hidden=true] video');
        return clip && clip.loop && clip.muted && clip.playsInline && !clip.controls;
    }"""), 'Expected only a muted, inline menu background')
    # Don't navigate away or remove the video while Chromium is still fetching it.
    page.wait_for_function("""() => {
        const clip = document.querySelector('#stage video');
        if (clip.hidden && clip.paused) {
            const quality = clip.getVideoPlaybackQuality();
            const poster = document.querySelector('#stage img');
            return quality.totalVideoFrames >= 60 && quality.droppedVideoFrames > 30 &&
                   poster.complete && poster.naturalWidth && !clip.error;
        }
        return !clip.hidden && !clip.paused && clip.currentTime > 0 && clip.buffered.length &&
               clip.buffered.end(clip.buffered.length - 1) >= clip.duration - 0.1;
    }""")
    # A failed texture upload leaves a solid glass panel instead of the letters.
    title = page.locator('.title-block.optical canvas')
    title.wait_for()
    require(title.evaluate("""canvas => {
        const gl = canvas.getContext('webgl2');
        return gl && gl.getError() === gl.NO_ERROR;
    }"""), 'Glass title failed to render')
    require(not page.locator('#all-rooms, #rooms, #open-room, #room-file, #current-room, '
                             '#prev-room, #next-room, [data-world], input[type=file]').count(),
            'Unexpected level selection or import')


def check_wheel_walk(page):
    # Change direction before releasing Q. Opposed keys must cancel until
    # the old key comes up, then only the newly held direction should move.
    keys = page.keyboard
    for old, new in [('s', 'w'), ('w', 's'), ('a', 'd'), ('d', 'a')]:
        start = page.evaluate('__rage().feet')
        keys.down(old)
        keys.down('q')
        keys.down(new)
        page.clock.fast_forward(50)
        require(page.evaluate('__rage().wheel') and page.evaluate('__rage().feet') == start,
                'Moved inside the tool wheel')
        keys.up('q')
        page.clock.fast_forward(50)
        require(page.evaluate('__rage().feet') == start, f'{old} overrode {new} after Q')
        keys.up(old)
        page.clock.fast_forward(50)
        keys.up(new)
        end, look = page.evaluate('[__rage().feet, __rage().look]')
        dx, dz = end[0] - start[0], end[2] - start[2]
        forward, right = dx * look[0] + dz * look[2], dz * look[0] - dx * look[2]
        along, across = (forward, right) if new in 'ws' else (right, forward)
        require((along if new in 'wd' else -along) > .01 and abs(across) < 1e-6,
                f'Wrong direction for {new} after Q')
        page.clock.fast_forward(50)
        require(page.evaluate('__rage().feet') == end, f'{new} stuck after release')


def exercise_room(page, packed_parts, screenshot=None):
    state = page.evaluate('window.__rage()')
    require(state['state'] == 'running' and state['mode'] == 'walk' and state['packedParts'] == packed_parts
            and state['parts'] >= packed_parts,
            'The full apartment did not start')
    require(not page.evaluate('!!document.fullscreenElement || !!document.pointerLockElement'),
            'Starting the game captured the mouse or forced fullscreen')
    require(page.evaluate('''() => {
        const gl = document.querySelector('figure canvas').getContext('webgl2');
        return gl.drawingBufferWidth === 1600 && gl.drawingBufferHeight === 1000 && !gl.isContextLost();
    }'''), 'Full-size game buffer missing')
    require(page.title() == TITLE and page.locator('#world-name').text_content() == TITLE, 'Wrong room title')
    if screenshot:
        page.screenshot(path=screenshot / 'apartment.jpg')

    # Use the picker only to find the angle of a reachable surface. All interactions are real inputs.
    page.clock.fast_forward(100)
    page.keyboard.press('Space')
    for _ in range(3):
        page.clock.fast_forward(100)
    require(page.evaluate('__rage().feet[1]') > state['feet'][1] + .25, 'Space did not lift the player')
    for _ in range(7):
        page.clock.fast_forward(100)
    landed = page.evaluate('__rage()')
    require(landed['feet'] == state['feet'] and not landed['hits'], 'Jump moved the player or fired a tool')
    check_wheel_walk(page)
    # Under pointer lock the trip from Play to the mouse origin also turns
    # the camera. Establish that origin before measuring any relative angle.
    page.mouse.move(640, 400)
    for _ in range(6):
        page.keyboard.down('w')
        for _ in range(3):
            page.clock.fast_forward(100)
        page.keyboard.up('w')
        for _ in range(3):
            page.clock.fast_forward(100)
        aim = page.evaluate('''() => {
            const {look, view} = __rage();
            for (const v of [.5,.64,.8,.35,.92,.18]) {
                for (const u of [.5,.35,.65,.2,.8,.08,.92]) {
                    const hit = __rage(u, v);
                    if (!hit?.point) continue;
                    // A single ray grazing a silhouette can miss after converting the
                    // angle to whole mouse pixels. Aim inside a reachable surface.
                    if ([[.004,0],[-.004,0],[0,.006],[0,-.006]].some(
                        ([dx,dy]) => __rage(u+dx,v+dy)?.id !== hit.id)) continue;
                    const {x,y,z} = hit.point;
                    const yaw = Math.atan2(x-view[0], view[2]-z) - Math.atan2(look[0], -look[2]);
                    const pitch = Math.asin(look[1]) - Math.atan2(y-view[1], Math.hypot(x-view[0],z-view[2]));
                    return [Math.atan2(Math.sin(yaw),Math.cos(yaw)), pitch];
                }
            }
        }''')
        if aim:
            break
    require(aim, 'Apartment: no target within reach')
    require(math.dist(state['feet'], page.evaluate('__rage().feet')) > .02, 'Apartment: cannot walk')
    # With pointer lock, moving alone aims and a click is already a strike.
    drag = not page.evaluate('!!document.pointerLockElement') and math.hypot(*aim) > .015
    if drag:
        page.mouse.down()
    page.mouse.move(640 + round(aim[0] / .003), 400 + round(aim[1] / .003),
                    steps=max(1, math.ceil(math.hypot(*aim) / .6)))
    if drag:
        page.mouse.up()
    page.keyboard.press('Enter')
    for _ in range(7):
        page.clock.fast_forward(100)
    after = page.evaluate('__rage()')
    require(len(after['hits']) == 1 and after['hits'][0]['effect'], 'Apartment: missed interaction')
    page.keyboard.press('Escape')
    page.locator('#pause-menu[open]').wait_for()
    page.clock.fast_forward(750)
    page.keyboard.press('Escape')
    require(page.evaluate('__rage().state === "paused" && !document.pointerLockElement'),
            'Repeated Escape resumed play or recaptured the mouse')
    page.locator('#undo').click()
    restored = page.evaluate('__rage()')
    require(not restored['hits'] and restored['loose'] == state['loose'] and page.locator('#undo').is_disabled(),
            'Apartment: undo did not restore initial damage')
    page.locator('#resume').click()
    page.locator('#game[data-state="running"]').wait_for()
    require(not page.evaluate('!!document.fullscreenElement'), 'Resuming the game forced fullscreen')
    print(f'{TITLE}: {state["parts"]} parts, windowed start, jump, walk, hit, undo, windowed resume OK', flush=True)
    return state['parts']


def check_spray(page):
    # The previous undo leaves the crosshair on a reachable, intact surface.
    before = page.evaluate('__rage()')
    # A quick tap with no direction must not change the tool. The arrow alternatives
    # use the same hold/release contract when the runner cannot capture the mouse.
    page.keyboard.press('q')
    require(page.evaluate('!__rage().wheel && __rage().tool === "axe"'), 'Neutral Q changed the tool')
    page.keyboard.down('q')
    page.keyboard.press('ArrowLeft')
    require(page.evaluate('__rage().wheel && __rage().tool === "axe"'), 'Q applied a preview early')
    page.keyboard.up('q')
    require(page.evaluate('!__rage().wheel && __rage().tool === "spray"'), 'Releasing Q did not equip the can')
    color = page.evaluate('__rage().spray.color')
    page.keyboard.down('e')
    page.keyboard.press('ArrowRight')
    require(page.evaluate('__rage().wheel && __rage().spray.color') == color, 'E applied a preview early')
    page.keyboard.up('e')
    require(page.evaluate('!__rage().wheel && __rage().spray.color') == (color + 1) % 20,
            'Releasing E did not change paint')
    page.keyboard.down('Enter')
    for _ in range(30):
        page.clock.fast_forward(100)
    page.keyboard.up('Enter')
    painted = page.evaluate('__rage()')
    hits = painted['hits']
    require(len(hits) == 1 and hits[0]['tool'] == 'spray' and hits[0].get('samples', 0) > 1
            and not hits[0]['broken'] and painted['loose'] == before['loose']
            and painted['undo'] == before['undo'] + 1 and not painted['held'],
            'Holding the spray can must paint without damaging the surface')


def switch_radio(page, key, genre):
    # The page has already reached networkidle. Waiting for that load state
    # again can exit before the new stream starts and abort it on navigation.
    with page.expect_request_finished(
        lambda req: req.resource_type == 'media' and urlsplit(req.url).path.endswith('.mp3')
    ) as transfer:
        page.keyboard.press(key)
    song = page.evaluate('__rage().radio')
    require(song['genre'] == genre and Path(urlsplit(transfer.value.url).path).name.startswith(song['track'] + '-'),
            f'Unexpected radio stream after {key}')
    page.wait_for_function('track => __rage().radio.track === track && __rage().radio.playing',
                           arg=song['track'], polling=50)
    return song


WARP = ['--enable-gpu', '--use-angle=d3d11-warp', '--ignore-gpu-blocklist']


def check_graphics_fallback(pw, url):
    """Real browser processes, no renderer spoofing or synthetic GL errors."""
    cases = [
        ('no WebGL', ['--disable-webgl'], 'WebGL 2'),
        ('no WebGL 2', ['--disable-webgl2'], 'WebGL 2'),
        ('software', ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], 'software rendering'),
        ('no WebAssembly', ['--js-flags=--jitless'], 'WebAssembly'),
    ]
    if sys.platform == 'win32':
        cases.append(('WARP', WARP, 'software rendering'))
    for name, args, warning in cases:
        browser = pw.chromium.launch(channel='chrome' if sys.platform == 'win32' else 'chromium', args=args)
        try:
            page = browser.new_page(service_workers='block')
            errors, requests = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: requests.append(urlsplit(r.url).path))
            cdp = browser.new_browser_cdp_session()

            def cpu():
                rows = cdp.send('SystemInfo.getProcessInfo')['processInfo']
                return {p['id']: p['cpuTime'] for p in rows}

            page.goto(url + '?qa=1')
            page.locator('#quick-play').wait_for()
            page.evaluate('Promise.all([...document.images].map(i => i.decode()))')
            page.wait_for_load_state('networkidle')
            # Network idle doesn't mean the software compositor has presented
            # the first frame. Bound that wait separately from sustained CPU.
            page.screenshot(timeout=5000)
            before, start = cpu(), time.monotonic()
            page.wait_for_timeout(1200)
            after = cpu()
            cores = sum(after[p] - before[p] for p in before.keys() & after.keys()) / (time.monotonic() - start)
            require(cores < .75, f'{name}: idle menu used {cores:.2f} CPU cores')
            require(page.evaluate('''() => {
                const video = document.querySelector('#stage video');
                return video.hidden && video.paused && !video.currentSrc && !document.querySelector('.title-block canvas');
            }'''), f'{name}: menu started animation')
            page.locator('#quick-play').click()
            page.locator('#graphics-error[open]').wait_for(timeout=5000)
            require(warning in page.locator('#graphics-message').inner_text(), f'{name}: wrong explanation')
            page.keyboard.press('Escape')
            page.locator('#graphics-error').wait_for(state='hidden')
            require(not errors and page.locator('#game').is_hidden() and
                    not page.evaluate('!!document.pointerLockElement || !!history.state?.playing') and
                    not any(re.search(r'/(?:session|apartment)-[\w-]{8}\.js$|\.(webm|json|bin|wav)$', path)
                            for path in requests),
                    f'{name}: unsupported Play entered the room or requested game assets: {errors[:3]} {requests[-4:]}')
            print(f'Chromium: {name}, static menu {cores:.2f} cores, no room downloads or capture', flush=True)
        finally:
            browser.close()


def check_recovery(page):
    """A graphics reset must not spend an undo step or resume play on its own."""
    page.keyboard.press('Escape')
    page.locator('#pause-menu[open]').wait_for()
    page.clock.resume()
    before = page.evaluate('__rage()')
    extension = page.evaluate_handle('''() => {
        const gl = document.querySelector('figure canvas').getContext('webgl2');
        const ext = gl.getExtension('WEBGL_lose_context');
        ext.loseContext();
        return ext;
    }''')
    progress = page.locator('#graphics-progress')
    progress.wait_for()
    page.keyboard.press('Enter')
    page.keyboard.press('Escape')
    require(page.locator('#resume').is_disabled() and page.locator('#menu').is_visible()
            and page.locator('#menu').is_enabled() and page.locator('#undo').is_hidden()
            and page.locator('#clear').is_hidden() and progress.inner_text(),
            'The lost context left a live game action or stranded Exit')
    extension.evaluate('ext => ext.restoreContext()')
    page.locator('#pause-menu[open] #resume:enabled').wait_for(timeout=60_000 if sys.platform == 'darwin' else 300_000)
    after = page.evaluate('__rage()')
    require(after['state'] == 'paused' and not after['memory']['recovering'] and progress.is_hidden()
            and before['hits'] == after['hits'] and before['undo'] == after['undo'] > 0
            and after['memory']['paintBytes'] == before['memory']['paintBytes'] > 0
            and page.locator('#undo').is_enabled() and not page.evaluate('!!document.pointerLockElement'),
            'Restoring graphics lost paint, changed undo history or captured input')
    page.locator('#resume').click()
    page.locator('#game[data-state="running"]').wait_for()
    print('Chromium: graphics restored, paint and undo preserved, explicit Resume OK', flush=True)


def check_shutdown(browser, url, options):
    page = browser.new_page(service_workers='block', reduced_motion='reduce')
    page.goto(url + options)
    with page.expect_request(url + 'assets/flat-*.json'):
        page.locator('#quick-play').click()
    # One GPU slot. A competing WebGL surface during the download must not
    # strand the game on an evicted context before it gets to its first draw.
    other = page.evaluate_handle('''() => {
        const c = document.createElement('canvas');
        c.width = c.height = 1;
        return c.getContext('webgl2');
    }''')
    require(other.evaluate('gl => !!gl && !gl.isContextLost()'), 'Could not open the competing WebGL surface')
    # Close during texture submission, not while waiting for the first byte.
    page.locator('#start .room-step').filter(has_text='Applying textures').wait_for(timeout=90_000)
    start = time.monotonic()
    browser.close()
    elapsed = time.monotonic() - start
    require(elapsed < 3, f'Chromium took {elapsed:.2f}s to close during loading')
    print(f'Chromium: single-context handoff OK, closed during loading in {elapsed:.2f}s', flush=True)


def check_stalled_start(browser, url, options):
    """A pending room request must not trap the player behind the loading loop."""
    page = browser.new_page(service_workers='block', reduced_motion='reduce')
    pending = []
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    manifest = url + 'assets/flat-*.json'

    def intercept(route):
        request = route.request
        if request.method != 'GET' or not request.url.startswith(url):
            errors.append('unexpected request')
            route.abort()
        elif re.search(r'/flat-[\w-]{8}\.json$', request.url):
            pending.append(route)  # simulate a connection that never produces headers
        else:
            route.continue_()

    try:
        page.route('**/*', intercept)
        page.clock.install()
        page.goto(url + options)
        navigation = page.context.new_cdp_session(page)
        def history_index():
            return navigation.send('Page.getNavigationHistory')['currentIndex']

        menu_index = history_index()
        with page.expect_request(manifest):
            page.locator('#quick-play').click()
        require(page.locator('#start .loading-mug').is_visible(), 'Missing loading screen')
        require(not page.evaluate('!!document.pointerLockElement'), 'Loading captured the mouse')
        page.locator('#pause').click()
        page.locator('#game[data-state="paused"]').wait_for()
        page.clock.fast_forward(180_000)
        page.keyboard.press('Escape')
        require(len(pending) == 1 and page.locator('#pause-menu[open]').is_visible(),
                'A paused transfer timed out or Escape resumed it')
        page.locator('#resume').click()
        require(not page.evaluate('!!document.pointerLockElement'), 'Resuming a download captured the mouse')
        with page.expect_request(manifest):
            page.clock.fast_forward(16_000)
        page.clock.fast_forward(16_000)
        page.locator('#game[data-state="failed"] #pause-menu[open]').wait_for()
        message = page.locator('#pause-msg').inner_text()
        require('room files' in message and 'WebGL' not in message, f'Misreported failed download: {message}')
        require(len(pending) == 2 and not errors and not page.locator('#resume').is_visible(),
                f'Expected one retry, then a recoverable failure: {errors[:3]}')
        page.locator('#menu').click()
        page.locator('#quick-play').wait_for()
        require(history_index() == menu_index, 'Exit left a duplicate menu in browser history')
        with page.expect_request(manifest):
            page.locator('#quick-play').click()
        page.locator('#pause').click()
        page.locator('#pause-menu[open]').wait_for()
        page.go_back()
        page.locator('#quick-play').wait_for()
        require(history_index() == menu_index and not page.evaluate('!!document.pointerLockElement'),
                'Back did not return to the original menu')
        print('Chromium: pause, stalled transfer, one retry, Exit and Back during loading OK', flush=True)
    finally:
        page.close()


def observe_startup(page):
    """Record actual loading progress even if the driver never returns a frame."""
    def report(msg):
        if msg.text.startswith('Room: ') or msg.type == 'error' or (
            msg.type == 'warning' and ('WebGL' in msg.text or 'GPU' in msg.text)
        ):
            print(msg.text[:400], flush=True)

    page.on('console', report)
    page.on('pageerror', lambda e: print(f'Browser error: {str(e)[:400]}', flush=True))
    page.evaluate('''() => {
        const game = document.querySelector('#game');
        const alert = document.querySelector('#graphics-error');
        const glCanvas = game.querySelector('figure canvas');
        // Report native calls, not poll iterations. A long shader compile and
        // a stuck draw would otherwise both look like a generic test timeout.
        const api = WebGL2RenderingContext.prototype;
        const calls = { linkProgram: api.linkProgram, fenceSync: api.fenceSync, useProgram: api.useProgram };
        const linked = new WeakMap(), firstUse = new Set();
        let links = 0, fences = 0, batch = [];
        api.linkProgram = function(program) {
            const value = calls.linkProgram.call(this, program);
            if (this.canvas === glCanvas) {
                linked.set(program, ++links);
                if (links === 1 || links % 8 === 0) console.info(`Room: linkProgram ${links}`);
            }
            return value;
        };
        api.useProgram = function(program) {
            const id = linked.get(program);
            if (id && !firstUse.has(id)) {
                firstUse.add(id);
                batch.push(id);
            }
            return calls.useProgram.call(this, program);
        };
        api.fenceSync = function(...args) {
            const value = Reflect.apply(calls.fenceSync, this, args);
            if (this.canvas === glCanvas) {
                ++fences;
                if (batch.length || fences === 1 || fences % 8 === 0)
                    console.info(`Room: fenceSync ${fences}, first use: ${batch.join(',') || 'none'}`);
                batch.length = 0;
            }
            return value;
        };
        for (const name of ['webglcontextlost', 'webglcontextrestored'])
            glCanvas.addEventListener(name, e => console.info(`Room: ${name} ${e.statusMessage || ''}`));
        let previous;
        function report() {
            const stage = game.hasAttribute('data-recovering') ? '#graphics-progress' : '#start .room-step';
            const text = alert.open ? alert.innerText : game.querySelector(stage)?.textContent || '';
            const label = `${game.dataset.state} ${text.split(' · ')[0]} (${document.visibilityState})`;
            if (previous !== label) console.info('Room: ' + label);
            previous = label;
            if (game.dataset.state === 'running') {
                Object.assign(api, calls);
                progress.disconnect();
                document.removeEventListener('visibilitychange', report);
            }
        }
        const progress = new MutationObserver(report);
        for (const el of [game, alert]) progress.observe(el, {
            attributes: true, attributeFilter: ['data-state', 'data-recovering', 'open'], childList: true, subtree: true
        });
        document.addEventListener('visibilitychange', report);
    }''')


def smoke(root, packed_parts, screenshot):
    from playwright.sync_api import sync_playwright
    with (PreviewServer(('127.0.0.1', 0), lambda *args: Handler(*args, directory=root)) as server,
          sync_playwright() as pw, tempfile.TemporaryDirectory() as diagnostics):
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/{SLUG}/'
        check_graphics_fallback(pw, url)
        software_gl = sys.platform == 'win32' or (sys.platform == 'linux' and os.environ.get('LIBGL_ALWAYS_SOFTWARE') == '1')
        options = '?qa=1' if sys.platform == 'darwin' else '?qa=1&software=1'
        limit = '--max-active-webgl-contexts=1'
        if sys.platform == 'darwin':
            browser = pw.chromium.launch(channel='chromium', args=[limit, '--use-angle=metal', '--enable-gpu'])
        elif sys.platform == 'win32':
            # Only the loopback URL can run the game on WARP. Verify the actual
            # driver below so a silent SwiftShader fallback cannot pass this job.
            log = Path(diagnostics) / 'chrome.log'
            browser = pw.chromium.launch(channel='chrome', args=[
                # No speaker on the hosted runner. Chromium processes Web Audio
                # on its clocked virtual output (AudioManagerBase::MakeAudioOutputStreamProxy).
                limit, *WARP, '--disable-audio-output', '--enable-logging', f'--log-file={log}',
            ])
        elif software_gl:
            # Xvfb + Mesa uses llvmpipe rather than the headless shell's
            # SwiftShader. Keep the full game resolution, materials and shadows.
            browser = pw.chromium.launch(headless=False, args=[limit, '--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist'])
        else:
            browser = pw.chromium.launch(args=[limit, '--enable-unsafe-swiftshader'])
        try:
            page = browser.new_page(viewport={'width': 1280, 'height': 800}, service_workers='block', accept_downloads=False)
            errors = []
            def local_only(route):
                if route.request.url.startswith(url) and route.request.method == 'GET':
                    route.continue_()
                else:
                    errors.append('unexpected request')
                    route.abort()
            page.context.route('**/*', local_only)
            page.on('pageerror', lambda err: errors.append(str(err)))
            # Three also reports shader failures without throwing.
            page.on('console', lambda m: errors.append(m.text[:250]) if m.type == 'error' else None)
            page.on('requestfailed', lambda r: errors.append(
                f'{r.resource_type}: {urlsplit(r.url).path!r} ({r.failure!r})'))
            page.on('response', lambda r: errors.append(f'HTTP {r.status}: {urlsplit(r.url).path}')
                    if r.status >= 400 else None)
            page.clock.install()
            page.goto(url + options)
            require(page.locator('input, form').count() == 2 and page.locator('#editions input[type=radio][name=edition]').count() == 2,
                    'Only the two edition switches belong in the static game')
            policy = page.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute('content')
            connections = [d.split() for d in policy.split(';') if d.strip().startswith('connect-src')]
            require(connections == [['connect-src', "'self'", 'blob:', 'data:']], 'External connections enabled')
            preview = SITE + 'share.jpg?v=glass'
            expected = {'og:url': SITE, 'og:image': preview, 'twitter:card': 'summary_large_image',
                        'og:image:width': '1920', 'og:image:height': '1080', 'og:image:type': 'image/jpeg',
                        'twitter:image': preview, 'twitter:title': TITLE, 'og:title': TITLE}
            for key, value in expected.items():
                attr = 'property' if key.startswith('og:') else 'name'
                require(page.locator(f'meta[{attr}="{key}"]').get_attribute('content') == value, f'Bad card: {key}')
            require(page.locator('link[rel=canonical]').get_attribute('href') == SITE, 'Wrong canonical URL')
            alt = page.locator('meta[property="og:image:alt"]').get_attribute('content')
            require(alt and page.locator('meta[name="twitter:image:alt"]').get_attribute('content') == alt,
                    'Missing or inconsistent preview description')
            require(page.evaluate('''async () => {
                const card = new Image(), icon = new Image();
                const image = new URL(document.querySelector('meta[property="og:image"]').content);
                card.src = image.pathname + image.search;
                icon.src = document.querySelector('link[rel=icon]').href;
                await Promise.all([card.decode(), icon.decode()]);
                return card.naturalWidth === 1920 && card.naturalHeight === 1080 &&
                    icon.naturalWidth >= 32 && icon.naturalWidth === icon.naturalHeight;
            }'''), 'Invalid preview or favicon dimensions')
            for href in page.locator('a[href]').evaluate_all('links => links.map(a => a.href)'):
                target = urlsplit(href)
                if target.scheme == 'https' and target.hostname != urlsplit(SITE).hostname:
                    continue  # external attribution links are not fetched by CI
                require(href.startswith(url) and page.request.head(href, max_redirects=0).ok, 'Broken local link')
            check_title(page)
            page.locator('#how-to').click()
            require(page.locator('#help[open]').is_visible(), 'Help did not open')
            page.locator('#help .close').click()
            page.evaluate('Promise.all([...document.querySelectorAll("img[src]")].map(i => i.decode()))')
            if screenshot:
                page.screenshot(path=screenshot / 'menu.jpg')
            # A stale hash must not affect the launch.
            page.goto(url + options + '#legacy')
            page.keyboard.press('ArrowRight')
            check_title(page)
            observe_startup(page)
            page.locator('#quick-play').click()
            # Keep shader and GPU waits on a running clock until the first render.
            ready = page.locator('#game:is([data-state="running"], [data-state="failed"], [data-state="paused"]), '
                                 '#graphics-error[open]')
            ready.wait_for(timeout=60_000 if sys.platform == 'darwin' else 300_000)
            require(not errors and page.locator('#game').get_attribute('data-state') == 'running',
                    f'Failed to start: {errors[:5]}')
            now = datetime.fromtimestamp(page.evaluate('Date.now()') / 1000, timezone.utc)
            page.clock.pause_at(now + timedelta(seconds=5))
            if software_gl:
                # The stepped frames can queue behind a software renderer.
                # Keep real clicks and wait for the compositor's stability check.
                page.set_default_timeout(120_000)
            exercise_room(page, packed_parts, screenshot)
            check_spray(page)
            renderer = page.evaluate('''() => {
                const gl = document.querySelector('figure canvas').getContext('webgl2');
                const info = gl.getExtension('WEBGL_debug_renderer_info');
                return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
            }''')
            require(renderer, 'Lost WebGL context')
            require(page.evaluate("document.querySelector('figure canvas').getContext('webgl2').getError()") == 0,
                    'WebGL error after room loading and play')
            print(f'WebGL: {renderer}', flush=True)
            if sys.platform == 'win32':
                require('Direct3D11' in renderer and ('Microsoft Basic Render Driver' in renderer or 'WARP' in renderer),
                        'Expected the Direct3D 11 WARP driver, not another ANGLE backend')
            # A number key switches stations without opening the tool wheel.
            current = page.evaluate('__rage().radio')
            song = switch_radio(page, 'r', 'spray')
            title = page.locator('#radio-title')
            require(song['track'] != current['track'] and title.is_visible() and song['title'] in title.inner_text(),
                    'R did not announce the next spray track')
            switch_radio(page, '1', 'drill')
            require(not title.is_visible(), 'A spray track remained on screen after switching to the axe')
            check_recovery(page)
            require(page.evaluate("document.querySelector('figure canvas').getContext('webgl2').getError()") == 0,
                    'WebGL error after context recovery')
            page.keyboard.press('Escape')
            page.locator('#menu').click()
            page.locator('#quick-play').wait_for()
            check_title(page)
            require(not errors, f'Browser failed: {errors[:5]}')
            print('Chromium: single map, project path, links, social card, old hash and exit OK')
            page.close()
            check_christmas(browser, url, options)
            check_stalled_start(browser, url, options)
            check_shutdown(browser, url, options)
        finally:
            if browser.is_connected():
                browser.close()
            if sys.platform == 'win32' and log.is_file():
                # The browser console reports E_FAIL, not the underlying
                # D3D compiler diagnostic. Never publish the Chrome log.
                with log.open(encoding='utf-8', errors='replace') as stream:
                    for line in stream:
                        error = re.search(r'error X[0-9]{4}: .*', line)
                        if error:
                            print('D3D compiler:', error.group()[:300], flush=True)
            server.shutdown()


def check(screenshot=None, previous=None):
    site = Path(__file__).resolve().parents[1] / 'dist'
    packed_parts = validate(site)
    if previous is not None:
        # Exact asset trees served with earlier menus, pinned to the revisions in pages.yml.
        keep_cached_assets(site, previous / '0.6.1/dist', 'ded7543746504ef4f0ed552da42b4d1ab363120fdef7eae061c9e11fc8e4ad2b')
        keep_cached_assets(site, previous / '0.6.0/dist', '8c00d5dc35b4de8c9c5fbf2f102e6b8172a7419492322f84f2d581a872eded0e')
        keep_cached_assets(site, previous / '0.5.7/dist', 'ea90542d2d12f360819de44aca07a8d9b3974485997617dbc7b5e775571f3559')
        keep_cached_assets(site, previous / '0.5.6/dist', '0696efc41186b9fd0662e95bd87343839e8b33957a120935714ea4f7bc888376')
        keep_cached_assets(site, previous / '0.5.5/dist', 'c6b57ce79be041644c39e3f790a93985928d1cd77600e314363ac6ea0f25b10c')
        keep_cached_assets(site, previous / '0.5.4/dist', '22b8c40fd7cbb791f6946fd2cf6faad40ab8a1d57ebe1882af9e61093527385f')
    # Expose only dist/ on loopback, at the same subpath as on GitHub Pages.
    with tempfile.TemporaryDirectory(dir=site.parent if sys.platform == 'win32' else None) as root:
        if sys.platform == 'win32':
            # Windows may not permit directory symlinks on a standard account.
            shutil.copytree(site, Path(root) / SLUG, copy_function=os.link)
        else:
            (Path(root) / SLUG).symlink_to(site, target_is_directory=True)
        smoke(root, packed_parts, screenshot)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--previous', type=Path, help='Add cached-menu dependencies to a fresh Pages build')
    check(previous=parser.parse_args().previous)
