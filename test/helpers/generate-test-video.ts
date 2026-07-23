import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';

/**
 * Synthesizes a tiny, real, valid H.264/AAC MP4 via ffmpeg's `lavfi` test
 * sources (no binary fixture file needed) — used by both the FFmpeg
 * transcode unit test and the uploads e2e suite to exercise the real
 * transcode pipeline end-to-end.
 */
export function generateTestVideo(
  outputPath: string,
  durationSec = 2,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `testsrc=duration=${durationSec}:size=320x240:rate=15`,
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=1000:duration=${durationSec}`,
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-shortest',
      outputPath,
    ]);

    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `ffmpeg test-video generation failed (exit ${code}): ${stderr.slice(-1000)}`,
          ),
        );
      }
    });
  });
}
