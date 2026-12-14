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

/** The voice from `from` to `to` seconds as a WAV for the transcriber: one channel, 16 kHz, 16-bit, loudest part at 90%
 * (the website's lib/clips/media.ts voiceParts). A long video is read part by part this way (Several Reels): only the
 * part is decoded, never the whole sound in the app. */
internal fun readVoice16(file: File, from: Double, to: Double): ByteArray {
  val source = MediaExtractor().apply { setDataSource(file.path) }
  var codec: MediaCodec? = null
  try {
    val track = (0 until source.trackCount).firstOrNull { source.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
      ?: throw IllegalArgumentException("no sound track")
    source.selectTrack(track)
    val format = source.getTrackFormat(track)
    source.seekTo((from * 1e6).toLong(), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
    val c = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!).also { codec = it }
    c.configure(format, null, null, 0)
    c.start()
    var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE); var chans = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    var encoding = AudioFormat.ENCODING_PCM_16BIT
    val n = Math.max(1, ((to - from) * 16000).toInt())
    val y = FloatArray(n)
    // each 16 kHz sample: the average of the samples that fall in it (a box filter, so higher sounds do not fold down)
    var cur = -1; var acc = 0f; var cnt = 0; var last = 0f
    fun put(i: Int, v: Float) { if (i in 0 until n) y[i] = v }
    fun flush() { if (cur >= 0 && cnt > 0) { last = acc / cnt; put(cur, last) } }
    val info = MediaCodec.BufferInfo()
    var inputDone = false; var done = false
    while (!done) {
      if (!inputDone) {
        val i = c.dequeueInputBuffer(10_000)
        if (i >= 0) {
          val b = c.getInputBuffer(i)!!
          val size = source.readSampleData(b, 0)
          if (size < 0 || source.sampleTime > (to + 0.5) * 1e6) { c.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputDone = true }
          else { c.queueInputBuffer(i, 0, size, source.sampleTime, 0); source.advance() }
        }
      }
      val o = c.dequeueOutputBuffer(info, 10_000)
      if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        val f = c.outputFormat
        rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE); chans = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        encoding = if (f.containsKey(MediaFormat.KEY_PCM_ENCODING)) f.getInteger(MediaFormat.KEY_PCM_ENCODING) else AudioFormat.ENCODING_PCM_16BIT
      } else if (o >= 0) {
        val buf = c.getOutputBuffer(o)!!.order(ByteOrder.LITTLE_ENDIAN)
        buf.position(info.offset); buf.limit(info.offset + info.size)
        val fl = encoding == AudioFormat.ENCODING_PCM_FLOAT
        val frames = info.size / (chans * (if (fl) 4 else 2))
        val t0 = info.presentationTimeUs / 1e6
        for (k in 0 until frames) {
          var v = 0f
          for (ch in 0 until chans) v += if (fl) buf.float else buf.short / 32768f
          v /= chans
          val t = t0 + k.toDouble() / rate
          if (t < from) continue
          if (t >= to) { done = true; break }
          val want = ((t - from) * 16000).toInt()
          if (want != cur) { flush(); for (g in cur + 1 until want) put(g, last); cur = want; acc = 0f; cnt = 0 }
          acc += v; cnt++
        }
        c.releaseOutputBuffer(o, false)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) done = true
      }
    }
    flush()
    var peak = 0f; for (v in y) peak = Math.max(peak, Math.abs(v))
    val gain = if (peak > 0f) 0.9f / peak else 1f
    val out = ByteBuffer.allocate(44 + n * 2).order(ByteOrder.LITTLE_ENDIAN)
    out.put("RIFF".toByteArray()); out.putInt(36 + n * 2); out.put("WAVE".toByteArray()); out.put("fmt ".toByteArray())
    out.putInt(16); out.putShort(1); out.putShort(1); out.putInt(16000); out.putInt(32000); out.putShort(2); out.putShort(16)
    out.put("data".toByteArray()); out.putInt(n * 2)
    for (v in y) out.putShort((Math.max(-1f, Math.min(1f, v * gain)) * 32767).toInt().toShort())
    return out.array()
  } finally {
    try { codec?.stop() } catch (_: Exception) {}
    codec?.release()
    source.release()
  }
}
