package com.example.domain

import android.util.Xml
import com.example.data.model.ParsedQuestionDraft
import org.xmlpull.v1.XmlPullParser
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.util.zip.ZipInputStream

object DocumentParser {

    private val HEADER_REGEX = Regex(
        """^(?:section|part|class|time|marks|maximum marks|max marks|roll no|instructions|date|subject|page|index|total marks|all questions|semester|mid term|annual examination|physics|chemistry|mathematics|english|biology)\b""",
        RegexOption.IGNORE_CASE
    )

    private val QUESTION_STEMS = Regex(
        """^(?:what|why|how|explain|define|describe|state|calculate|distinguish|compare|differentiate|prove|show|find|write|discuss|evaluate|identify|list|name|give|mention|illustrate|outline|draw|justify|highlight|narrate|comment|imagine|draft|derive)\b""",
        RegexOption.IGNORE_CASE
    )

    private val STANDALONE_OR_RE = Regex("""^\s*OR\s*$""")

    data class ParseResult(
        val drafts: List<ParsedQuestionDraft>,
        val droppedCount: Int
    )

    private data class DocxParagraph(
        val text: String,
        val isNativeList: Boolean
    )

    fun parseFile(
        filename: String,
        bytes: ByteArray,
        defaultSubject: String = "",
        defaultTopic: String = "",
        defaultClass: String = ""
    ): ParseResult {
        val lower = filename.lowercase()
        return when {
            lower.endsWith(".docx") -> parseDocxStream(
                ByteArrayInputStream(bytes),
                filename,
                defaultSubject,
                defaultTopic,
                defaultClass
            )
            lower.endsWith(".txt") || lower.endsWith(".md") -> {
                val lines = bytes.toString(Charsets.UTF_8).lines()
                extractFromLines(lines, filename, defaultSubject, defaultTopic, defaultClass)
            }
            else -> {
                // Attempt UTF-8 line extraction for general text or fallback error
                if (bytes.size >= 4 && bytes[0] == 0x50.toByte() && bytes[1] == 0x4B.toByte()) {
                    parseDocxStream(ByteArrayInputStream(bytes), filename, defaultSubject, defaultTopic, defaultClass)
                } else {
                    val lines = bytes.toString(Charsets.UTF_8).lines()
                    extractFromLines(lines, filename, defaultSubject, defaultTopic, defaultClass)
                }
            }
        }
    }

