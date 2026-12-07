package expo.modules.shubixvideo

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import java.io.File
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** A file's sound for the engine, decoded by the phone: 8 bytes (sample rate, channels: little-endian Int32), then the
 * samples as little-endian Float32, the channels side by side. `started` runs once a sound track and decoder are open, so
 * a file without sound fails before any byte.
 * `mono`: one channel (the channels averaged), and a long sound at a half or a quarter of its rate, so at most ~40 million
 * samples (160 MB) cross into the app's JS whatever the clip's length (an hour of 48 kHz stereo was 1.4 GB: 2026-12-07). */
internal fun readSound(file: File, out: OutputStream, mono: Boolean = false, started: () -> Unit) {
  val source = MediaExtractor().apply { setDataSource(file.path) }
  var codec: MediaCodec? = null
  try {
    val track = (0 until source.trackCount).firstOrNull { source.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
      ?: throw IllegalArgumentException("no sound track")
    source.selectTrack(track)
    val format = source.getTrackFormat(track)
    val c = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!).also { codec = it }
    c.configure(format, null, null, 0)
    c.start()
    started()
    val durUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
    val rate0 = format.getInteger(MediaFormat.KEY_SAMPLE_RATE).toDouble()
    val k = if (!mono) 1 else (durUs / 1e6 * rate0).let { if (it > 80e6) 4 else if (it > 40e6) 2 else 1 }
    var acc = 0f; var carry = 0; var chans = 1
    val info = MediaCodec.BufferInfo()
    var inputDone = false; var outputDone = false; var head = false; var encoding = AudioFormat.ENCODING_PCM_16BIT
    var chunk = ByteBuffer.allocate(256 * 1024).order(ByteOrder.LITTLE_ENDIAN)
    fun writeHead(f: MediaFormat) {
      if (head) return
      head = true
      encoding = if (f.containsKey(MediaFormat.KEY_PCM_ENCODING)) f.getInteger(MediaFormat.KEY_PCM_ENCODING) else AudioFormat.ENCODING_PCM_16BIT
      val top = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN)
      chans = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      if (mono) { top.putInt(f.getInteger(MediaFormat.KEY_SAMPLE_RATE) / k); top.putInt(1) }
      else { top.putInt(f.getInteger(MediaFormat.KEY_SAMPLE_RATE)); top.putInt(chans) }
      out.write(top.array())
    }
    while (!outputDone) {
      if (!inputDone) {
        val i = c.dequeueInputBuffer(5_000)
        if (i >= 0) {
          val size = source.readSampleData(c.getInputBuffer(i)!!, 0)
          if (size < 0) { c.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputDone = true }
          else { c.queueInputBuffer(i, 0, size, source.sampleTime, 0); source.advance() }
        }
      }
      val o = c.dequeueOutputBuffer(info, 5_000)
      if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { writeHead(c.outputFormat); continue }
      if (o < 0) continue
      if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
      if (info.size > 0) {
        writeHead(c.outputFormat)
        val pcm = c.getOutputBuffer(o)!!.order(ByteOrder.LITTLE_ENDIAN); pcm.position(info.offset); pcm.limit(info.offset + info.size)
        val samples = if (encoding == AudioFormat.ENCODING_PCM_FLOAT) info.size / 4 else info.size / 2
        if (chunk.capacity() < samples * 4) chunk = ByteBuffer.allocate(samples * 4).order(ByteOrder.LITTLE_ENDIAN)
        chunk.clear()
        if (!mono) {
          repeat(samples) { chunk.putFloat(if (encoding == AudioFormat.ENCODING_PCM_FLOAT) pcm.getFloat() else pcm.getShort() / 32768f) }
          out.write(chunk.array(), 0, samples * 4)
        } else {
          // the channels averaged, then k samples averaged into one (k carries over from one buffer to the next)
          var w = 0
          repeat(samples / chans) {
            var v = 0f
            repeat(chans) { v += if (encoding == AudioFormat.ENCODING_PCM_FLOAT) pcm.getFloat() else pcm.getShort() / 32768f }
            acc += v / chans
            if (++carry == k) { chunk.putFloat(acc / k); acc = 0f; carry = 0; w++ }
          }
          out.write(chunk.array(), 0, w * 4)
        }
      }
      c.releaseOutputBuffer(o, false)
    }
    out.flush()
  } finally {
    try { codec?.stop() } catch (_: Exception) {}
    codec?.release()
    source.release()
  }
}
