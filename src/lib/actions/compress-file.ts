import {
  ApFile,
  createAction,
  DynamicPropsValue,
  ExecutionType,
  Property,
  StoreScope,
} from '@activepieces/pieces-framework';
import { compressorAuth } from '../auth';
import { compressorClient, Job } from '../common/client';
import { compressorOptions, JsonObject } from '../common/options';
import { compressorResult, JobOutput } from '../common/result';

export const compressFileAction = createAction({
  auth: compressorAuth,
  name: 'compress_file',
  classification: 'WRITE',
  displayName: 'Compress File',
  description: 'Compress, convert or resize an image, video, audio file or document.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send one image, video, audio file or document (PDF, Office) to Compressor to make it smaller, and optionally convert it to another format or resize it. Give either a file from an earlier step or a public URL. By default it waits and returns the processed file with its download link and the bytes saved; for a job started without waiting, read the result later with Get Job. Each call starts a new job and uses quota, so it is not safe to retry blindly.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'source', display: 'section', label: 'File', icon: 'file', props: ['source', 'input'] },
    { key: 'compression', display: 'section', label: 'Compression', icon: 'sliders', props: ['level', 'format'] },
    { key: 'resize', display: 'section', label: 'Resize', icon: 'blank', props: ['width', 'height', 'mode'] },
    { key: 'result', display: 'section', label: 'Result', icon: 'send', props: ['wait_for_result', 'download_result'] },
  ],
  props: {
    source: Property.StaticDropdown({
      displayName: 'File Source',
      description: 'Choose how to provide the file.',
      required: true,
      defaultValue: 'file',
      options: {
        options: [
          { label: 'A file from a previous step', value: 'file' },
          { label: 'A public link (URL)', value: 'url' },
        ],
      },
    }),
    input: Property.DynamicProperties({
      auth: compressorAuth,
      displayName: 'File',
      required: true,
      refreshers: ['source'],
      props: async ({ source }): Promise<DynamicPropsValue> => {
        if (source === 'url') {
          return {
            url: Property.ShortText({
              displayName: 'File URL',
              description:
                'A public address Compressor can download the file from. Best for large files such as video, because the file does not pass through your flow.',
              placeholder: 'https://example.com/video.mp4',
              required: true,
            }),
          };
        }

        if (source === 'file') {
          return {
            file: Property.File({
              displayName: 'File',
              description: 'The file to compress, taken from a previous step.',
              required: true,
            }),
            file_name: Property.ShortText({
              displayName: 'File Name',
              description: 'Leave empty to keep the name the file already has.',
              required: false,
            }),
          };
        }

        return {};
      },
    }),
    level: Property.StaticDropdown({
      displayName: 'Compression Level',
      description: 'How strongly the file is compressed. Higher levels give smaller files.',
      required: false,
      defaultValue: 'high',
      options: {
        options: [
          { label: 'Medium (closest to the original)', value: 'medium' },
          { label: 'High (recommended)', value: 'high' },
          { label: 'Ultra (smallest file)', value: 'ultra' },
        ],
      },
    }),
    format: Property.StaticDropdown({
      displayName: 'Convert To',
      description:
        'Leave empty to keep the format. A format only applies to files of its own kind: WebP converts images and leaves other files as they are.',
      required: false,
      options: {
        options: [
          { label: 'WebP (image)', value: 'webp' },
          { label: 'AVIF (image)', value: 'avif' },
          { label: 'JPEG (image)', value: 'jpeg' },
          { label: 'PNG (image)', value: 'png' },
          { label: 'MP4 (video)', value: 'mp4' },
          { label: 'WebM (video)', value: 'webm' },
          { label: 'MP3 (audio)', value: 'mp3' },
          { label: 'Opus (audio)', value: 'opus' },
          { label: 'PDF (document)', value: 'pdf' },
        ],
      },
    }),
    width: Property.Number({
      displayName: 'Width',
      description: 'Target width of an image or video, in pixels. Leave empty to keep the size.',
      required: false,
    }),
    height: Property.Number({
      displayName: 'Height',
      description: 'Target height of an image or video, in pixels. Leave empty to keep the size.',
      required: false,
    }),
    mode: Property.StaticDropdown({
      displayName: 'Resize Mode',
      description: 'How the file is fitted when both a width and a height are given.',
      required: false,
      defaultValue: 'auto',
      options: {
        options: [
          { label: 'Fit inside the size', value: 'auto' },
          { label: 'Fit inside and pad the rest', value: 'contain' },
          { label: 'Fill the size and crop the rest', value: 'cover' },
          { label: 'Stretch to the size (video only)', value: 'exact' },
        ],
      },
    }),
    wait_for_result: Property.Checkbox({
      displayName: 'Wait for the Result',
      description:
        'Keep it on to use the processed file in the next steps. Turn it off to start the job and continue at once; the step then returns a job ID for Get Job.',
      required: true,
      defaultValue: true,
      reveals: ['download_result'],
    }),
    download_result: Property.Checkbox({
      displayName: 'Download the Processed File',
      description:
        'Makes the processed file available to the next steps. Turn it off to get its download link only.',
      required: false,
      defaultValue: true,
    }),
    gravity: Property.StaticDropdown({
      displayName: 'Crop Position',
      description: 'The part of an image that is kept when Resize Mode crops it.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Center', value: 'center' },
          { label: 'Top', value: 'top' },
          { label: 'Bottom', value: 'bottom' },
          { label: 'Left', value: 'left' },
          { label: 'Right', value: 'right' },
          { label: 'Top left', value: 'top-left' },
          { label: 'Top right', value: 'top-right' },
          { label: 'Bottom left', value: 'bottom-left' },
          { label: 'Bottom right', value: 'bottom-right' },
        ],
      },
    }),
    background: Property.ShortText({
      displayName: 'Padding Color',
      description:
        'The color of the padding when Resize Mode pads the file: a hex color such as #ffffff, or "auto" or "blur" for images.',
      placeholder: '#ffffff',
      required: false,
      advanced: true,
    }),
    codec: Property.StaticDropdown({
      displayName: 'Video Codec',
      description: 'Leave empty for the default. H.264 and AV1 go with MP4; VP8 and VP9 go with WebM.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'H.264 (MP4)', value: 'h264' },
          { label: 'AV1 (MP4)', value: 'av1' },
          { label: 'VP9 (WebM)', value: 'vp9' },
          { label: 'VP8 (WebM)', value: 'vp8' },
        ],
      },
    }),
    webhook_url: Property.ShortText({
      displayName: 'Send the Result To (Webhook URL)',
      description:
        'A public https address Compressor calls when the job is finished, such as the URL shown in the Job Finished trigger. When set, this step does not wait.',
      placeholder: 'https://…',
      required: false,
      advanced: true,
    }),
    max_wait_minutes: Property.Number({
      displayName: 'Longest Wait (Minutes)',
      description: 'How long to wait for the result before the step fails. The job itself keeps running.',
      required: false,
      defaultValue: 60,
      advanced: true,
    }),
    extra: Property.Json({
      displayName: 'Additional API Options',
      description:
        'Any option of the Compressor API as a JSON object, merged over the fields above. Use it for what has no field here, such as storing the result in your own S3 bucket.',
      required: false,
      advanced: true,
    }),
  },
  async run(context) {
    const apiKey = context.auth.secret_text;
    const { propsValue, store, files, run, step } = context;
    const key = `compressor_${run.id}_${step.name}`;
    const download = propsValue.download_result !== false;
    const maxWaitMs = Math.max(1, propsValue.max_wait_minutes ?? DEFAULT_WAIT_MINUTES) * 60 * 1000;

    const pending =
      context.executionType === ExecutionType.RESUME
        ? await store.get<PendingJob>(key, StoreScope.FLOW)
        : null;

    const submitted = pending ? null : await submit({ apiKey, propsValue });
    const detached = propsValue.wait_for_result === false || hasText({ value: propsValue.webhook_url });

    if (submitted && detached) {
      return compressorResult.present({ job: submitted, files, download: false });
    }

    const started = pending ?? { id: submitted?.id ?? '', startedAt: Date.now() };

    const left = started.startedAt + maxWaitMs - Date.now();
    const budgetMs = run.canPause ? Math.min(INLINE_WAIT_MS, Math.max(left, 0)) : Math.max(left, 0);
    const job = await compressorClient.waitForJob({ apiKey, id: started.id, budgetMs });

    if (job.status === 'failed') {
      await store.delete(key, StoreScope.FLOW);

      throw compressorClient.failure({ job });
    }

    if (job.status === 'completed') {
      await store.delete(key, StoreScope.FLOW);

      return compressorResult.present({ job, files, download });
    }

    if (!run.canPause || left <= INLINE_WAIT_MS) {
      await store.delete(key, StoreScope.FLOW);

      throw new Error(
        `Job ${job.id} did not finish in time. It keeps running: read it later with Get Job, or raise Longest Wait.`,
      );
    }

    await store.put<PendingJob>(key, started, StoreScope.FLOW);

    const waitpoint = await run.createWaitpoint({
      type: 'DELAY',
      resumeDateTime: new Date(Date.now() + PAUSE_MS).toISOString(),
    });

    run.waitForWaitpoint(waitpoint.id);

    return waiting({ job });
  },
});

