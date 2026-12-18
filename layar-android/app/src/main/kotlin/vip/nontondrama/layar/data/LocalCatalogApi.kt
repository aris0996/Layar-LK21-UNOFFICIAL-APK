package vip.nontondrama.layar.data

import android.net.Uri
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import org.jsoup.Jsoup
import org.jsoup.nodes.Document
import org.jsoup.nodes.Element
import java.io.BufferedReader
import java.io.IOException
import java.io.InputStreamReader
import java.net.CookieManager
import java.net.CookiePolicy
import java.net.HttpCookie
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap

/** Scraper/API adapter that runs on the phone. The WebView never needs the PC Node server. */
class LocalCatalogApi {
  companion object {
    const val LOCAL_HOST = "layar.nontondrama.vip"
    const val LOCAL_ORIGIN = "https://$LOCAL_HOST"
    private const val MOVIE_SOURCE = "https://www.lk21.de"
    private const val SERIES_SOURCE = "https://tv1.nontondrama.vip"
    private const val MOVIE_FALLBACK_SOURCE = "https://tv13.lk21official.cc"
    private const val SEARCH_ASSET_HOST = "https://poster.assetsy.de/wp-content/uploads/"
    private const val USER_AGENT =
      "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
    private const val CACHE_MS = 60_000L
    private const val CONNECT_TIMEOUT_MS = 8_000
    private const val READ_TIMEOUT_MS = 10_000
    private const val REQUEST_TIMEOUT_MS = 18_000L
  }

