function build({ fields, name }: { fields: OptionFields; name: string }): JsonObject {
  const format = fields.format ? fields.format : undefined;
  const formatKind = format ? FORMATS[format] : undefined;

  if (format && !formatKind) {
    throw new Error(`Cannot convert to "${format}". Formats: ${Object.keys(FORMATS).join(', ')}`);
  }

  const codec = fields.codec ? fields.codec : undefined;
  const codecs = format ? CODECS[format] : undefined;

  if (codec && codecs && !codecs.includes(codec)) {
    throw new Error(`The ${codec} codec does not go with ${format}: use ${codecs.join(' or ')}`);
  }

  const width = pixels({ label: 'Width', value: fields.width });
  const height = pixels({ label: 'Height', value: fields.height });
  const guessed = kindOf({ name });

  const sections = KINDS.filter((kind) => !guessed || kind === guessed)
    .map((kind): [Kind, JsonObject] => [
      kind,
      section({ kind, fields, format, formatKind, codec, width, height }),
    ])
    .filter(([, value]) => Object.keys(value).length > 0);

  const options: JsonObject = Object.fromEntries(sections);

  return fields.extra ? merge({ base: options, over: fields.extra }) : options;
}

function kindOf({ name }: { name: string }): Kind | null {
  const path = name.split(/[?#]/)[0];
  const match = /\.([a-z0-9]+)$/i.exec(path);

  if (!match) {
    return null;
  }

  const extension = match[1].toLowerCase();

  return KINDS.find((kind) => EXTENSIONS[kind].includes(extension)) ?? null;
}

function section({
  kind,
  fields,
  format,
  formatKind,
  codec,
  width,
  height,
}: {
  kind: Kind;
  fields: OptionFields;
  format: string | undefined;
  formatKind: Kind | undefined;
  codec: string | undefined;
  width: number | undefined;
  height: number | undefined;
}): JsonObject {
  const output: JsonObject = {
    ...(format && formatKind === kind ? { format } : {}),
    ...(kind === 'video' && codec ? { codec } : {}),
  };

  const visual = kind === 'image' || kind === 'video';
  const sized = width !== undefined || height !== undefined;
  const { mode, gravity, background } = fields;

  const resize: JsonObject =
    visual && sized
      ? {
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
          ...(mode && !(kind === 'image' && mode === 'exact') ? { mode } : {}),
          ...(kind === 'image' && gravity ? { gravity } : {}),
          ...(background && (kind === 'image' || HEX_COLOR.test(background)) ? { background } : {}),
        }
      : {};

  return {
    ...(fields.level ? { compression: fields.level } : {}),
    ...(Object.keys(output).length > 0 ? { output } : {}),
    ...(Object.keys(resize).length > 0 ? { resize } : {}),
  };
}

function pixels({ label, value }: { label: string; value: number | undefined | null }): number | undefined {
  if (value === undefined || value === null || value === 0) {
    return undefined;
  }

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${label} must be a whole number of pixels, 1 or more`);
  }

  return value;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function merge({ base, over }: { base: JsonObject; over: JsonObject }): JsonObject {
  return Object.entries(over).reduce<JsonObject>((result, [key, value]) => {
    const current = result[key];

    return {
      ...result,
      [key]: isObject(current) && isObject(value) ? merge({ base: current, over: value }) : value,
    };
  }, base);
}

const KINDS: Kind[] = ['image', 'video', 'audio', 'document'];

const HEX_COLOR = /^#?[0-9a-f]{3,8}$/i;

const EXTENSIONS: Record<Kind, string[]> = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'bmp', 'svg', 'ico', 'jxl', 'psd'],
  video: ['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v', 'wmv', 'flv', 'mpg', 'mpeg', '3gp', 'ogv', 'ts', 'mts'],
  audio: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus', 'wma', 'aiff', 'aif'],
  document: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'pages', 'numbers', 'key'],
};

const FORMATS: Record<string, Kind | undefined> = {
  jpeg: 'image',
  png: 'image',
  webp: 'image',
  avif: 'image',
  mp4: 'video',
  webm: 'video',
  mp3: 'audio',
  opus: 'audio',
  pdf: 'document',
};

const CODECS: Record<string, string[] | undefined> = {
  mp4: ['h264', 'av1'],
  webm: ['vp8', 'vp9'],
};

export const compressorOptions = { build, kindOf, isObject };

export type Kind = 'image' | 'video' | 'audio' | 'document';

export type JsonObject = Record<string, unknown>;

export type OptionFields = {
  level?: string;
  format?: string;
  codec?: string;
  width?: number | null;
  height?: number | null;
  mode?: string;
  gravity?: string;
  background?: string;
  extra?: JsonObject;
};
