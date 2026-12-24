import { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, QTFF, WEBM, WebMOutputFormat } from 'mediabunny'
import { maxWallVideoBytes } from '@/lib/wall-video'

// Read the original in slices. Only the small, finished copy is held in memory.
export async function compressWallVideo(file: File, progress: (percent: number) => void) {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] })
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw Error('Missing video')
    const audio = await input.getPrimaryAudioTrack()
    const duration = await input.computeDuration()
    if (!Number.isFinite(duration) || duration <= 0) throw Error('Unknown duration')
    const width = await video.getDisplayWidth()
    const height = await video.getDisplayHeight()
    const audioRate = audio ? (duration > 240 ? 48000 : 96000) : 0
    // Allow headroom for variable bitrate, audio and container overhead.
    for (const fraction of [0.85, 0.56]) {
      const rate = Math.floor(Math.min(4000000, maxWallVideoBytes * fraction * 8 / duration - audioRate))
      if (rate < 60000) break
      const longEdge = rate >= 1600000 ? 1280 : rate >= 700000 ? 960 : rate >= 330000 ? 640 : 426
      const scale = Math.min(1, longEdge / Math.max(width, height))
      for (const mp4 of [true, false]) {
        const target = new BufferTarget()
        const output = new Output({ target, format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat() })
        const conversion = await Conversion.init({
          input, output, tracks: 'primary', tags: {}, showWarnings: false,
          video: {
            codec: mp4 ? 'avc' : 'vp9', bitrate: rate, forceTranscode: true,
            width: Math.max(2, Math.round(width * scale / 2) * 2),
            height: Math.max(2, Math.round(height * scale / 2) * 2),
            fit: 'contain', allowRotationMetadata: false,
          },
          audio: audio ? { codec: mp4 ? 'aac' : 'opus', bitrate: audioRate } : undefined,
        })
        // A browser may support video encoding but silently discard an unsupported audio track.
        if (!conversion.isValid || !conversion.utilizedTracks.includes(video)
          || (audio && !conversion.utilizedTracks.includes(audio))) continue
        conversion.onProgress = ratio => progress(Math.min(99, Math.floor(ratio * 100)))
        await conversion.execute()
        if (!target.buffer?.byteLength) throw Error('Empty result')
        if (target.buffer.byteLength > maxWallVideoBytes) break
        const ext = mp4 ? 'mp4' : 'webm'
        return new File([target.buffer], 'academy.' + ext, { type: 'video/' + ext })
      }
    }
    throw Error('Unable to fit video')
  } finally {
    input.dispose()
  }
}
