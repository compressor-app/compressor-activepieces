# compressor-activepieces

[![npm](https://img.shields.io/npm/v/@compressor-app/piece-compressor.svg)](https://www.npmjs.com/package/@compressor-app/piece-compressor) [![CI](https://github.com/compressor-app/compressor-activepieces/actions/workflows/ci.yml/badge.svg)](https://github.com/compressor-app/compressor-activepieces/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Try Compressor free.** Every account starts with 200 MB of compression and full API access. No credit card needed. [Create a free account](https://app.compressor.app/signup?utm_source=github&utm_medium=readme&utm_campaign=compressor-activepieces)

The official [Activepieces](https://www.activepieces.com) piece for [Compressor](https://compressor.app): compress, convert and resize images, video, audio and documents inside your flows.

- **Compress File** takes a file from a previous step, or a public URL, and returns the smaller file.
- **Get Job** reads the result of a job that was started without waiting.
- **Get Account Usage** reads how much of your quota is left.
- **Job Finished** starts a flow when a job is done.

Activepieces also offers the actions of a piece to AI agents as tools, and each action here carries a description written for that use.

## Installation

In Activepieces, open **Settings > My Pieces**, select **Install Piece** and enter the package name:

```
@compressor-app/piece-compressor
```

## Connection

The piece asks for one value, an API key. Create one on the [API Keys](https://app.compressor.app/api/keys) page of the Compressor dashboard. Activepieces checks the key when you save the connection and labels the connection with the name of the key.

## Compress File

Add **Compress File** after a step that outputs a file, such as Google Drive, Dropbox, an HTTP request or a form upload. With the default settings it compresses the file and hands the result to the next steps.

| Field | What it does |
| --- | --- |
| File Source | **A file from a previous step** uploads the file. **A public link (URL)** lets Compressor download it itself, which is better for large files such as video. |
| Compression Level | Medium, High or Ultra. High is the default. |
| Convert To | WebP, AVIF, JPEG or PNG for images, MP4 or WebM for video, MP3 or Opus for audio, PDF for documents. A format only applies to files of its own kind. |
| Width, Height | Resize images and video. Give one to keep the proportions. |
| Resize Mode | Fit inside the size, pad, crop, or stretch (video). |
| Wait for the Result | On by default. Turn off to start the job and continue at once. |
| Download the Processed File | On by default. Turn off to get the download link only. |

Under the advanced fields: Crop Position, Padding Color, Video Codec, a webhook URL, the longest wait, and **Additional API Options**, a JSON object for anything that has no field, such as [storing the result in your own bucket](https://compressor.app/docs/api).

### What the step returns

| Field | Example |
| --- | --- |
| `file` | The processed file, ready for the next step |
| `download_url` | A link to the processed file that works for 2 hours |
| `status` | `completed` |
| `input_size`, `output_size` | `84510234`, `31244109` (bytes) |
| `saved_bytes`, `saved_percent` | `53266125`, `63` |
| `input_name`, `input_type`, `input_format` | `input.mp4`, `video`, `mp4` |
| `output_name`, `output_format`, `output_mime` | `input.mp4`, `mp4`, `video/mp4` |
| `job_id` | The ID of the job |

The fields are flat, so they map straight to the columns of a table or a sheet.

### Long jobs

A video can take minutes. The step waits for a short while and then pauses the flow, checks again every 20 seconds, and continues when the job is done. A paused flow does not hold a worker and survives a restart of Activepieces. The step gives up after **Longest Wait** (60 minutes by default); the job itself keeps running and **Get Job** can read it later.

## Job Finished

The trigger shows a webhook URL. Compressor sends a result to the address given with each job, so paste that URL into **Send the Result To (Webhook URL)** of a Compress File step in another flow, or send it as `webhook.url` when you call the API yourself.

The trigger does not trust what arrives at the URL: it takes the job ID from the delivery and reads the job from the API with your key. A repeated delivery starts the flow once.

## Development

A piece is built inside the Activepieces repository, because the libraries it needs are bundled into the piece and are not on npm. `scripts/piece.sh` checks out Activepieces at the commit in `.activepieces-ref`, copies the piece into it and runs the command there. It needs git, Node.js and [Bun](https://bun.sh).

```bash
scripts/piece.sh lint
scripts/piece.sh test
scripts/piece.sh pack
```

`pack` writes the archive that is published to `dist/`. To run the tests against the real API as well, set `COMPRESSOR_API_KEY`; they use a few kilobytes of quota.

## Support

Write to [support@compressor.app](mailto:support@compressor.app). This piece is built and maintained by the team behind Compressor.

## License

[MIT](LICENSE)