    fun parseDocxStream(
        inputStream: InputStream,
        filename: String,
        defaultSubject: String = "",
        defaultTopic: String = "",
        defaultClass: String = ""
    ): ParseResult {
        val documentXml = extractDocumentXml(inputStream)
            ?: return ParseResult(emptyList(), 0)

        val paragraphs = mutableListOf<DocxParagraph>()
        val tableRows = mutableListOf<List<String>>()

        val parser = Xml.newPullParser()
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        parser.setInput(ByteArrayInputStream(documentXml), "UTF-8")

        var inTable = false
        var inRow = false
        var inCell = false
        var inParagraph = false
        var isNativeList = false
        val currentParagraphText = StringBuilder()
        val currentCellText = StringBuilder()
        var currentRowCells = mutableListOf<String>()

        var eventType = parser.eventType
        while (eventType != XmlPullParser.END_DOCUMENT) {
            val tag = parser.name?.substringAfter(':') ?: ""
            when (eventType) {
                XmlPullParser.START_TAG -> {
                    when (tag) {
                        "tbl" -> inTable = true
                        "tr" -> if (inTable) {
                            inRow = true
                            currentRowCells = mutableListOf()
                        }
                        "tc" -> if (inRow) {
                            inCell = true
                            currentCellText.clear()
                        }
                        "p" -> if (!inTable) {
                            inParagraph = true
                            isNativeList = false
                            currentParagraphText.clear()
                        }
                        "numPr" -> if (inParagraph) isNativeList = true
                        "pStyle" -> if (inParagraph) {
                            for (i in 0 until parser.attributeCount) {
                                if (parser.getAttributeValue(i).lowercase().contains("list")) {
                                    isNativeList = true
                                }
                            }
                        }
                        "br" -> {
                            if (inParagraph) currentParagraphText.append(' ')
                            if (inCell) currentCellText.append(' ')
                        }
                        "t" -> {
                            val textVal = parser.nextText()
                            if (inCell) currentCellText.append(textVal)
                            else if (inParagraph) currentParagraphText.append(textVal)
                        }
                    }
                }
                XmlPullParser.END_TAG -> {
                    when (tag) {
                        "p" -> if (inParagraph && !inTable) {
                            val txt = TextSanitizer.normalizeQuotesAndChars(currentParagraphText.toString()).trim()
                            if (txt.isNotEmpty()) {
                                paragraphs.add(DocxParagraph(txt, isNativeList))
                            }
                            inParagraph = false
                        }
                        "tc" -> if (inCell) {
                            currentRowCells.add(TextSanitizer.normalizeQuotesAndChars(currentCellText.toString()).trim())
                            inCell = false
                        }
                        "tr" -> if (inRow) {
                            if (currentRowCells.any { it.isNotBlank() }) {
                                tableRows.add(currentRowCells.toList())
                            }
                            inRow = false
                        }
                        "tbl" -> inTable = false
                    }
                }
            }
            eventType = parser.next()
        }

        val sources = if (filename.isNotBlank()) listOf(filename) else emptyList()
        val ctx = mutableMapOf<String, String>()
        var dropped = 0
        val collected = mutableListOf<ParsedQuestionDraft>()
        val bufferedLines = mutableListOf<String>()
        var tempCounter = 1

        fun flushBuffer() {
            if (bufferedLines.isEmpty()) return
            val res = extractFromLines(bufferedLines, filename, defaultSubject, defaultTopic, defaultClass, ctx, tempCounter)
            collected.addAll(res.drafts)
            tempCounter += res.drafts.size
            dropped += res.droppedCount
            bufferedLines.clear()
        }

        for (para in paragraphs) {
            if (para.isNativeList) {
                if (bufferedLines.isNotEmpty()) {
                    for (bl in bufferedLines) {
                        val (isDiv, divTxt) = TextSanitizer.isPureDivider(bl)
                        if (isDiv) ctx.putAll(MetadataCurator.extractContextFromMarker(divTxt ?: bl))
                    }
                    flushBuffer()
                }
                if (STANDALONE_OR_RE.matches(para.text) || HEADER_REGEX.containsMatchIn(para.text)) {
                    dropped++
                    continue
                }
                val (isDiv, divTxt) = TextSanitizer.isPureDivider(para.text)
                if (isDiv) {
                    ctx.putAll(MetadataCurator.extractContextFromMarker(divTxt ?: para.text))
                    dropped++
                    continue
                }
                val (items, nextCtx, dCnt) = finalizeBlock(
                    para.text, ctx, sources, filename, defaultSubject, defaultTopic, defaultClass, tempCounter
                )
                collected.addAll(items)
                tempCounter += items.size
                dropped += dCnt
                ctx.putAll(nextCtx)
            } else {
                val (isDiv, divTxt) = TextSanitizer.isPureDivider(para.text)
                if (isDiv) ctx.putAll(MetadataCurator.extractContextFromMarker(divTxt ?: para.text))
                bufferedLines.add(para.text)
            }
        }
        flushBuffer()

        // Process table rows (common in exam papers)
        var marksColIdx: Int? = null
        for ((rIdx, row) in tableRows.withIndex()) {
            val nonEmpty = row.filter { it.isNotBlank() }
            if (nonEmpty.isEmpty()) continue
            val firstCell = nonEmpty.first().lowercase()
            if (rIdx == 0 || listOf("q.no", "s.no", "sr.no", "sl.no", "question", "marks").any { it in firstCell }) {
                row.forEachIndexed { idx, cell ->
                    if ("mark" in cell.lowercase()) marksColIdx = idx
                }
                continue
            }
            val rowMarks = marksColIdx?.let { idx ->
                row.getOrNull(idx)?.toDoubleOrNull()
            }
            val candidate = nonEmpty.maxByOrNull { it.length } ?: continue
            if (candidate.length < 6 || HEADER_REGEX.containsMatchIn(candidate)) {
                dropped++
                continue
            }
            val (items, nextCtx, dCnt) = finalizeBlock(
                candidate, ctx, sources, filename, defaultSubject, defaultTopic, defaultClass, tempCounter
            )
            collected.addAll(items.map { if (rowMarks != null) it.copy(defaultMarks = rowMarks) else it })
            tempCounter += items.size
            dropped += dCnt
            ctx.putAll(nextCtx)
        }

        // Deduplicate within file preserving order
        val seen = HashSet<String>()
        val unique = mutableListOf<ParsedQuestionDraft>()
        for (it in collected) {
            if (it.normalizedText.isNotEmpty() && seen.add(it.normalizedText)) {
                unique.add(it)
            }
        }
        return ParseResult(unique, dropped)
    }

