package com.example.domain

import kotlin.math.max
import kotlin.math.min

object TextSanitizer {

    private val QUESTION_PREFIX_PATTERNS = listOf(
        Regex("""^\s*(?:(?:Q(?:uestion|ues|ue)?|Prob(?:lem)?)\.?\s*)?(\d+)\s*[.):\-/\t ]\s*(.*)$""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)),
        Regex("""^\s*[(\[]\s*(\d+)\s*[)\]][.:\-\t ]?\s*(.*)$""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)),
        Regex("""^\s*(?:[(\[]\s*)?([ivxlcdm]+|[a-zA-Z])\s*[.)\]][:\-\t ]?\s*(.*)$""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)),
        Regex("""^\s*[•*\-▪▫→>]\s+(.*)$""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
    )

    private val FOOTER_PATTERNS = listOf(
        Regex("""\bClass\s*:\s*\d+\w*\s*(?:\([^)]*\))?\s*Subject\s*:\s*[^.\n]*?Page\s+\d+\s+of\s+\d+""", RegexOption.IGNORE_CASE),
        Regex("""\bClass\s*:\s*\d+\w*\s*\(\d{4}[-–]\d{2,4}\)\s*Subject\s*:\s*[^.\n?!]{2,45}$""", RegexOption.IGNORE_CASE),
        Regex("""\bMob\.?\s*No\.?\s*\d{8,12}\b""", RegexOption.IGNORE_CASE),
        Regex("""\bPage\s+\d+\s+of\s+\d+\b""", RegexOption.IGNORE_CASE)
    )

    private val TRAILING_MARKER_REGEX = Regex(
        """(?:[\uf0d8\u2022]\s*)?(?:Explanation\s+with\s+Reference\s+to\s+the\s+Context\s*[:-]*\s*)?(?:(?:First\s+Flight|Foot\s*[Pp]rints\s+without\s+feet|Flamingo|Vistas|Beehive|Moments|Hornbill|Snapshots)\s*(?:\([^)]*\))?\s*)?(?:(?:Prose|Poetry)\s*(?:Section)?\s+)?(?:Lesson|Chapter|Unit)\s*[:.]?\s*\d+\s*[.:\-]?\s*.*$""",
        RegexOption.IGNORE_CASE
    )

    private val TRAILING_CONTEXT_ONLY_REGEX = Regex(
        """(?:[\uf0d8\u2022]\s*)?Explanation\s+with\s+Reference\s+to\s+the\s+Context\s*[:-]*$""",
        RegexOption.IGNORE_CASE
    )

    private val PURE_BOOK_DIVIDER_RE = Regex(
        """^(?:Book\s*:\s*.*|(?:First\s+Flight|Foot\s*[Pp]rints\s+without\s+feet|Flamingo|Vistas|Beehive|Moments|Hornbill|Snapshots)(?:\s*\((?:Prose|Poetry)(?:\s+Section)?\))?)$""",
        RegexOption.IGNORE_CASE
    )

    private val PURE_LESSON_DIVIDER_RE = Regex(
        """^(?:(?:First\s+Flight|Foot\s*[Pp]rints\s+without\s+feet|Flamingo|Vistas|Beehive|Moments|Hornbill|Snapshots)\s*(?:\([^)]*\))?\s*)?(?:(?:Prose|Poetry)\s*(?:Section)?\s*)?(?:Lesson|Chapter|Unit)\s*[:.]?\s*\d+\b.*$""",
        RegexOption.IGNORE_CASE
    )

    private val PURE_SECTION_DIVIDER_RE = Regex(
        """^(?:Prose\s+Section|Poetry\s+Section|Grammar\s*[-:]?|Writing\s+Section|Reading\s+Section|Literature\s+Section|Section\s+[A-Z0-9]+\s*[-:.]?|(?:[\uf0d8\u2022]\s*)?Explanation\s+with\s+Reference\s+to\s+the\s+Context\s*[:-]*)$""",
        RegexOption.IGNORE_CASE
    )

    private val BARE_SUBCHAPTER_DIVIDERS = setOf(
        "his first flight", "the black aeroplane", "a baker from goa",
        "coorg", "tea from assam", "prose section", "poetry section",
        "grammar", "grammar-"
    )