async function submit({ apiKey, propsValue }: { apiKey: string; propsValue: SubmitProps }): Promise<Job> {
  const input = propsValue.input ?? {};

  const fields = {
    level: propsValue.level ?? undefined,
    format: propsValue.format ?? undefined,
    codec: propsValue.codec ?? undefined,
    width: propsValue.width,
    height: propsValue.height,
    mode: propsValue.mode ?? undefined,
    gravity: propsValue.gravity ?? undefined,
    background: text({ value: propsValue.background }),
    extra: extra({ value: propsValue.extra }),
  };

  const webhookUrl = text({ value: propsValue.webhook_url });
  const webhook: JsonObject = webhookUrl ? { webhook: { url: webhookUrl } } : {};

  if (propsValue.source === 'url') {
    const url = text({ value: input['url'] });

    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error('The file URL must start with http:// or https://');
    }

    return compressorClient.submitUrl({
      apiKey,
      url,
      options: { ...compressorOptions.build({ fields, name: url }), ...webhook },
    });
  }

  const file = input['file'];

  if (!(file instanceof ApFile)) {
    throw new Error('Choose the file to compress.');
  }

  const name = text({ value: input['file_name'] }) ?? file.filename ?? 'file';

  return compressorClient.submitFile({
    apiKey,
    name,
    data: file.data,
    options: { ...compressorOptions.build({ fields, name }), ...webhook },
  });
}

function waiting({ job }: { job: Job }): JobOutput {
  return { ...compressorClient.flatten({ job }), file: null };
}

function hasText({ value }: { value: unknown }): boolean {
  return text({ value }) !== undefined;
}

function text({ value }: { value: unknown }): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function extra({ value }: { value: unknown }): JsonObject | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (!compressorOptions.isObject(value)) {
    throw new Error('Additional API Options must be a JSON object, such as {"store": {…}}');
  }

  return Object.keys(value).length > 0 ? value : undefined;
}

const DEFAULT_WAIT_MINUTES = 60;

const INLINE_WAIT_MS = 45 * 1000;

const PAUSE_MS = 20 * 1000;

type PendingJob = { id: string; startedAt: number };

type SubmitProps = {
  source: string;
  input?: Record<string, unknown>;
  level?: string | null;
  format?: string | null;
  codec?: string | null;
  width?: number | null;
  height?: number | null;
  mode?: string | null;
  gravity?: string | null;
  background?: string | null;
  webhook_url?: string | null;
  extra?: unknown;
};
