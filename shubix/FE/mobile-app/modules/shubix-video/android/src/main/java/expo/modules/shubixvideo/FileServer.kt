package expo.modules.shubixvideo

import android.content.Context
import android.net.Uri
import java.io.BufferedInputStream
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.security.SecureRandom
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** The engine's home (lib/nativeEngine.ts): a tiny web server on the phone itself (127.0.0.1 only).
 *   /api/...                        passed on to the API with the person's sign-in, so the app calls one address
 * Everything else needs the key; only files inside the app's own folders are read or written.
 *   GET  /sound?k=KEY&p=PATH        a file's sound, decoded (SoundReader.kt); &mono=1: one channel, a long one at a lower rate
 *   POST /copy?k=KEY&p=PATH&w=W&h=H&fps=F&b=BITRATE  a heavy clip's edit copy; answers its path (EditCopy.kt)
 *   POST /photo?k=KEY&p=PATH       a photo as a short moving clip, kept beside it; answers its path (PhotoClip.kt)
 *   PUT  /out?k=KEY&name=NAME       the body is kept as <cache>/engine-out/NAME; answers its path
 *   POST /scan?k=KEY&p=PATH&dur=D   a clip's samples and scene changes (ClipScan.kt): lines of progress, then a line of JSON
 *   GET  /probe?k=KEY&p=PATH        a clip's length, its size as shown and what it is (VideoFacts.kt)
 *   POST /faces?k=KEY&p=PATH&dur=D&w=W&h=H  where faces are in a clip (ClipFaces.kt): a line of JSON
 *   POST /aiframes?k=KEY&p=PATH&w=W&h=H  frames at the times in the body, comma separated, for Shubix AI: JSON, a base64 JPEG for each (null: none)
 *   POST /frames?k=KEY&p=PATH&w=W&h=H  frames at the times in the body, comma separated, as pixels (FrameReader.kt): for each
 *                                   1 byte (1: a frame), then w*h*4 bytes of RGBA (Copy a Reel's reader, video-engine refReader.ts)
 *   POST /popmask?k=KEY&p=PATH&t=T  the frame at T and its subject (SubjectPop.kt): 1 byte (1: found), the mask, the RGBA pixels
 *   POST /popcut?k=KEY&p=PATH&t=T&w=W&h=H&box=X0,Y0,X1,Y1  the subject cut out (the body: its alpha); answers its PNG's path and size
 *   POST /song?k=KEY                the song's beats and cuts (SongAnalysis.kt); the body is as songFromRequest reads it
 *   POST /speak?k=KEY&v=LANGUAGE    the body's words spoken by the phone's voice: floats, with X-Sample-Rate (SystemVoice.kt) */
@androidx.media3.common.util.UnstableApi
class FileServer(private val context: Context, private val roots: List<File>, private val outDir: File, private val api: String) {
  val key: String = ByteArray(18).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
  // one address from one run to the next; any free port when another app holds it
  private val server = try { ServerSocket(47831, 16, InetAddress.getByName("127.0.0.1")) } catch (_: Exception) { ServerSocket(0, 16, InetAddress.getByName("127.0.0.1")) }
  val port: Int get() = server.localPort
  private val decoders = Semaphore(3, true)
  private val copies = Semaphore(1, true)
  private val models = Models(File(context.filesDir, "models"), api)
  private val voice = SystemVoice(context, outDir)

  init { thread(isDaemon = true, name = "shubix-files") { while (!server.isClosed) try { val s = server.accept(); thread(isDaemon = true) { try { serve(s) } catch (_: Exception) { /* the caller went away (a stopped AI call, a closed preview): its connection only, never the app */ } } } catch (_: Exception) {} } }
  fun close() { try { server.close() } catch (_: Exception) {}; voice.close() }

  private fun inside(f: File) = roots.any { f.canonicalPath.startsWith(it.canonicalPath + File.separator) }

  private fun serve(s: Socket) = s.use {
    val input = BufferedInputStream(s.getInputStream()); val out = s.getOutputStream()
    val head = readLine(input) ?: return@use
    val (method, target) = head.split(" ").let { (it.getOrNull(0) ?: "") to (it.getOrNull(1) ?: "/") }
    val headers = HashMap<String, String>()
    while (true) { val l = readLine(input) ?: break; if (l.isEmpty()) break; val i = l.indexOf(':'); if (i > 0) headers[l.substring(0, i).trim().lowercase()] = l.substring(i + 1).trim() }
    val url = Uri.parse("http://x$target")
    if (method == "OPTIONS") return@use reply(out, 204, "No Content", emptyMap(), null)
    if (url.path?.startsWith("/api/") == true) return@use proxy(method, target, headers, input, out)
    if (url.getQueryParameter("k") != key) return@use reply(out, 403, "Forbidden", emptyMap(), "no key".toByteArray())
    when {
      url.path == "/probe" && method == "GET" -> {
        val f = File(url.getQueryParameter("p") ?: "")
        if (!f.isFile || !inside(f)) return@use reply(out, 404, "Not Found", emptyMap(), null)
        val r = android.media.MediaMetadataRetriever()
        try {
          r.setDataSource(f.path)
          val turn = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
          val a = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0; val b = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
          val dur = (r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0) / 1000
          if (a <= 0 || b <= 0 || dur <= 0) return@use reply(out, 422, "Unreadable", emptyMap(), null)
          reply(out, 200, "OK", mapOf("Content-Type" to "application/json"), videoFacts(f).let { v -> org.json.JSONObject().put("dur", dur).put("w", if (turn % 180 == 0) a else b).put("h", if (turn % 180 == 0) b else a).put("size", f.length()).put("fps", v.fps).put("hdr", v.hdr).put("tenBit", v.tenBit).put("chroma422", v.chroma422).put("times", org.json.JSONArray(v.times)).put("end", v.end).toString() }.toByteArray())
        } catch (e: Exception) { reply(out, 422, "Unreadable", emptyMap(), null) } finally { r.release() }
      }
      url.path == "/aiframes" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: ""); val w = url.getQueryParameter("w")?.toIntOrNull() ?: 0; val h = url.getQueryParameter("h")?.toIntOrNull() ?: 0
        if (!f.isFile || !inside(f) || w !in 2..2048 || h !in 2..2048) return@use reply(out, 404, "Not Found", emptyMap(), null)
        val body = ByteArray((headers["content-length"]?.toIntOrNull() ?: 0).coerceIn(0, 100_000)); var read = 0
        while (read < body.size) { val n = input.read(body, read, body.size - read); if (n <= 0) break; read += n }
        val times = String(body, 0, read).split(',').mapNotNull { it.toDoubleOrNull() }.toDoubleArray()
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        try { reply(out, 200, "OK", mapOf("Content-Type" to "application/json"), jpegsOfFile(f, w, h, times).toString().toByteArray()) }
        catch (e: Throwable) { reply(out, 422, "Unreadable", mapOf("Content-Type" to "text/plain"), (e.message ?: "no frames").toByteArray()) }
        finally { decoders.release() }
      }
      url.path == "/frames" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: ""); val w = url.getQueryParameter("w")?.toIntOrNull() ?: 0; val h = url.getQueryParameter("h")?.toIntOrNull() ?: 0
        if (!f.isFile || !inside(f) || w !in 2..2048 || h !in 2..2048) return@use reply(out, 404, "Not Found", emptyMap(), null)
        val body = ByteArray((headers["content-length"]?.toIntOrNull() ?: 0).coerceIn(0, 400_000)); var read = 0
        while (read < body.size) { val n = input.read(body, read, body.size - read); if (n <= 0) break; read += n }
        val times = String(body, 0, read).split(',').mapNotNull { it.toDoubleOrNull() }.toDoubleArray()
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        var started = false
        try { readFrames(f, w, h, times, out) { started = true; write(out, 200, "OK", mapOf("Content-Type" to "application/octet-stream")) } }
        catch (e: Throwable) { if (!started) reply(out, 422, "Unreadable", mapOf("Content-Type" to "text/plain"), (e.message ?: "no frames").toByteArray()) }   // (after the first byte: the answer stops short, the app sees it)
        finally { decoders.release(); out.flush() }
      }
      url.path == "/faces" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: ""); val dur = url.getQueryParameter("dur")?.toDoubleOrNull() ?: 0.0
        val w = url.getQueryParameter("w")?.toIntOrNull() ?: 0; val h = url.getQueryParameter("h")?.toIntOrNull() ?: 0
        if (!f.isFile || !inside(f) || dur <= 0 || w <= 0 || h <= 0) return@use reply(out, 404, "Not Found", emptyMap(), null)
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        write(out, 200, "OK", mapOf("Content-Type" to "text/plain"))
        try { out.write((facesOfFile(f, dur, w, h, models).facesToJson().toString() + "\n").toByteArray()) }
        catch (e: Throwable) { out.write("${(e.message ?: "no faces").replace('\n', ' ').ifBlank { "no faces" }}\n".toByteArray()) }
        finally { decoders.release(); out.flush() }
      }
      url.path == "/popmask" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: ""); val t = url.getQueryParameter("t")?.toDoubleOrNull() ?: -1.0
        if (!f.isFile || !inside(f) || t < 0) return@use reply(out, 404, "Not Found", emptyMap(), null)
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        try { val b = java.io.ByteArrayOutputStream(); popMaskOf(f, t, models, b); reply(out, 200, "OK", mapOf("Content-Type" to "application/octet-stream"), b.toByteArray()) }
        catch (e: Throwable) { reply(out, 422, "Unreadable", mapOf("Content-Type" to "text/plain"), (e.message ?: "no subject").toByteArray()) }
        finally { decoders.release() }
      }
      url.path == "/popcut" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: ""); val t = url.getQueryParameter("t")?.toDoubleOrNull() ?: -1.0
        val w = url.getQueryParameter("w")?.toIntOrNull() ?: 0; val h = url.getQueryParameter("h")?.toIntOrNull() ?: 0
        val box = (url.getQueryParameter("box") ?: "").split(',').mapNotNull { it.toDoubleOrNull() }.toDoubleArray()
        if (!f.isFile || !inside(f) || t < 0 || w !in 2..2048 || h !in 2..2048 || box.size != 4) return@use reply(out, 404, "Not Found", emptyMap(), null)
        val body = ByteArray((headers["content-length"]?.toIntOrNull() ?: 0).coerceIn(0, 200_000)); var read = 0
        while (read < body.size) { val n = input.read(body, read, body.size - read); if (n <= 0) break; read += n }
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        try {
          val (png, cw, ch) = popCutOf(f, t, w, h, body.copyOf(read), box, outDir)
          reply(out, 200, "OK", mapOf("Content-Type" to "application/json"), org.json.JSONObject().put("path", png.absolutePath).put("w", cw).put("h", ch).toString().toByteArray())
        } catch (e: Throwable) { reply(out, 422, "Unreadable", mapOf("Content-Type" to "text/plain"), (e.message ?: "no cut-out").toByteArray()) }
        finally { decoders.release() }
      }
      url.path == "/scan" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: ""); val dur = url.getQueryParameter("dur")?.toDoubleOrNull() ?: 0.0
        if (!f.isFile || !inside(f) || dur <= 0) return@use reply(out, 404, "Not Found", emptyMap(), null)
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        write(out, 200, "OK", mapOf("Content-Type" to "text/plain"))
        try { out.write((scanFile(f, dur) { p -> out.write("$p\n".toByteArray()); out.flush() }.toJson().toString() + "\n").toByteArray()) }
        catch (e: Throwable) { out.write("${(e.message ?: "no scan").replace('\n', ' ').ifBlank { "no scan" }}\n".toByteArray()) }
        finally { decoders.release(); out.flush() }
      }
      url.path == "/song" && method == "POST" -> {
        // at most 20 minutes of 48 kHz sound as floats (230 MB): a bigger body is refused, never held in memory
        val len = headers["content-length"]?.toLongOrNull() ?: 0L
        if (len <= 0L || len > 230_000_000L) return@use reply(out, 413, "Too Large", emptyMap(), "sound too long".toByteArray())
        val body = ByteArray(len.toInt()); var read = 0
        while (read < body.size) { val n = input.read(body, read, body.size - read); if (n <= 0) break; read += n }
        try { reply(out, 200, "OK", mapOf("Content-Type" to "application/json"), songFromRequest(body).toString().toByteArray()) }
        catch (e: Throwable) { reply(out, 500, "Song failed", mapOf("Content-Type" to "text/plain"), (e.message ?: "song failed").toByteArray()) }
      }
      // where people speak: the body is a sound as 32-bit floats at `sr`; the answer, the probability of speech every
      // 32 ms (Silero VAD, Models.kt) as 32-bit floats. A talking video's pauses are cut by it (talk.ts)
      url.path == "/speech" && method == "POST" -> {
        val sr = url.getQueryParameter("sr")?.toIntOrNull() ?: 0
        // at most 20 minutes of 48 kHz sound as floats (230 MB): a bigger body is refused, never held in memory
        val len = headers["content-length"]?.toLongOrNull() ?: 0L
        if (len <= 0L || len > 230_000_000L) return@use reply(out, 413, "Too Large", emptyMap(), "sound too long".toByteArray())
        val body = ByteArray(len.toInt()); var read = 0
        while (read < body.size) { val n = input.read(body, read, body.size - read); if (n <= 0) break; read += n }
        if (sr <= 0 || read < 4) return@use reply(out, 400, "Bad Request", emptyMap(), "no sound".toByteArray())
        try {
          val x = FloatArray(read / 4); java.nio.ByteBuffer.wrap(body, 0, read).order(java.nio.ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(x)
          // to 16 kHz (linear, as the website's fallback when the browser cannot resample)
          val len = Math.ceil(x.size * 16000.0 / sr).toInt(); val y = FloatArray(len); val r = sr / 16000.0
          for (i in 0 until len) { val t = i * r; val k = t.toInt(); val f = (t - k).toFloat(); y[i] = (x.getOrElse(k) { 0f }) * (1 - f) + (x.getOrElse(k + 1) { 0f }) * f }
          val p = models.speechProbs(y)
          val b = java.nio.ByteBuffer.allocate(p.size * 4).order(java.nio.ByteOrder.LITTLE_ENDIAN); b.asFloatBuffer().put(p)
          reply(out, 200, "OK", mapOf("Content-Type" to "application/octet-stream"), b.array())
        } catch (e: Throwable) { reply(out, 500, "Speech failed", mapOf("Content-Type" to "text/plain"), (e.message ?: "speech failed").toByteArray()) }
      }
      url.path == "/speak" && method == "POST" -> {
        val body = ByteArray((headers["content-length"]?.toIntOrNull() ?: 0).coerceIn(0, 200_000)); var read = 0
        while (read < body.size) { val n = input.read(body, read, body.size - read); if (n <= 0) break; read += n }
        try {
          val (pcm, rate) = voice.speak(String(body, 0, read), url.getQueryParameter("v") ?: "")
          val bytes = java.nio.ByteBuffer.allocate(pcm.size * 4).order(java.nio.ByteOrder.LITTLE_ENDIAN); bytes.asFloatBuffer().put(pcm)
          reply(out, 200, "OK", mapOf("Content-Type" to "application/octet-stream", "X-Sample-Rate" to rate.toString()), bytes.array())
        } catch (e: Throwable) { reply(out, 500, "Voice failed", mapOf("Content-Type" to "text/plain"), (e.message ?: "voice failed").toByteArray()) }
      }
      url.path == "/copy" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: "")
        val w = url.getQueryParameter("w")?.toIntOrNull() ?: 0; val h = url.getQueryParameter("h")?.toIntOrNull() ?: 0
        val fps = url.getQueryParameter("fps")?.toFloatOrNull() ?: 30f; val rate = url.getQueryParameter("b")?.toIntOrNull() ?: 6_000_000
        // a key frame every `gop` seconds: 0.5 for an edit copy, 0.25 for the editor's small preview copy (not `k`: the key)
        val gop = (url.getQueryParameter("gop")?.toFloatOrNull() ?: 0.5f).coerceIn(0.1f, 2f)
        // a moment of it only (Several Reels): from `a` to `z` seconds
        val clipA = url.getQueryParameter("a")?.toDoubleOrNull() ?: -1.0; val clipZ = url.getQueryParameter("z")?.toDoubleOrNull() ?: -1.0
        if (!f.isFile || !inside(f) || w !in 2..3840 || h !in 2..3840) return@use reply(out, 404, "Not Found", emptyMap(), null)
        // the same clip at the same size is made once
        val to = File(outDir.apply { mkdirs() }, "copy-${(f.path + f.length() + f.lastModified() + w + h + fps + rate + (if (gop == 0.5f) "" else "g$gop") + (if (clipZ > clipA && clipA >= 0) "c$clipA-$clipZ" else "")).hashCode().toUInt()}.mp4")
        copies.acquire()   // the phone's hardware encoder: one copy at a time; the others wait for their turn
        try {
          if (!to.isFile || to.length() == 0L) makeEditCopy(context, f, to, w, h, fps, rate, gop, clipA, clipZ)
          reply(out, 200, "OK", mapOf("Content-Type" to "application/json"), "{\"path\":${org.json.JSONObject.quote(to.absolutePath)}}".toByteArray())
        } catch (e: Exception) { reply(out, 422, "Unreadable", mapOf("Content-Type" to "text/plain"), (e.message ?: "no copy").toByteArray()) }
        finally { copies.release() }
      }
      url.path == "/photo" && method == "POST" -> {
        val f = File(url.getQueryParameter("p") ?: "")
        if (!f.isFile || !inside(f)) return@use reply(out, 404, "Not Found", emptyMap(), null)
        // beside the photo, so a saved Reel keeps it (the cache may be emptied); the same photo is made once
        val to = File(f.parentFile, "${f.name}-${(f.length() + f.lastModified()).hashCode().toUInt()}.mp4")
        copies.acquire()
        try {
          if (!to.isFile || to.length() == 0L) makePhotoClip(context, f, to)
          reply(out, 200, "OK", mapOf("Content-Type" to "application/json"), "{\"path\":${org.json.JSONObject.quote(to.absolutePath)}}".toByteArray())
        } catch (e: Throwable) { reply(out, 422, "Unreadable", mapOf("Content-Type" to "text/plain"), (e.message ?: "no photo").toByteArray()) }
        finally { copies.release() }
      }
      // a part of a video's voice as the transcriber's WAV (Several Reels: a long video heard part by part)
      url.path == "/voice16" && method == "GET" -> {
        val f = File(url.getQueryParameter("p") ?: "")
        val a = url.getQueryParameter("a")?.toDoubleOrNull() ?: 0.0; val z = url.getQueryParameter("z")?.toDoubleOrNull() ?: (a + 170.0)
        if (!f.isFile || !inside(f) || z <= a || z - a > 200) return@use reply(out, 404, "Not Found", emptyMap(), null)
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        try { reply(out, 200, "OK", mapOf("Content-Type" to "audio/wav"), readVoice16(f, a, z)) }
        catch (e: Exception) { reply(out, 422, "Unreadable", emptyMap(), null) }
        finally { decoders.release() }
      }
      url.path == "/sound" && method == "GET" -> {
        val f = File(url.getQueryParameter("p") ?: "")
        if (!f.isFile || !inside(f)) return@use reply(out, 404, "Not Found", emptyMap(), null)
        if (!decoders.tryAcquire(30, TimeUnit.SECONDS)) return@use reply(out, 503, "Busy", emptyMap(), null)
        var began = false
        try { readSound(f, out, url.getQueryParameter("mono") == "1") { began = true; write(out, 200, "OK", mapOf("Content-Type" to "application/octet-stream")) } }
        catch (e: Exception) { if (!began) reply(out, 422, "Unreadable", emptyMap(), null) }
        finally { decoders.release() }
      }
      url.path == "/out" && (method == "PUT" || method == "POST") -> {
        val name = (url.getQueryParameter("name") ?: "reel.mp4").replace(Regex("[^A-Za-z0-9._-]"), "_")
        val f = File(outDir.apply { mkdirs() }, name); var left = headers["content-length"]?.toLongOrNull() ?: -1L
        f.outputStream().use { o -> val buf = ByteArray(256 * 1024)
          while (left != 0L) { val n = input.read(buf, 0, if (left < 0) buf.size else minOf(buf.size.toLong(), left).toInt()); if (n <= 0) break; o.write(buf, 0, n); if (left > 0) left -= n } }
        reply(out, 200, "OK", mapOf("Content-Type" to "application/json"), "{\"path\":\"${f.absolutePath.replace("\\", "/")}\"}".toByteArray())
      }
      else -> reply(out, 404, "Not Found", emptyMap(), null)
    }
  }

  /** the app's call to the API: sent on as it is (its sign-in included), the answer streamed back */
  private fun proxy(method: String, target: String, headers: Map<String, String>, input: InputStream, out: OutputStream) {
    try {
      val c = URL(api + target).openConnection() as HttpURLConnection
      c.requestMethod = method; c.connectTimeout = 240_000; c.readTimeout = 900_000
      headers.filterKeys { it !in setOf("host", "origin", "referer", "connection", "content-length", "accept-encoding") }.forEach { (k, v) -> c.setRequestProperty(k, v) }
      val size = headers["content-length"]?.toLongOrNull() ?: 0L
      if (size > 0) { c.doOutput = true; c.setFixedLengthStreamingMode(size); c.outputStream.use { o -> copy(input, o, size) } }
      val code = c.responseCode
      val h = listOf("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control", "ETag", "Retry-After").mapNotNull { k -> c.getHeaderField(k)?.let { k to it } }.toMap()
      write(out, code, c.responseMessage ?: "OK", h)
      (if (code >= 400) c.errorStream else c.inputStream)?.use { i -> copy(i, out, -1L) }
      out.flush()
    } catch (e: Exception) {
      // the answer could not be sent on: the server did not answer (502), or the app stopped waiting and closed the
      // connection (Broken pipe, SM-S918B 2026-11-20: thrown again here, it closed the whole app)
      try { reply(out, 502, "Bad Gateway", mapOf("Content-Type" to "application/json"), "{\"error\":\"The app could not reach the server.\"}".toByteArray()) } catch (_: Exception) {}
    }
  }
  private fun copy(from: InputStream, to: OutputStream, size: Long) {
    val buf = ByteArray(64 * 1024); var left = size
    while (left != 0L) { val n = from.read(buf, 0, if (left < 0) buf.size else minOf(buf.size.toLong(), left).toInt()); if (n <= 0) break; to.write(buf, 0, n); to.flush(); if (left > 0) left -= n }
  }
  private fun readLine(i: InputStream): String? { val sb = StringBuilder(); while (true) { val c = i.read(); if (c < 0) return if (sb.isEmpty()) null else sb.toString(); if (c == '\n'.code) return sb.toString().trimEnd('\r'); sb.append(c.toChar()) } }
  private fun write(o: OutputStream, code: Int, text: String, h: Map<String, String>) {
    val all = mapOf("Access-Control-Allow-Origin" to "*", "Access-Control-Allow-Methods" to "GET, HEAD, PUT, POST, OPTIONS", "Access-Control-Allow-Headers" to "Range, Content-Type",
      "Access-Control-Expose-Headers" to "Content-Range, Content-Length, Accept-Ranges", "Access-Control-Allow-Private-Network" to "true", "Connection" to "close") + h
    o.write(("HTTP/1.1 $code $text\r\n" + all.entries.joinToString("") { "${it.key}: ${it.value}\r\n" } + "\r\n").toByteArray())
  }
  private fun reply(o: OutputStream, code: Int, text: String, h: Map<String, String>, body: ByteArray?) { write(o, code, text, h + ("Content-Length" to (body?.size ?: 0).toString())); body?.let { o.write(it) }; o.flush() }
  private fun typeOf(n: String) = when (n.substringAfterLast('.').lowercase()) {
    "mp4", "m4v" -> "video/mp4"; "mov" -> "video/quicktime"; "webm" -> "video/webm"; "3gp" -> "video/3gpp"; "mkv" -> "video/x-matroska"
    "mp3" -> "audio/mpeg"; "m4a", "aac" -> "audio/mp4"; "wav" -> "audio/wav"; "ogg", "opus" -> "audio/ogg"; "flac" -> "audio/flac"
    "jpg", "jpeg" -> "image/jpeg"; "png" -> "image/png"; "webp" -> "image/webp"; "heic" -> "image/heic"; else -> "application/octet-stream"
  }
}
