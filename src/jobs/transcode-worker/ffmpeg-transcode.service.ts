import { spawn } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

export interface HlsTranscodeResult {
  playlistPath: string;
  segmentPaths: string[];
}

interface FfprobeFormatOutput {
  format?: { duration?: string };
}

/**
 * Thin wrapper around the `ffmpeg`/`ffprobe` binaries bundled by
 * `ffmpeg-static`/`ffprobe-static` (fully statically-linked, so they run
 * unmodified on the Alpine/musl runtime image — no `apk add ffmpeg` needed).
 * Real, working transcode — not a placeholder: produces a genuine
 * single-rendition HLS output (architecture.md §7's video pipeline).
 */
@Injectable()
export class FfmpegTranscodeService {
  private readonly logger = new Logger(FfmpegTranscodeService.name);

  async probeDurationSec(inputFilePath: string): Promise<number> {
    const stdout = await this.run(ffprobeStatic.path, [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      inputFilePath,
    ]);
    const parsed = JSON.parse(stdout) as FfprobeFormatOutput;
    const duration = Number(parsed.format?.duration);
    if (!Number.isFinite(duration)) {
      throw new Error(
        `ffprobe did not return a valid duration for ${inputFilePath}`,
      );
    }
    return duration;
  }

  async transcodeToHls(
    inputFilePath: string,
    outputDir: string,
  ): Promise<HlsTranscodeResult> {
    await mkdir(outputDir, { recursive: true });
    const playlistPath = join(outputDir, 'master.m3u8');

    await this.run(ffmpegPath, [
      '-y',
      '-i',
      inputFilePath,
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-hls_time',
      '6',
      '-hls_playlist_type',
      'vod',
      '-f',
      'hls',
      playlistPath,
    ]);

    const entries = await readdir(outputDir);
    const segmentPaths = entries
      .filter((entry) => entry.endsWith('.ts'))
      .sort()
      .map((entry) => join(outputDir, entry));

    return { playlistPath, segmentPaths };
  }

  private run(binary: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(binary, args);
      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          this.logger.error(
            `${binary} exited with code ${code}: ${stderr.slice(-2000)}`,
          );
          reject(new Error(`${binary} exited with code ${code}`));
        }
      });
    });
  }
}