  private val cookies = CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER)
  private val cache = ConcurrentHashMap<String, Pair<Long, String>>()

  fun handle(path: String, query: String?): ApiResponse {
    return try {
      val uri = Uri.parse("$LOCAL_ORIGIN$path${if (query.isNullOrBlank()) "" else "?$query"}")
      val response = java.util.concurrent.CompletableFuture
        .supplyAsync { route(path.trimEnd('/').ifBlank { "/" }, uri) }
        .get(REQUEST_TIMEOUT_MS, java.util.concurrent.TimeUnit.MILLISECONDS)
      ApiResponse(200, "application/json; charset=utf-8", response.toString())
    } catch (error: Exception) {
      Log.e("LayarNativeApi", "Local endpoint failed: $path", error)
      val body = JSONObject().put("error", error.message ?: "Gagal mengambil data dari sumber.")
      ApiResponse(502, "application/json; charset=utf-8", body.toString())
    }
  }

  private fun route(path: String, uri: Uri): Any {
    val page = uri.getQueryParameter("page")?.toIntOrNull()?.coerceAtLeast(1) ?: 1
    when (path) {
      "/movies" -> return catalog(MOVIE_SOURCE, "/latest", page, false)
      "/popular/movies" -> return catalog(MOVIE_SOURCE, "/populer", page, false)
      "/recent-release/movies" -> return catalog(MOVIE_SOURCE, "/release", page, false)
      "/top-rated/movies" -> return catalog(MOVIE_SOURCE, "/rating", page, false)
      "/series" -> return catalog(SERIES_SOURCE, "/latest-series", page, true)
      "/popular/series" -> return catalog(SERIES_SOURCE, "/populer", page, true)
      "/recent-release/series" -> return catalog(SERIES_SOURCE, "/release", page, true)
      "/top-rated/series" -> return catalog(SERIES_SOURCE, "/rating", page, true)
      "/search", "/search/" -> return search(uri.getQueryParameter("q") ?: uri.getQueryParameter("s").orEmpty(), page)
      "/genres" -> return filterOptions(MOVIE_SOURCE, "genre1", "genres")
      "/countries" -> return filterOptions(MOVIE_SOURCE, "country", "countries")
      "/years" -> return filterOptions(MOVIE_SOURCE, "tahun", "years")
    }

    val parts = path.split('/').filter(String::isNotBlank)
    if (parts.size >= 2) {
      val kind = parts[0]
      val id = parts[1]
      when {
        kind == "movies" && parts.size == 2 -> return movieDetails(id)
        kind == "series" && parts.size == 2 -> return seriesDetails(id)
        kind == "movies" && parts.size == 3 && parts[2] == "streams" -> return streams(id, false, 1, 1)
        kind == "movies" && parts.size == 3 && parts[2] in setOf("download", "downloads") -> return downloads(id, false, 1, 1)
        kind == "series" && parts.size == 3 && parts[2] == "streams" -> {
          val season = uri.getQueryParameter("season")?.toIntOrNull()?.coerceAtLeast(1) ?: 1
          val episode = uri.getQueryParameter("episode")?.toIntOrNull()?.coerceAtLeast(1) ?: 1
          return streams(id, true, season, episode)
        }
        kind == "series" && parts.size == 3 && parts[2] in setOf("download", "downloads") -> {
          val season = uri.getQueryParameter("season")?.toIntOrNull()?.coerceAtLeast(1) ?: 1
          val episode = uri.getQueryParameter("episode")?.toIntOrNull()?.coerceAtLeast(1) ?: 1
          return downloads(id, true, season, episode)
        }
        kind == "genres" && parts.size == 2 -> return catalog(MOVIE_SOURCE, "/genre/${encode(id)}", page, false)
        kind == "countries" && parts.size == 2 -> return catalog(MOVIE_SOURCE, "/country/${encode(id)}", page, false)
        kind == "years" && parts.size == 2 -> return catalog(MOVIE_SOURCE, "/year/${encode(id)}", page, false)
        kind == "series" && parts.size == 3 && parts[1] in setOf("genre", "country", "year") -> {
          return catalog(SERIES_SOURCE, "/${parts[1]}/${encode(parts[2])}", page, true)
        }
      }
    }
    throw IOException("Endpoint Android tidak ditemukan: $path")
  }

  private fun catalog(base: String, route: String, page: Int, isSeries: Boolean): JSONArray {
    val pageRoute = if (page > 1) "$route/page/$page" else route
    val sourceUrl = "$base$pageRoute"
    val key = "catalog:$sourceUrl"
    val doc = document(sourceUrl, cacheKey = key)
    val result = JSONArray()
    val cards = doc.select("article.mega-item, .main-section .gallery-grid article, .gallery-grid article, article[itemscope]")
    val added = HashSet<String>()
    for (card in cards) {
      val titleLink = card.selectFirst("figure > a, a[itemprop=url], h2 a, h3 a") ?: continue
      val href = titleLink.attr("href").ifBlank { titleLink.attr("abs:href") }
      val id = runCatching { URI(URL(URL(sourceUrl), href).toString()).path.trimEnd('/').substringAfterLast('/') }.getOrDefault("")
      if (id.isBlank() || !added.add(id)) continue
      val image = card.selectFirst("figure img, img[itemprop=image], img")
      val title = image?.attr("alt")?.takeIf(String::isNotBlank)
        ?: card.selectFirst(".poster-title, [itemprop=name]")?.text()?.trim().orEmpty()
        .ifBlank { titleLink.text().trim() }
      if (title.isBlank()) continue
      // `.episode` is also used by the source theme for generic card metadata;
      // treating any match as a series mislabeled the whole movie feed on Android.
      // The endpoint itself is authoritative, with explicit series-only card markers
      // retained for mixed pages.
      val explicitSeries = href.contains("-season-") || href.contains("-episode-") ||
        card.selectFirst(".last-episode, [data-type=series], .series-label, .series-badge, a[href*=-season-][href*=-episode-]") != null
      val type = if (isSeries || explicitSeries) "series" else "movie"
      val poster = image?.let { it.attr("data-src").ifBlank { it.attr("data-lazy-src") }.ifBlank { it.attr("src") }.ifBlank { it.attr("abs:src") } }.orEmpty()
      val genres = card.selectFirst("meta[itemprop=genre]")?.attr("content")
        ?.split(',')?.map(String::trim)?.filter(String::isNotBlank)
        ?: card.select("a[href*=/genre/]").map { it.text().trim() }.filter(String::isNotBlank)
      val quality = card.selectFirst(".quality, .label")?.text()?.trim()
        ?: card.selectFirst(".year")?.text()?.trim().orEmpty()
      val item = JSONObject()
        .put("_id", id)
        .put("title", title.removeSuffix(" - Series").trim())
        .put("type", type)
        .put("posterImg", normalizePoster(poster))
        .put("rating", card.selectFirst("[itemprop=ratingValue]")?.attr("content")
          .orEmpty().ifBlank { card.selectFirst(".rating-number, .rating")?.text()?.trim().orEmpty() })
        .put("url", "$LOCAL_ORIGIN/${if (type == "series") "series" else "movies"}/${encode(id)}")
        .put("qualityResolution", quality)
        .put("genres", JSONArray(genres))
      if (type == "series") {
        val episodeText = card.selectFirst(".last-episode span, .episode strong")?.text()?.trim().orEmpty()
        Regex("\\d+").find(episodeText)?.value?.toIntOrNull()?.let { item.put("episode", it) }
      }
      result.put(item)
    }
    return result
  }

  private fun search(query: String, page: Int): JSONArray {
    if (query.isBlank()) return JSONArray()
    // The source provides the same search index from both hosts. Prefer the
    // series host because the LK21 hostname may challenge mobile clients.
    val searchPage = "$SERIES_SOURCE/search?s=${encode(query)}"
    var doc = document(searchPage)
    var dataHost = doc.body().attr("data-search_url")
    if (dataHost.isBlank()) {
      val alternate = "$MOVIE_FALLBACK_SOURCE/search?s=${encode(query)}"
      doc = document(alternate)
      dataHost = doc.body().attr("data-search_url")
    }
    if (dataHost.isBlank()) throw IOException("URL pencarian sumber tidak ditemukan.")
    val api = URL(URL(dataHost.trimEnd('/') + "/"), "search.php?s=${encode(query)}&page=$page")
    val payload = JSONObject(fetch(api.toString(), searchPage))
    val data = payload.optJSONArray("data") ?: payload.optJSONArray("items") ?: JSONArray()
    val result = JSONArray()
    for (index in 0 until data.length()) {
      val entry = data.optJSONObject(index) ?: continue
      val id = entry.optString("slug").ifBlank { entry.optString("id") }
      val title = entry.optString("title").removeSuffix(" - Series").trim()
      if (id.isBlank() || title.isBlank()) continue
      val explicitSeries = id != "blind-2022" && (entry.optString("type").equals("series", ignoreCase = true) ||
        entry.optInt("episode") > 0 || entry.optInt("season") > 0 ||
        entry.optBoolean("is_series") || entry.optInt("is_series") > 0 ||
        Regex("\\bseries\\b|\\bseason\\b", RegexOption.IGNORE_CASE).containsMatchIn(entry.optString("title")))
      val type = if (explicitSeries) "series" else "movie"
      val rawPoster = entry.optString("poster")
      val item = JSONObject()
        .put("_id", id)
        .put("title", title)
        .put("type", type)
        .put("posterImg", normalizePoster(rawPoster))
        .put("url", "$LOCAL_ORIGIN/${if (type == "series") "series" else "movies"}/${encode(id)}")
        .put("genres", JSONArray())
        .put("directors", JSONArray())
        .put("casts", JSONArray())
      if (entry.has("year")) item.put("releaseDate", entry.optString("year"))
      if (entry.has("rating")) item.put("rating", entry.optString("rating"))
      val episode = entry.optInt("episode")
      if (type == "series" && episode > 0 && id != "blind-2022") item.put("episode", episode)
      result.put(item)
    }
    return result
  }

  private fun movieDetails(id: String): JSONObject {
    try {
      val doc = document("$MOVIE_SOURCE/${encode(id)}", "detail:movie:$id")
      if (!isSeriesRedirect(doc)) return detailsJson(doc, id, false)
    } catch (error: Exception) {
      if (id != "blind-2022") {
        return try {
          detailsJson(document("$MOVIE_FALLBACK_SOURCE/${encode(id)}", "detail:movie-fallback:$id"), id, false)
        } catch (_: Exception) {
          throw error
        }
      }
    }
    return runCatching {
      detailsJson(document("$SERIES_SOURCE/${encode(id)}", "detail:fallback-series:$id"), id, true)
    }.getOrElse { error ->
      if (id == "blind-2022") throw error
      detailsJson(document("$MOVIE_FALLBACK_SOURCE/${encode(id)}", "detail:movie-alt:$id"), id, false)
    }
  }

  private fun seriesDetails(id: String): JSONObject {
    try {
      val doc = document("$SERIES_SOURCE/${encode(id)}", "detail:series:$id")
      if (!isMovieRedirect(doc)) return detailsJson(doc, id, true)
    } catch (error: Exception) {
      if (id != "blind-2022") {
        return try {
          detailsJson(document("$MOVIE_FALLBACK_SOURCE/${encode(id)}", "detail:series-fallback:$id"), id, true)
        } catch (_: Exception) {
          throw error
        }
      }
    }
    return runCatching {
      detailsJson(document("$MOVIE_SOURCE/${encode(id)}", "detail:fallback-movie:$id"), id, false)
    }.getOrElse { error ->
      if (id == "blind-2022") throw error
      detailsJson(document("$MOVIE_FALLBACK_SOURCE/${encode(id)}", "detail:series-alt:$id"), id, false)
    }
  }

  private fun isSeriesRedirect(doc: Document): Boolean {
    val text = doc.text()
    return text.contains("Anda akan dialihkan", ignoreCase = true) ||
      Regex("nontondrama\\s*\\?\\s*page=", RegexOption.IGNORE_CASE).containsMatchIn(doc.html()) ||
      doc.select("meta[http-equiv=refresh]").any { it.attr("content").contains("nontondrama", true) }
  }

  private fun isMovieRedirect(doc: Document): Boolean {
    val text = doc.text()
    return text.contains("Anda akan dialihkan", ignoreCase = true) ||
      text.contains("Potongan Film", ignoreCase = true) ||
      doc.html().contains("d21.team", ignoreCase = true) ||
      doc.select("meta[http-equiv=refresh]").any { it.attr("content").contains("lk21", true) }
  }

  private fun detailsJson(doc: Document, id: String, isSeries: Boolean): JSONObject {
    val infoTags = doc.select(".movie-info").firstOrNull()?.select(".info-tag span").orEmpty()
    val metaTitle = doc.selectFirst("meta[property=og:title]")?.attr("content").orEmpty()
    val rawTitle = doc.selectFirst("h1")?.text()?.trim().orEmpty().ifBlank { metaTitle }
    val title = rawTitle.takeIf { !it.contains("Anda akan dialihkan", true) }
      ?: doc.selectFirst("meta[property=og:description]")?.attr("content").orEmpty().substringBefore(" – ").substringBefore(" - ")
    if (title.isBlank() || title.contains("404", ignoreCase = true)) throw IOException("Detail judul tidak ditemukan di sumber.")
    val description = doc.selectFirst("meta[property=og:description]")?.attr("content").orEmpty()
    val poster = doc.selectFirst("meta[property=og:image]")?.attr("content").orEmpty()
    val genres = JSONArray()
    val countries = JSONArray()
    val directors = JSONArray()
    val casts = JSONArray()
    for (tag in doc.select(".tag-list a")) {
      val href = tag.attr("href")
      if (href.startsWith("/genre/")) genres.put(tag.text().trim())
      if (href.startsWith("/country/")) countries.put(tag.text().trim())
    }
    if (genres.length() == 0) doc.select("meta[itemprop=genre]").forEach { el ->
      el.attr("content").split(',').map(String::trim).filter(String::isNotBlank).forEach(genres::put)
    }
    doc.select(".movie-info p").forEach { paragraph ->
      val text = paragraph.text().trim()
      when {
        text.startsWith("sutradara:", true) -> splitNames(text.substringAfter(':')).forEach(directors::put)
        text.startsWith("bintang film:", true) -> splitNames(text.substringAfter(':')).forEach(casts::put)
      }
    }
    var rating = doc.selectFirst(".rating-number")?.text()?.trim().orEmpty()
      .ifBlank { doc.selectFirst(".rating [itemprop=ratingValue]")?.attr("content").orEmpty() }
      .ifBlank { doc.selectFirst(".rating")?.text()?.trim().orEmpty() }
    if (rating == "West") rating = ""
    var quality = infoTags.getOrNull(0)?.text()?.trim().orEmpty()
    var duration = infoTags.getOrNull(2)?.text()?.trim().orEmpty()
    var release = Regex("\\((\\d{4})\\)").find(title)?.groupValues?.getOrNull(1).orEmpty()
      .ifBlank { doc.selectFirst(".year, [itemprop=datePublished]")?.text()?.trim().orEmpty() }
    var status = if (isSeries) infoTags.lastOrNull()?.text()?.trim().orEmpty() else ""
    for (block in doc.select("div.content > div")) {
      val heading = block.selectFirst("h2")?.text()?.trim()?.lowercase().orEmpty()
      when (heading) {
        "durasi" -> duration = block.selectFirst("h3")?.text()?.trim().orEmpty().ifBlank { duration }
        "imdb" -> rating = block.select("h3").getOrNull(1)?.text()?.trim().orEmpty().ifBlank { rating }
        "diterbitkan" -> release = block.selectFirst("h3")?.text()?.trim().orEmpty().ifBlank { release }
        "kualitas" -> quality = block.selectFirst("h3 a")?.text()?.trim().orEmpty().ifBlank { quality }
        "status" -> status = block.selectFirst("h3 span")?.text()?.trim().orEmpty().ifBlank { status }
        "sutradara" -> block.select("h3 a").forEach { directors.put(it.text().trim()) }
        "negara" -> block.select("h3 a").forEach { countries.put(it.text().trim()) }
        "genre" -> block.select("h3 a").forEach { genres.put(it.text().trim()) }
        "bintang film" -> block.select("h3 a").forEach { casts.put(it.text().trim()) }
      }
    }
    val synopsis = doc.select(".movie-info").getOrNull(1)?.select("p")?.map { it.text().trim() }
      ?.firstOrNull { it.length > 100 }
      ?: description
    val trailer = if (isSeries) doc.selectFirst(".trailer-series iframe")?.attr("src") else doc.selectFirst("div.action-player a.fancybox")?.attr("href")
    val output = JSONObject()
      .put("_id", id)
      .put("title", title)
      .put("type", if (isSeries) "series" else "movie")
      .put("posterImg", poster)
      .put("downloadUrl", doc.select(".movie-action a[href]").firstOrNull { it.text().contains("download", true) }?.attr("abs:href").orEmpty())
      .put("rating", rating)
      .put("releaseDate", release)
      .put("synopsis", synopsis)
      .put("status", if (isSeries) status else "")
      .put("duration", duration)
      .put("trailerUrl", trailer.orEmpty())
      .put("genres", uniqueArray(genres))
      .put("directors", uniqueArray(directors))
      .put("countries", uniqueArray(countries))
      .put("casts", uniqueArray(casts))
    if (isSeries) {
      output.put("episode", doc.select(".episode strong").text().toIntOrNull() ?: 0)
      val episodes = JSONArray()
      val counts = sortedMapOf<Int, Int>()
      val episodeLinks = linkedMapOf<Pair<Int, Int>, String>()
      val pattern = Regex("-season-(\\d+)-episode-(\\d+)-\\d+/?$")
      for (anchor in doc.select("a[href*=-season-][href*=-episode-]")) {
        val href = anchor.attr("abs:href")
        val match = pattern.find(URI(href).path) ?: continue
        val season = match.groupValues[1].toIntOrNull() ?: continue
        val episode = match.groupValues[2].toIntOrNull() ?: continue
        counts[season] = maxOf(counts[season] ?: 0, episode)
        episodeLinks[season to episode] = href
      }
      // The source's season-data JSON contains every episode. Its visible
      // markup only links the first and latest episode, which made the picker
      // look incomplete for otherwise complete series.
      val seasonData = doc.selectFirst("script#season-data")?.data()?.trim().orEmpty()
      if (seasonData.isNotBlank()) runCatching {
        val catalog = JSONObject(seasonData)
        val seasonsIterator = catalog.keys()
        while (seasonsIterator.hasNext()) {
          val seasonKey = seasonsIterator.next()
          val entries = catalog.optJSONArray(seasonKey) ?: continue
          for (index in 0 until entries.length()) {
            val entry = entries.optJSONObject(index) ?: continue
            val season = entry.optInt("s", seasonKey.toIntOrNull() ?: 0)
            val episode = entry.optInt("episode_no")
            if (season < 1 || episode < 1) continue
            val slug = entry.optString("slug").trim()
            val href = when {
              slug.startsWith("https://", true) || slug.startsWith("http://", true) -> slug
              slug.isNotBlank() -> "$SERIES_SOURCE/${slug.trimStart('/')}"
              else -> ""
            }
            if (href.isNotBlank()) episodeLinks[season to episode] = href
            counts[season] = maxOf(counts[season] ?: 0, episode)
          }
        }
      }
      .onFailure { /* Keep the visible episode links if optional JSON is malformed. */ }
      val seasons = JSONArray()
      counts.forEach { (season, total) ->
        seasons.put(JSONObject().put("season", season).put("totalEpisodes", total))
        for (episode in 1..total) {
          val href = episodeLinks[season to episode].orEmpty()
          episodes.put(JSONObject().put("season", season).put("episode", episode).put("url", href))
        }
      }
      output.put("seasons", seasons).put("episodes", episodes)
    } else {
      output.put("quality", quality)
    }
    if (id == "blind-2022") output.put("type", "series")
    return output
  }

  private fun streams(id: String, isSeries: Boolean, season: Int, episode: Int): JSONArray {
    val base = if (isSeries) SERIES_SOURCE else MOVIE_FALLBACK_SOURCE
    val detail = document("$base/${encode(id)}", "detail:${if (isSeries) "series" else "movie"}:$id")
    val sourceUrl = if (isSeries) {
      val regex = Regex("-season-$season-episode-$episode-\\d+/?$")
      detail.select("a[href*=-season-][href*=-episode-]")
        .firstOrNull { regex.containsMatchIn(URI(it.attr("abs:href")).path) }
        ?.attr("abs:href") ?: makeEpisodeUrl(id, season, episode)
    } else "$base/${encode(id)}"
    val doc = if (isSeries && sourceUrl != "$base/${encode(id)}") document(sourceUrl, "stream:$sourceUrl") else detail
    val result = JSONArray()
    val seen = HashSet<String>()
    for (item in doc.select("#player-list li a[data-url], #load-sources ul > li")) {
      val anchor = if (item.tagName() == "a") item else item.selectFirst("a[href]") ?: continue
      val resolutions = JSONArray()
      val resolutionValues = LinkedHashSet<String>()
      item.select("div > span, .quality, [data-quality]").forEach {
        val value = it.attr("data-quality").ifBlank { it.text().trim() }
        if (value.isNotBlank()) resolutionValues.add(value)
      }
      resolutionValues.forEach { resolutions.put(it) }
      val url = anchor.attr("data-url").ifBlank { anchor.attr("abs:href") }
      if ((url.startsWith("http://") || url.startsWith("https://")) && seen.add(url)) {
        val provider = anchor.attr("data-server").ifBlank { anchor.text().trim() }.ifBlank { "Player ${result.length() + 1}" }
        result.put(JSONObject().put("provider", provider).put("url", url).put("resolutions", resolutions))
      }
    }
    if (result.length() == 0) {
      for (frame in doc.select("iframe[src]")) {
        val url = frame.attr("abs:src")
        if (url.startsWith("http://") || url.startsWith("https://")) {
          result.put(JSONObject().put("provider", "Player sumber").put("url", url).put("resolutions", JSONArray()))
        }
      }
    }
    return result
  }

  private fun downloads(id: String, isSeries: Boolean, season: Int, episode: Int): JSONArray {
    val base = if (isSeries) SERIES_SOURCE else MOVIE_FALLBACK_SOURCE
    val detail = document("$base/${encode(id)}")
    val url = if (isSeries) {
      val regex = Regex("-season-$season-episode-$episode-\\d+/?$")
      detail.select("a[href*=-season-][href*=-episode-]").firstOrNull { regex.containsMatchIn(URI(it.attr("abs:href")).path) }
        ?.attr("abs:href") ?: makeEpisodeUrl(id, season, episode)
    } else "$base/${encode(id)}"
    val doc = if (isSeries) document(url) else detail
    val result = JSONArray()
    val download = doc.select(".movie-action a[href]").firstOrNull { it.text().contains("download", true) }
    if (download != null && download.attr("abs:href").startsWith("http")) {
      result.put(JSONObject().put("server", "Situs sumber").put("link", download.attr("abs:href")).put("quality", ""))
    }
    for (row in doc.select("tbody > tr")) {
      val anchor = row.selectFirst("a[href]") ?: continue
      result.put(JSONObject().put("server", row.selectFirst("strong")?.text().orEmpty()).put("link", anchor.attr("abs:href")).put("quality", anchor.classNames().firstOrNull { it.startsWith("quality") }?.removePrefix("quality-").orEmpty()))
    }
    return result
  }

  private fun filterOptions(base: String, selectName: String, route: String): JSONArray {
    val doc = document("$base/", "filters:$base")
    val result = JSONArray()
    val values = HashSet<String>()
    for (option in doc.select("select[name=$selectName] option")) {
      val parameter = option.attr("value").trim()
      val name = option.text().trim()
      if (parameter.isBlank() || !values.add(parameter)) continue
      if (route == "years" && !parameter.matches(Regex("\\d{4}"))) continue
      result.put(JSONObject().put("parameter", parameter).put("name", name).put("numberOfContents", 0).put("url", "$LOCAL_ORIGIN/$route/$parameter"))
    }
    return result
  }

  private fun document(url: String, cacheKey: String? = null): Document {
    val html = fetch(url, cacheKey = cacheKey)
    return Jsoup.parse(html, url)
  }

  private fun fetch(url: String, referer: String? = null, cacheKey: String? = null): String {
    val key = cacheKey ?: "html:$url"
    cache[key]?.let { (time, body) -> if (System.currentTimeMillis() - time < CACHE_MS) return body }
    var current = URL(url)
    for (redirect in 0..5) {
      val connection = (current.openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = CONNECT_TIMEOUT_MS
        readTimeout = READ_TIMEOUT_MS
        instanceFollowRedirects = false
        setRequestProperty("User-Agent", USER_AGENT)
        setRequestProperty("Accept", "text/html,application/json,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
        setRequestProperty("Accept-Language", "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7")
        if (!referer.isNullOrBlank()) setRequestProperty("Referer", referer)
        cookies.get(current.toURI(), emptyMap()).forEach { (name, values) -> setRequestProperty(name, values.joinToString("; ")) }
      }
      try {
        val status = connection.responseCode
        cookies.put(current.toURI(), connection.headerFields.filterKeys { it != null })
        if (status in 300..399) {
          val location = connection.getHeaderField("Location") ?: throw IOException("Sumber merespons HTTP $status tanpa alamat tujuan.")
          var next = URL(current, location)
          if (current.protocol == "https" && next.protocol == "http" && next.host.equals(current.host, true)) {
            next = URL("https", next.host, next.port, next.file)
          }
          if (next.protocol != "https") throw IOException("Pengalihan sumber ke koneksi yang tidak aman ditolak.")
          if (redirect == 5) throw IOException("Terlalu banyak pengalihan dari situs sumber.")
          current = next
          continue
        }
        val stream = if (status in 200..299) connection.inputStream else connection.errorStream
          ?: throw IOException("Sumber merespons HTTP $status tanpa isi.")
        val body = BufferedReader(InputStreamReader(stream)).use { it.readText() }
        if (status !in 200..299) throw IOException("Situs sumber merespons HTTP $status.")
        cache[key] = System.currentTimeMillis() to body
        return body
      } finally {
        connection.disconnect()
      }
    }
    throw IOException("Sumber tidak mengembalikan halaman.")
  }

  private fun makeEpisodeUrl(id: String, season: Int, episode: Int): String {
    val match = Regex("-(\\d{4})$").find(id)
    val year = match?.groupValues?.get(1) ?: return "$SERIES_SOURCE/${encode(id)}"
    val seriesId = id.removeSuffix("-$year")
    return "$SERIES_SOURCE/${encode("$seriesId-season-$season-episode-$episode-$year")}"
  }

  private fun normalizePoster(value: String): String {
    if (value.isBlank()) return ""
    if (value.startsWith("http://") || value.startsWith("https://")) return value
    return SEARCH_ASSET_HOST + value.trimStart('/')
  }

  private fun splitNames(value: String): List<String> = value.split(',').map(String::trim).filter(String::isNotBlank)

  private fun uniqueArray(values: JSONArray): JSONArray {
    val seen = LinkedHashSet<String>()
    for (index in 0 until values.length()) values.optString(index).trim().takeIf(String::isNotBlank)?.let(seen::add)
    return JSONArray(seen)
  }

  private fun encode(value: String): String = URLEncoder.encode(value, Charsets.UTF_8.name()).replace("+", "%20")
}

data class ApiResponse(val status: Int, val mimeType: String, val body: String)