    fun extractFromLines(
        lines: List<String>,
        filename: String = "Pasted Questions",
        defaultSubject: String = "",
        defaultTopic: String = "",
        defaultClass: String = "",
        initialContext: Map<String, String> = emptyMap(),
        startId: Int = 1
    ): ParseResult {
        val sources = if (filename.isNotBlank()) listOf(filename) else emptyList()
        val ctx = initialContext.toMutableMap()
        val results = mutableListOf<ParsedQuestionDraft>()
        val currentLines = mutableListOf<String>()
        var dropped = 0
        var counter = startId

        fun flushCurrent() {
            if (currentLines.isEmpty()) return
            val raw = currentLines.joinToString(" ").trim()
            val (items, nextCtx, dCnt) = finalizeBlock(
                raw, ctx, sources, filename, defaultSubject, defaultTopic, defaultClass, counter
            )
            results.addAll(items)
            counter += items.size
            dropped += dCnt
            ctx.putAll(nextCtx)
            currentLines.clear()
        }

        for (rawLine in lines) {
            val line = TextSanitizer.normalizeQuotesAndChars(rawLine).trim()
            if (line.isEmpty()) continue
            if (STANDALONE_OR_RE.matches(line)) {
                flushCurrent()
                dropped++
                continue
            }
            val lineNoFooter = TextSanitizer.stripAttachedFooters(line)
            if (lineNoFooter != line) {
                val fCtx = MetadataCurator.extractContextFromMarker(line)
                fCtx["class_level"]?.let { ctx["class_level"] = it }
                fCtx["subject"]?.let { ctx["subject"] = it }
            }
            if (lineNoFooter.isEmpty()) {
                dropped++
                continue
            }
            val (isDiv, divText) = TextSanitizer.isPureDivider(lineNoFooter)
            if (isDiv) {
                flushCurrent()
                ctx.putAll(MetadataCurator.extractContextFromMarker(divText ?: lineNoFooter))
                dropped++
                continue
            }
            if (TextSanitizer.matchesQuestionPrefix(lineNoFooter)) {
                flushCurrent()
                currentLines.add(lineNoFooter)
            } else {
                if (currentLines.isEmpty()) {
                    if (HEADER_REGEX.containsMatchIn(lineNoFooter)) {
                        ctx.putAll(MetadataCurator.extractContextFromMarker(lineNoFooter))
                    }
                    continue
                }
                currentLines.add(lineNoFooter)
            }
        }
        flushCurrent()

        // Fallback for unnumbered question lines
        if (results.isEmpty()) {
            for (rawLine in lines) {
                val line = TextSanitizer.normalizeQuotesAndChars(rawLine).trim()
                if (line.length < 8) continue
                val (isDiv, divText) = TextSanitizer.isPureDivider(line)
                if (isDiv || STANDALONE_OR_RE.matches(line)) {
                    ctx.putAll(MetadataCurator.extractContextFromMarker(divText ?: line))
                    dropped++
                    continue
                }
                val noFooter = TextSanitizer.stripAttachedFooters(line)
                if (noFooter.isEmpty() || HEADER_REGEX.containsMatchIn(noFooter)) {
                    dropped++
                    continue
                }
                val cleaned = TextSanitizer.cleanQuestionText(noFooter)
                if (cleaned.endsWith("?") || QUESTION_STEMS.containsMatchIn(cleaned) || (cleaned.length >= 20 && !cleaned.endsWith(":"))) {
                    val (items, nextCtx, dCnt) = finalizeBlock(
                        line, ctx, sources, filename, defaultSubject, defaultTopic, defaultClass, counter
                    )
                    results.addAll(items)
                    counter += items.size
                    dropped += dCnt
                    ctx.putAll(nextCtx)
                }
            }
        }

        val seen = HashSet<String>()
        val unique = results.filter { it.normalizedText.isNotEmpty() && seen.add(it.normalizedText) }
        return ParseResult(unique, dropped)
    }

