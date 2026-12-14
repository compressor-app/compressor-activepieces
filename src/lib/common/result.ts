import { FilesService } from '@activepieces/pieces-framework';
import { compressorClient, FlatJob, Job } from './client';

async function present({
  job,
  files,
  download,
}: {
  job: Job;
  files: FilesService;
  download: boolean;
}): Promise<JobOutput> {
  const flat = compressorClient.flatten({ job });

  if (!download || job.status !== 'completed' || !job.url) {
    return { ...flat, file: null };
  }

  const data = await compressorClient.download({ url: job.url });
  const file = await files.write({ fileName: job.output?.name ?? 'file', data });

  return { ...flat, file };
}

export const compressorResult = { present };

export type JobOutput = FlatJob & { file: string | null };