    private val TRAILING_OR_RE = Regex("""\s+\bOR\b\s*$""")
    private val MID_OR_SPLIT_RE = Regex("""(?<=[?.!])\s+\bOR\b\s+(?=[A-Za-z"'‘“])""")
    private val TRAILING_MARKS_RE = Regex("""\s*[(\[]\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|m)\s*[)\]]\s*$""", RegexOption.IGNORE_CASE)

    private val OCR_WORD_FIXES = listOf(
        Regex("""\ba\s+re\b""") to "are",
        Regex("""\bth\s+e\b""") to "the",
        Regex("""\bwa\s+s\b""") to "was",
        Regex("""\bH\s+ow\b""") to "How",
        Regex("""\bn\s+ew\b""") to "new",
        Regex("""\bnot\s+ice\b""") to "notice",
        Regex("""\bstu\s+dy\b""") to "study",
        Regex("""\bwor\s+ds\b""") to "words",
        Regex("""\bsymb\s+ol\b""") to "symbol",
        Regex("""\bdifferen\s+ces\b""") to "differences",
        Regex("""\b(did|does|do|is|are|was|were|could|would|should|have|has|had)\s+n't\b""", RegexOption.IGNORE_CASE) to "$1n't"
    )

    fun matchesQuestionPrefix(text: String): Boolean {
        return QUESTION_PREFIX_PATTERNS.any { it.containsMatchIn(text) }
    }

    fun normalizeQuotesAndChars(text: String): String {
        if (text.isEmpty()) return ""
        var out = text
            .replace('\u2018', '\'')
            .replace('\u2019', '\'')
            .replace('\u201a', '\'')
            .replace('\u201b', '\'')
            .replace('\u2032', '\'')
            .replace('\u201c', '"')
            .replace('\u201d', '"')
            .replace('\u201e', '"')
            .replace('\u201f', '"')
            .replace('\u2033', '"')
            .replace('\u2013', '-')
            .replace('\u2014', '-')
            .replace('\u00a0', ' ')
            .replace("\u200b", "")
            .replace("\u200c", "")
            .replace("\u200d", "")
            .replace("\ufeff", "")
        out = out.replace(Regex("""[\uf000-\uf8ff]"""), " ")
        out = out.replace(Regex("""^['"]+(['"][A-Za-z])"""), "$1")
        return out
    }

    fun fixOcrSpacing(text: String): String {
        if (text.isBlank()) return ""
        var t = text.replace(Regex("""\s+"""), " ").trim()
        t = t.replace(Regex("""\s+([?!,;:])"""), "$1")
        t = t.replace(Regex("""(?<=\w)\s+\.(?=\s|$)"""), ".")
        t = t.replace(Regex("""\b([A-Za-z]{2,})\s+'s\b"""), "$1's")
        for ((pat, repl) in OCR_WORD_FIXES) {
            t = t.replace(pat, repl)
        }
        t = t.replace(Regex("""([?!])([A-Za-z])"""), "$1 $2")
        t = t.replace(Regex("""\s+"""), " ").trim()
        return t
    }

    fun stripAttachedFooters(text: String): String {
        if (text.isBlank()) return ""
        var cleaned = text
        for (pat in FOOTER_PATTERNS) {
            cleaned = cleaned.replace(pat, " ")
        }
        return cleaned.replace(Regex("""\s+"""), " ").trim()
    }

    fun stripTrailingMarkers(text: String): Pair<String, String?> {
        if (text.isBlank()) return "" to null
        val markerParts = mutableListOf<String>()
        var working = text.trim()

        TRAILING_MARKER_REGEX.find(working)?.let { m ->
            markerParts.add(m.value.trim())
            working = working.substring(0, m.range.first).trim()
        }
        TRAILING_CONTEXT_ONLY_REGEX.find(working)?.let { m2 ->
            markerParts.add(m2.value.trim())
            working = working.substring(0, m2.range.first).trim()
        }
        val extracted = if (markerParts.isEmpty()) null else markerParts.joinToString(" ").trim()
        return working to extracted
    }

    fun stripTrailingOr(text: String): String {
        if (text.isBlank()) return ""
        return text.replace(TRAILING_OR_RE, "").trim()
    }