    private fun finalizeBlock(
        rawBlock: String,
        contextState: MutableMap<String, String>,
        sources: List<String>,
        filename: String,
        defaultSubject: String,
        defaultTopic: String,
        defaultClass: String,
        startId: Int
    ): Triple<List<ParsedQuestionDraft>, Map<String, String>, Int> {
        var dropped = 0
        val normalized = TextSanitizer.normalizeQuotesAndChars(rawBlock)
        val text = TextSanitizer.stripAttachedFooters(normalized)
        if (text != normalized.trim()) {
            val fCtx = MetadataCurator.extractContextFromMarker(rawBlock)
            fCtx["class_level"]?.let { contextState["class_level"] = it }
            fCtx["subject"]?.let { contextState["subject"] = it }
        }

        val (isDiv, divText) = TextSanitizer.isPureDivider(text)
        if (isDiv) {
            return Triple(emptyList(), MetadataCurator.extractContextFromMarker(divText ?: text), 1)
        }

        val (bodyNoMarker, trailingMarker) = TextSanitizer.stripTrailingMarkers(text)
        val nextCtx = if (trailingMarker != null) MetadataCurator.extractContextFromMarker(trailingMarker) else emptyMap()
        if (bodyNoMarker.isBlank() || TextSanitizer.isPureDivider(bodyNoMarker).first) {
            return Triple(emptyList(), nextCtx, 1)
        }

        val bodyNoOr = TextSanitizer.stripTrailingOr(bodyNoMarker)
        val parts = TextSanitizer.splitOrQuestions(bodyNoOr)
        val drafts = mutableListOf<ParsedQuestionDraft>()
        var idx = startId

        for (part in parts) {
            val (partNoMarks, explicitMarks) = TextSanitizer.extractTrailingMarks(part)
            val cleaned = TextSanitizer.cleanQuestionText(partNoMarks)
            if (cleaned.isBlank()) {
                dropped++
                continue
            }
            val norm = TextSanitizer.normalizeQuestionText(cleaned)
            if (norm.isBlank()) {
                dropped++
                continue
            }
            val meta = MetadataCurator.inferQuestionMetadata(
                cleanedText = cleaned,
                sources = sources,
                existingSubject = defaultSubject,
                existingTopic = defaultTopic,
                existingClass = defaultClass,
                contextState = contextState,
                explicitMarks = explicitMarks
            )
            drafts.add(
                ParsedQuestionDraft(
                    tempId = idx++,
                    questionText = cleaned,
                    normalizedText = norm,
                    classLevel = meta.classLevel,
                    subject = meta.subject,
                    topic = meta.topic,
                    questionType = meta.questionType,
                    difficulty = meta.difficulty,
                    defaultMarks = meta.defaultMarks,
                    needsReview = meta.needsReview,
                    reviewReason = meta.reviewReason,
                    sourceFilename = filename.ifBlank { "Uploaded File" },
                    include = true
                )
            )
        }
        return Triple(drafts, nextCtx, dropped)
    }

    private fun extractDocumentXml(inputStream: InputStream): ByteArray? {
        ZipInputStream(inputStream).use { zip ->
            var entry = zip.nextEntry
            while (entry != null) {
                if (entry.name.equals("word/document.xml", ignoreCase = true)) {
                    return zip.readBytes()
                }
                zip.closeEntry()
                entry = zip.nextEntry
            }
        }
        return null
    }
}
