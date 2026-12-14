/// <reference types="vitest/globals" />

import { compressorOptions } from '../src/lib/common/options';

describe('compressor options', () => {
  test('tells the kind of a file from its name or URL', () => {
    expect(compressorOptions.kindOf({ name: 'photo.JPG' })).toBe('image');
    expect(compressorOptions.kindOf({ name: 'https://example.com/a/clip.mp4?token=1#t=2' })).toBe('video');
    expect(compressorOptions.kindOf({ name: 'report.pdf' })).toBe('document');
    expect(compressorOptions.kindOf({ name: 'song.flac' })).toBe('audio');
    expect(compressorOptions.kindOf({ name: 'no-extension' })).toBeNull();
  });

  test('sends only the section of the kind the name tells', () => {
    const options = compressorOptions.build({
      fields: { level: 'ultra', format: 'webp', width: 800 },
      name: 'photo.png',
    });

    expect(options).toEqual({
      image: { compression: 'ultra', output: { format: 'webp' }, resize: { width: 800 } },
    });
  });

  test('sends every kind when the name tells nothing, and a format only to its own kind', () => {
    const options = compressorOptions.build({
      fields: { level: 'medium', format: 'mp4', codec: 'av1' },
      name: 'download',
    });

    expect(options).toEqual({
      image: { compression: 'medium' },
      video: { compression: 'medium', output: { format: 'mp4', codec: 'av1' } },
      audio: { compression: 'medium' },
      document: { compression: 'medium' },
    });
  });

  test('keeps image-only and video-only resize settings apart', () => {
    const fields = { width: 640, height: 480, mode: 'exact', gravity: 'top', background: 'blur' };

    expect(compressorOptions.build({ fields, name: 'a.jpg' })).toEqual({
      image: { resize: { width: 640, height: 480, gravity: 'top', background: 'blur' } },
    });
    expect(compressorOptions.build({ fields, name: 'a.mp4' })).toEqual({
      video: { resize: { width: 640, height: 480, mode: 'exact' } },
    });
  });

  test('sends nothing for empty fields', () => {
    expect(compressorOptions.build({ fields: { width: null, height: 0 }, name: 'a.jpg' })).toEqual({});
  });

  test('refuses a codec that does not go with the format', () => {
    expect(() => compressorOptions.build({ fields: { format: 'webm', codec: 'h264' }, name: 'a.mov' })).toThrow(
      'The h264 codec does not go with webm: use vp8 or vp9',
    );
  });

  test('refuses an unknown format and a broken size', () => {
    expect(() => compressorOptions.build({ fields: { format: 'bmp' }, name: 'a.png' })).toThrow('Cannot convert to "bmp"');
    expect(() => compressorOptions.build({ fields: { width: 10.5 }, name: 'a.png' })).toThrow('Width must be a whole number');
  });

  test('merges additional options over the fields', () => {
    const options = compressorOptions.build({
      fields: {
        level: 'high',
        extra: { image: { output: { format: 'avif' } }, store: { provider: 's3' } },
      },
      name: 'a.png',
    });

    expect(options).toEqual({
      image: { compression: 'high', output: { format: 'avif' } },
      store: { provider: 's3' },
    });
  });
});
