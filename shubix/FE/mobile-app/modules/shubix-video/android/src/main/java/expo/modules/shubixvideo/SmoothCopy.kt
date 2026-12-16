package expo.modules.shubixvideo

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import java.io.File
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Smooth slow-mo (the studio's Clip tools -> Smooth slow-mo, as CapCut's; the website's smoothPic in engine.ts): a slowed
 * part of a clip as its own silent H.264 file, already at the Reel's speed. Each picture of it is the moment the shot shows
 * then; between two real frames it is the two mixed by how far between them that moment is, so a 0.5× shot of 30 fps
 * footage glides instead of showing every picture twice. Where the shot runs at 1× or faster, the nearest real frame,
 * unmixed. `slices`: (from, to, speed) in seconds from `start` in the clip, as the export's ClipSpeed. Blocks; throws when it
 * fails. */
internal fun makeSmoothCopy(from: String, to: File, start: Double, slices: List<Triple<Double, Double, Double>>, fps: Int = 30, bitrate: Int = 12_000_000, longSide: Int = 1920) {
  require(slices.isNotEmpty()) { "Nothing to make smooth." }
  val srcFps = frameRateOf(from)
  val outLen = slices.sumOf { (it.second - it.first) / it.third }
  require(outLen > 0.0) { "Nothing to make smooth." }
  // the moment of the clip shown at `t` seconds of the shot, and how fast the shot runs there
  fun sourceAt(t: Double): Pair<Double, Double> {
    var left = t
    for ((a, b, rate) in slices) {
      val len = (b - a) / rate
      if (left <= len || (a == slices.last().first)) return Pair(start + a + min(left, len) * rate, rate)
      left -= len
    }
    val last = slices.last(); return Pair(start + last.second, last.third)
  }
  val reader = MediaMetadataRetriever()
  var seq: SeqFrames? = null
  val part = File(to.path + ".part").apply { delete() }
  var codec: MediaCodec? = null
  var muxer: MediaMuxer? = null
  var started = false
  try {
    reader.setDataSource(from)
    val probe = reader.getFrameAtTime((start * 1_000_000).toLong(), MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: throw IllegalStateException("The clip has no picture.")
    val scale = min(1f, longSide.toFloat() / max(probe.width, probe.height))
    val w = (probe.width * scale / 2).roundToInt() * 2; val h = (probe.height * scale / 2).roundToInt() * 2
    probe.recycle()
    seq = SeqFrames(from, w, h)
    // the clip's frames by their number (time × frame rate), the last two kept: a slowed shot asks each one several times
    val kept = LinkedHashMap<Long, IntArray>()
    fun frame(n: Long): IntArray? {
      kept[n]?.let { return it }
      val at = ((n + 0.5) / srcFps * 1_000_000).toLong()   // the middle of the frame: never its neighbour
      // decoded forward by the phone's hardware decoder (SeqFrames): asking MediaMetadataRetriever for each frame decoded
      // again from the key frame before it, 0.3-0.5 s a frame, and a 60 fps export of slowed shots sat at 0% for minutes
      val px = seq!!.at(at) ?: return null
      kept[n] = px; while (kept.size > 3) kept.remove(kept.keys.first())
      return px
    }
    val format = videoFormat(w, h, bitrate, fps)
    val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC).also { codec = it }
    enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE); enc.start()
    val mux = MediaMuxer(part.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4).also { muxer = it }
    val count = max(1, kotlin.math.ceil(outLen * fps + 1).toInt())   // a frame long: the export plays it to the exact length
    val info = MediaCodec.BufferInfo(); val mixed = IntArray(w * h)
    var track = -1; var fed = 0; var last: IntArray? = null; var finished = false
    while (!finished) {
      if (fed <= count) {
        val slot = enc.dequeueInputBuffer(10_000)
        if (slot >= 0) {
          if (fed == count) { enc.queueInputBuffer(slot, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); fed++ }
          else {
            val (t, rate) = sourceAt(fed.toDouble() / fps)
            val pos = t * srcFps - 0.5   // in frames, 0 = the middle of the first frame
            val shown: IntArray
            if (rate < 0.985) {
              val n = floor(pos).toLong().coerceAtLeast(0L); val f = (pos - n).coerceIn(0.0, 1.0)
              val a = frame(n) ?: last; val b = if (f > 0.01) frame(n + 1) ?: a else a
              if (a == null) throw IllegalStateException("A frame of the clip could not be read.")
              if (b == null || b === a) shown = a
              else { blend(a, b, f, mixed); shown = mixed }
            } else shown = frame(pos.roundToInt().toLong().coerceAtLeast(0L)) ?: last ?: throw IllegalStateException("A frame of the clip could not be read.")
            if (shown !== mixed) last = shown
            val image = enc.getInputImage(slot) ?: throw IllegalStateException("The encoder gave no picture to fill.")
            fillYuv(image, shown, w, h)
            enc.queueInputBuffer(slot, 0, w * h * 3 / 2, fed * 1_000_000L / fps, 0); fed++
          }
        }
      }
      val out = enc.dequeueOutputBuffer(info, 10_000)
      if (out == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { track = mux.addTrack(enc.outputFormat); mux.start(); started = true }
      else if (out >= 0) {
        val data = enc.getOutputBuffer(out)
        if (data != null && info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
          check(started) { "The encoder wrote before it was ready." }
          data.position(info.offset); data.limit(info.offset + info.size); mux.writeSampleData(track, data, info)
        }
        finished = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
        enc.releaseOutputBuffer(out, false)
      }
    }
    enc.stop(); mux.stop(); started = false
    mux.release(); muxer = null
    if (!part.renameTo(to)) throw IllegalStateException("The smooth clip could not be kept.")
  } finally {
    runCatching { codec?.release() }
    runCatching { if (started) muxer?.stop(); muxer?.release() }
    runCatching { reader.release() }
    runCatching { seq?.close() }
    part.delete()
  }
}

/** a and b mixed, b by f (0..1), each colour on its own */
private fun blend(a: IntArray, b: IntArray, f: Double, out: IntArray) {
  val k = (f * 256).roundToInt().coerceIn(0, 256); val j = 256 - k
  for (i in a.indices) {
    val x = a[i]; val y = b[i]
    val r = (((x shr 16) and 255) * j + ((y shr 16) and 255) * k) shr 8
    val g = (((x shr 8) and 255) * j + ((y shr 8) and 255) * k) shr 8
    val bl = ((x and 255) * j + (y and 255) * k) shr 8
    out[i] = (0xFF shl 24) or (r shl 16) or (g shl 8) or bl
  }
}

/** the clip's frame rate (30 when the file does not say) */
private fun frameRateOf(path: String): Double {
  val ex = MediaExtractor()
  return try {
    ex.setDataSource(path)
    (0 until ex.trackCount).map { ex.getTrackFormat(it) }.firstOrNull { it.getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true }
      ?.let { f -> if (f.containsKey(MediaFormat.KEY_FRAME_RATE)) runCatching { f.getInteger(MediaFormat.KEY_FRAME_RATE).toDouble() }.getOrElse { runCatching { f.getFloat(MediaFormat.KEY_FRAME_RATE).toDouble() }.getOrNull() } else null }
      ?.takeIf { it in 5.0..240.0 } ?: 30.0
  } catch (_: Throwable) { 30.0 } finally { runCatching { ex.release() } }
}

/** A clip's frames in order, each as w×h ARGB turned as the clip is shown, from the phone's hardware decoder (as FrameReader's
 * readFrames): forward decoding, a seek only back in time or more than 2 s ahead. Its pictures go into the Reel, so unlike
 * the reading's quick toRgba: the clip's own colour standard (BT.709 for HD and 4K phone video) and, shrinking, each pixel
 * the average of the source pixels under it (no shimmer). `at` is microseconds from the clip's start. */
internal class SeqFrames(path: String, private val w: Int, private val h: Int) {
  private val source = MediaExtractor()
  private val codec: MediaCodec
  private val rotation: Int
  private val bt709: Boolean
  private val info = MediaCodec.BufferInfo()
  private val first: Long
  private var inputDone = false; private var outputDone = false; private var lastPts = -1L
  init {
    rotation = MediaMetadataRetriever().let { r -> try { r.setDataSource(path); r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0 } finally { r.release() } }
    source.setDataSource(path)
    val track = (0 until source.trackCount).firstOrNull { source.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true }
      ?: throw IllegalArgumentException("The clip has no video.")
    source.selectTrack(track)
    val format = source.getTrackFormat(track)
    val std = if (format.containsKey(MediaFormat.KEY_COLOR_STANDARD)) format.getInteger(MediaFormat.KEY_COLOR_STANDARD) else 0
    val tall = if (format.containsKey(MediaFormat.KEY_HEIGHT)) minOf(format.getInteger(MediaFormat.KEY_WIDTH), format.getInteger(MediaFormat.KEY_HEIGHT)) else 1080
    bt709 = std == MediaFormat.COLOR_STANDARD_BT709 || std == MediaFormat.COLOR_STANDARD_BT2020 || (std == 0 && tall >= 720)
    format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
    first = source.sampleTime.coerceAtLeast(0L)
    codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
    codec.configure(format, null, null, 0); codec.start()
  }
  /** the first frame at or after `at` µs (null: none, the clip ended) */
  fun at(at: Long): IntArray? {
    val want = first + at
    if (lastPts >= 0 && (want < lastPts || want - lastPts > 2_000_000)) {
      source.seekTo(want, MediaExtractor.SEEK_TO_PREVIOUS_SYNC); codec.flush(); inputDone = false; outputDone = false; lastPts = -1L
    }
    while (!outputDone) {
      if (!inputDone) {
        val i = codec.dequeueInputBuffer(5_000)
        if (i >= 0) {
          val size = source.readSampleData(codec.getInputBuffer(i)!!, 0)
          if (size < 0) { codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputDone = true }
          else { codec.queueInputBuffer(i, 0, size, source.sampleTime, 0); source.advance() }
        }
      }
      val o = codec.dequeueOutputBuffer(info, 5_000)
      if (o < 0) continue
      if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
      var px: IntArray? = null
      if (info.size > 0) {
        lastPts = info.presentationTimeUs
        if (info.presentationTimeUs + 8_000 >= want) px = codec.getOutputImage(o)?.use { argbOf(it) }
      }
      codec.releaseOutputBuffer(o, false)
      if (px != null) return px
    }
    return null
  }
  private fun argbOf(image: android.media.Image): IntArray {
    val (yP, uP, vP) = image.planes.let { Triple(it[0], it[1], it[2]) }
    val y = yP.buffer; val u = uP.buffer; val v = vP.buffer
    val crop = image.cropRect; val cw = crop.width(); val ch = crop.height()
    val turned = rotation == 90 || rotation == 270
    val sw = if (turned) ch else cw; val sh = if (turned) cw else ch   // the source as shown
    val stepX = maxOf(1, sw / w); val stepY = maxOf(1, sh / h)      // how many source pixels under one: averaged
    val sx = if (stepX > 1) 2 else 1; val sy = if (stepY > 1) 2 else 1
    val out = IntArray(w * h)
    // BT.709 or BT.601, limited range, fixed point ×256
    val kr = if (bt709) 459 else 409; val kgb = if (bt709) 55 else 100; val kgr = if (bt709) 136 else 208; val kb = if (bt709) 541 else 516
    for (dy in 0 until h) for (dx in 0 until w) {
      var r = 0; var g = 0; var b = 0
      for (oy in 0 until sy) for (ox in 0 until sx) {
        // a point in the shown picture, then where it is in the decoded one
        val qx = ((dx * sw + (ox * 2 + 1) * sw / (2 * sx)) / w).coerceIn(0, sw - 1)
        val qy = ((dy * sh + (oy * 2 + 1) * sh / (2 * sy)) / h).coerceIn(0, sh - 1)
        val px: Int; val py: Int
        when (rotation) {
          90 -> { px = qy; py = ch - 1 - qx }
          180 -> { px = cw - 1 - qx; py = ch - 1 - qy }
          270 -> { px = cw - 1 - qy; py = qx }
          else -> { px = qx; py = qy }
        }
        val X = crop.left + px; val Y = crop.top + py
        val l = 298 * ((y.get(Y * yP.rowStride + X * yP.pixelStride).toInt() and 255) - 16)
        val cb = (u.get((Y / 2) * uP.rowStride + (X / 2) * uP.pixelStride).toInt() and 255) - 128
        val cr = (v.get((Y / 2) * vP.rowStride + (X / 2) * vP.pixelStride).toInt() and 255) - 128
        r += ((l + kr * cr + 128) shr 8).coerceIn(0, 255)
        g += ((l - kgb * cb - kgr * cr + 128) shr 8).coerceIn(0, 255)
        b += ((l + kb * cb + 128) shr 8).coerceIn(0, 255)
      }
      val n = sx * sy
      out[dy * w + dx] = (0xFF shl 24) or ((r / n) shl 16) or ((g / n) shl 8) or (b / n)
    }
    return out
  }
  fun close() { runCatching { codec.stop() }; runCatching { codec.release() }; runCatching { source.release() } }
}