    fun splitOrQuestions(text: String): List<String> {
        if (text.isBlank()) return emptyList()
        val parts = text.split(MID_OR_SPLIT_RE)
        if (parts.size <= 1) return listOf(text)
        val valid = parts.map { it.trim() }.filter { it.length >= 15 }
        return if (valid.size >= 2) valid else listOf(text)
    }

    fun extractTrailingMarks(text: String): Pair<String, Double?> {
        if (text.isBlank()) return "" to null
        val m = TRAILING_MARKS_RE.find(text) ?: return text to null
        val marks = m.groupValues.getOrNull(1)?.toDoubleOrNull() ?: return text to null
        val stripped = text.substring(0, m.range.first).trim()
        return stripped to marks
    }

    fun isPureDivider(text: String): Pair<Boolean, String?> {
        if (text.isBlank()) return true to null
        val t = stripAttachedFooters(normalizeQuotesAndChars(text)).trim()
        if (t.isEmpty()) return true to null
        val low = t.lowercase().trim(' ', '.', ':', '-')
        if (low in BARE_SUBCHAPTER_DIVIDERS) return true to t
        if (PURE_BOOK_DIVIDER_RE.matches(t) || PURE_LESSON_DIVIDER_RE.matches(t) || PURE_SECTION_DIVIDER_RE.matches(t)) {
            return true to t
        }
        return false to null
    }

    fun cleanQuestionText(rawText: String): String {
        if (rawText.isBlank()) return ""
        var text = stripAttachedFooters(normalizeQuotesAndChars(rawText)).trim()
        text = text.replace(Regex("""^\*(?=[A-Za-z])"""), "")
        for (pattern in QUESTION_PREFIX_PATTERNS) {
            val match = pattern.matchEntire(text)
            if (match != null) {
                text = match.groupValues.lastOrNull() ?: ""
                break
            }
        }
        text = stripTrailingOr(text)
        return fixOcrSpacing(text)
    }

    fun normalizeQuestionText(rawOrCleaned: String): String {
        val cleaned = cleanQuestionText(rawOrCleaned)
        var norm = cleaned.lowercase()
        norm = norm.replace(Regex("""\b(mr|mrs|ms|dr|mme)\.(?=\s)"""), "$1")
        norm = norm.replace("\"", "")
        norm = norm.replace(Regex("""(?<!\w)'|'(?!\w)"""), "")
        norm = norm.replace(Regex("""\s+"""), " ").trim()
        norm = norm.replace(Regex("""[.?!,:;"']+$"""), "").trim()
        norm = norm.replace(Regex("""^["'*]+"""), "").trim()
        return norm
    }

    fun computeTextSimilarity(normA: String, normB: String): Double {
        if (normA.isEmpty() || normB.isEmpty()) return 0.0
        if (normA == normB) return 1.0

        val tokensA = Regex("""[a-z0-9]+""").findAll(normA).map { it.value }.toSet()
        val tokensB = Regex("""[a-z0-9]+""").findAll(normB).map { it.value }.toSet()
        val jaccard = if (tokensA.isEmpty() || tokensB.isEmpty()) {
            0.0
        } else {
            val intersection = tokensA.intersect(tokensB).size.toDouble()
            val union = tokensA.union(tokensB).size.toDouble()
            intersection / union
        }

        // Fast Dice bigram similarity approximates SequenceMatcher ratio in O(N)
        val bigramsA = buildBigrams(normA)
        val bigramsB = buildBigrams(normB)
        val dice = if (bigramsA.isEmpty() || bigramsB.isEmpty()) {
            val maxLen = max(normA.length, normB.length)
            if (maxLen == 0) 1.0 else min(normA.length, normB.length).toDouble() / maxLen
        } else {
            val countsB = bigramsB.groupingBy { it }.eachCount().toMutableMap()
            var shared = 0
            for (bg in bigramsA) {
                val c = countsB[bg] ?: 0
                if (c > 0) {
                    shared++
                    countsB[bg] = c - 1
                }
            }
            (2.0 * shared) / (bigramsA.size + bigramsB.size)
        }
        return (0.65 * dice + 0.35 * jaccard).coerceIn(0.0, 1.0)
    }

    private fun buildBigrams(s: String): List<String> {
        if (s.length < 2) return emptyList()
        return (0 until s.length - 1).map { s.substring(it, it + 2) }
    }
}
