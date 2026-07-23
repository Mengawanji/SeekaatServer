import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FfmpegTranscodeService } from '../ffmpeg-transcode.service';
import { generateTestVideo } from '../../../../test/helpers/generate-test-video';

/**
 * Exercises the REAL `ffmpeg`/`ffprobe` binaries (bundled by
 * `ffmpeg-static`/`ffprobe-static`) against a real, synthesized test video —
 * not mocked. This is the module's core "not a placeholder" guarantee.
 */
describe('FfmpegTranscodeService', () => {
  const service = new FfmpegTranscodeService();
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'ffmpeg-transcode-spec-'));
  });

  afterAll(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('probes the duration of a real video file', async () => {
    const inputPath = join(tmpDir, 'probe-input.mp4');
    await generateTestVideo(inputPath, 2);

    const duration = await service.probeDurationSec(inputPath);

    expect(duration).toBeGreaterThan(1.5);
    expect(duration).toBeLessThan(2.5);
  }, 20_000);

  it('transcodes a real video file to a working single-rendition HLS output', async () => {
    const inputPath = join(tmpDir, 'transcode-input.mp4');
    await generateTestVideo(inputPath, 2);

    const result = await service.transcodeToHls(
      inputPath,
      join(tmpDir, 'hls-output'),
    );

    expect(existsSync(result.playlistPath)).toBe(true);
    expect(result.segmentPaths.length).toBeGreaterThan(0);
    for (const segmentPath of result.segmentPaths) {
      expect(existsSync(segmentPath)).toBe(true);
    }
  }, 30_000);

  it('throws when the input file does not exist', async () => {
    await expect(
      service.probeDurationSec(join(tmpDir, 'does-not-exist.mp4')),
    ).rejects.toThrow();
  }, 10_000);
});
