"""Install both versioned editions locally. No game requests go to GitHub Releases."""
import argparse
import hashlib
import re
import shutil
import tempfile
import zipfile
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://github.com/LinusKon/rage-room/releases/download/apartment-v6/apartment-v6.zip'
SHA256 = 'eca43a928d5b4ab5f5a49392c6410fac2c8fea17833986a45e2d316f1d9727c3'
SIZE = 129_418_494
ENTRY = re.compile(r'(?:apartment/[A-Za-z0-9_-]+\.(?:bin|webp|json)|audio/[A-Za-z0-9_-]+\.(?:wav|mp3)|'
                   r'foyer/(?:flight\.webm|(?:flight|masthead)\.webp|contacts\.(?:json|wav)|'
                   r'(?:wear-and-tear|stud-finder|deadbolt|double-parked|curbside|drop-cloth|glass-tax)\.mp3)|CREDITS\.txt)')


CHRISTMAS_URL = 'https://github.com/LinusKon/rage-room/releases/download/christmas-v2/christmas-v2.zip'
CHRISTMAS_SHA256 = 'b7b2e23409254f0d22c67f694248df9332516bde6f57806e33eeb0b6dfff1f4b'
CHRISTMAS_SIZE = 28026003
CHRISTMAS_ENTRY = re.compile(r'christmas/(?:CREDITS\.txt|voice/[a-zA-Z0-9_-]+\.mp3|'
                             r'[a-zA-Z0-9_-]+\.(?:bin|json|webp|webm|wav|mp3))')


def unpack(ready, path, url, expected, size, entry):
    name = url.rsplit('/', 1)[1]
    packed = ready.parent / name
    digest = hashlib.sha256()
    total = 0
    with (path.open('rb') if path else urlopen(url, timeout=90)) as source, packed.open('xb') as out:
        while block := source.read(1024 * 1024):
            total += len(block)
            if total > size:
                raise SystemExit(f'{name} exceeds the expected size.')
            digest.update(block)
            out.write(block)
    if total != size or digest.hexdigest() != expected:
        raise SystemExit(f'{name}: checksum mismatch. Nothing installed.')
    with zipfile.ZipFile(packed) as archive:
        for item in archive.infolist():
            if not entry.fullmatch(item.filename):
                raise SystemExit(f'Unexpected file in {name}.')
            dest = ready / item.filename
            dest.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(item) as src, dest.open('xb') as out:
                shutil.copyfileobj(src, out)
    print(f'Verified {name}: {expected}')


def install(apartment, christmas):
    target = ROOT / 'content'
    if target.exists() or target.is_symlink():
        raise SystemExit('content/ already exists. Move it aside before installing new packs.')
    # Never leave an apparently usable apartment after an interrupted or
    # invalid second download. Only regular files in a fresh directory.
    with tempfile.TemporaryDirectory(dir=ROOT) as directory:
        ready = Path(directory) / 'content'
        unpack(ready, apartment, URL, SHA256, SIZE, ENTRY)
        unpack(ready, christmas, CHRISTMAS_URL, CHRISTMAS_SHA256, CHRISTMAS_SIZE, CHRISTMAS_ENTRY)
        ready.rename(target)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apartment', nargs='?', type=Path, help='Use a downloaded apartment-v6.zip')
    parser.add_argument('christmas', nargs='?', type=Path, help='Use a downloaded ' + CHRISTMAS_URL.rsplit('/', 1)[1])
    args = parser.parse_args()
    try:
        install(args.apartment, args.christmas)
    except (OSError, zipfile.BadZipFile) as error:
        raise SystemExit(f'Could not install the game: {error}') from None
