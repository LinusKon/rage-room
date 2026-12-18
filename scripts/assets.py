"""Install the versioned apartment locally. No game requests go to GitHub Releases."""
import argparse
import hashlib
import re
import shutil
import tempfile
import zipfile
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://github.com/LinusKon/rage-room/releases/download/apartment-v5/apartment-v5.zip'
SHA256 = 'c8d690ca0d48efa4a93ef61394022b41c5ed1ae85657f4b5eb46e3f7ca720f71'
SIZE = 128_282_391
ENTRY = re.compile(r'(?:apartment/[A-Za-z0-9_-]+\.(?:bin|webp|json)|audio/[A-Za-z0-9_-]+\.(?:wav|mp3)|'
                   r'foyer/(?:flight\.webm|(?:flight|masthead)\.webp|contacts\.(?:json|wav)|'
                   r'(?:leanback|westside|quiet-hours|last-train|curbside|drop-cloth|hairline)\.mp3)|CREDITS\.txt)')


def install(archive_path):
    target = ROOT / 'content'
    if target.exists() or target.is_symlink():
        raise SystemExit('content/ already exists. Move it aside before installing a new pack.')
    with tempfile.TemporaryDirectory(dir=ROOT) as directory:
        work = Path(directory)
        packed = work / 'pack.zip'
        digest = hashlib.sha256()
        total = 0
        with (archive_path.open('rb') if archive_path else urlopen(URL, timeout=90)) as source, packed.open('xb') as output:
            while block := source.read(1024 * 1024):
                total += len(block)
                if total > SIZE:
                    raise SystemExit('The apartment download is larger than expected.')
                digest.update(block)
                output.write(block)
        if total != SIZE or digest.hexdigest() != SHA256:
            raise SystemExit('Apartment checksum mismatch. Nothing installed.')

        # The exact archive is pinned above. Write regular files in a new directory,
        # never follow links or unpack project files into the working tree.
        ready = work / 'content'
        with zipfile.ZipFile(packed) as archive:
            for item in archive.infolist():
                if not ENTRY.fullmatch(item.filename):
                    raise SystemExit('Unexpected file in the apartment pack.')
                path = ready / item.filename
                path.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(item) as src, path.open('xb') as out:
                    shutil.copyfileobj(src, out)
        ready.rename(target)
    print('Apartment installed. SHA-256:', SHA256)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', nargs='?', type=Path, help='Use a downloaded apartment-v5.zip')
    args = parser.parse_args()
    try:
        install(args.archive)
    except (OSError, zipfile.BadZipFile) as error:
        raise SystemExit(f'Could not install the apartment: {error}') from None
