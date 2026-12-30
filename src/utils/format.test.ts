import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSavePickerTypes,
  calculateEtaSeconds,
  ensureFileExtension,
  formatBytes,
  formatEta,
  formatPairingCode,
  getFileCategory,
  getFileExtension,
  resolveMimeType,
  sanitizeFilename,
} from './format';

test('formatBytes formats zero through terabytes cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatBytes(10.2 * 1024 * 1024 * 1024), '10.2 GB');
});

test('calculateEtaSeconds and formatEta reflect observed throughput', () => {
  assert.equal(calculateEtaSeconds(0, 10_000_000), 0);
  assert.equal(calculateEtaSeconds(100_000_000, 0), null);
  assert.equal(calculateEtaSeconds(100 * 1024 * 1024, 25 * 1024 * 1024), 4);
  assert.equal(formatEta(125), '2m 5s');
  assert.equal(formatEta(3660), '1h 1m');
});

test('formatPairingCode, getFileCategory, and sanitizeFilename behave safely', () => {
  assert.equal(formatPairingCode('482910'), '482 910');
  assert.equal(getFileCategory('movie.mkv', ''), 'Video');
  assert.equal(getFileCategory('backup.zip', ''), 'Archive');
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('bad<file>:name?.mp4'), 'bad_file__name_.mp4');
});

test('extension preservation and save picker type filters handle renamed and extensionless files', () => {
  assert.equal(getFileExtension('DARK_WALLPAPER.JPG'), '.jpg');
  assert.equal(getFileExtension('DARK_WALLPAPER'), '');
  assert.equal(getFileExtension('.gitignore'), '');

  assert.equal(ensureFileExtension('DARK_WALLPAPER', 'image/jpeg'), 'DARK_WALLPAPER.jpg');
  assert.equal(ensureFileExtension('DARK_WALLPAPER.jpeg', 'image/jpeg'), 'DARK_WALLPAPER.jpeg');
  assert.equal(ensureFileExtension('clip', 'video/mp4; codecs=avc1'), 'clip.mp4');
  assert.equal(ensureFileExtension('notes', 'application/octet-stream'), 'notes');

  assert.equal(resolveMimeType('wallpaper.jpg', ''), 'image/jpeg');
  assert.equal(resolveMimeType('movie.mkv', 'application/octet-stream'), 'video/x-matroska');
  assert.equal(resolveMimeType('photo.jpg', 'image/jpeg'), 'image/jpeg');

  assert.deepEqual(buildSavePickerTypes('wallpaper.jpg', 'image/jpeg'), [
    {
      description: 'Image (.jpg)',
      accept: { 'image/jpeg': ['.jpg'] },
    },
  ]);
  assert.equal(buildSavePickerTypes('no_extension', 'application/octet-stream'), undefined);
});
