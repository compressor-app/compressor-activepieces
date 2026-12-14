import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { compressFileAction } from './lib/actions/compress-file';
import { getAccountUsageAction } from './lib/actions/get-account-usage';
import { getJobAction } from './lib/actions/get-job';
import { compressorAuth } from './lib/auth';
import { compressorClient } from './lib/common/client';
import { jobFinishedTrigger } from './lib/triggers/job-finished';

export const compressor = createPiece({
  displayName: 'Compressor',
  description: 'Compress, convert and resize images, video, audio and documents.',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://compressor.app/icon.png',
  categories: [PieceCategory.CONTENT_AND_FILES, PieceCategory.DEVELOPER_TOOLS],
  auth: compressorAuth,
  authors: ['compressor-app'],
  actions: [
    compressFileAction,
    getJobAction,
    getAccountUsageAction,
    createCustomApiCallAction({
      baseUrl: () => compressorClient.BASE_URL,
      auth: compressorAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [jobFinishedTrigger],
});
