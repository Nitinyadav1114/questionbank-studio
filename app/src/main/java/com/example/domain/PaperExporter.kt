package com.example.domain

import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import com.example.data.model.CartItem
import com.example.data.model.ExamDetailQuestion
import com.example.data.model.ExamSummary
import com.example.data.model.LibraryBackupPayload
import com.example.data.model.PaperHeaderConfig
import com.example.data.model.SubmissionWithAnswers
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

object PaperExporter {

    private val json = Json { prettyPrint = true; encodeDefaults = true }

    fun generatePdf(
        context: Context,
        items: List<CartItem>,
        header: PaperHeaderConfig,
        useTemplate: Boolean
    ): File {
        val pageWidth = if (useTemplate) 595 else 612   // A4 vs Letter (points)
        val pageHeight = if (useTemplate) 842 else 792
        val margin = if (useTemplate) 42f else 64f
        val contentWidth = pageWidth - margin * 2

        val pdf = PdfDocument()
        val typeface = if (useTemplate) Typeface.SERIF else Typeface.SANS_SERIF
        val boldTypeface = Typeface.create(typeface, Typeface.BOLD)
        val italicTypeface = Typeface.create(typeface, Typeface.ITALIC)

        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#801828")
            style = Paint.Style.STROKE
            strokeWidth = 1.6f
        }
        val innerBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#801828")
            style = Paint.Style.STROKE
            strokeWidth = 0.7f
        }
        val watermarkPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(20, 128, 24, 40)
            textSize = 46f
            textAlign = Paint.Align.CENTER
            this.typeface = boldTypeface
        }
        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#1E293B")
            textSize = 17f
            textAlign = Paint.Align.CENTER
            this.typeface = boldTypeface
        }
        val subtitlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#334155")
            textSize = 12.5f
            textAlign = Paint.Align.CENTER
            this.typeface = boldTypeface
        }
        val metaPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#475569")
            textSize = 10.5f
            this.typeface = boldTypeface
        }
        val instrPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#475569")
            textSize = 9.5f
            this.typeface = italicTypeface
        }
        val sectionPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#801828")
            textSize = 12f
            this.typeface = boldTypeface
        }
        val bodyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#0F172A")
            textSize = 11f
            this.typeface = typeface
        }
        val marksPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#64748B")
            textSize = 10f
            textAlign = Paint.Align.RIGHT
            this.typeface = boldTypeface
        }
        val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#CBD5E1")
            strokeWidth = 1f
        }
        val footerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#94A3B8")
            textSize = 8.5f
            textAlign = Paint.Align.CENTER
            this.typeface = typeface
        }

        var pageNum = 1
        lateinit var currentPage: PdfDocument.Page
        lateinit var canvas: Canvas
        var y = margin + 12f

        fun startPage() {
            val info = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create()
            currentPage = pdf.startPage(info)
            canvas = currentPage.canvas
            canvas.drawColor(Color.WHITE)

            if (useTemplate) {
                canvas.drawRect(22f, 22f, pageWidth - 22f, pageHeight - 22f, borderPaint)
                canvas.drawRect(26f, 26f, pageWidth - 26f, pageHeight - 26f, innerBorderPaint)
                canvas.save()
                canvas.rotate(-35f, pageWidth / 2f, pageHeight / 2f)
                canvas.drawText(header.instituteName.ifBlank { "The Squire's Way" }, pageWidth / 2f, pageHeight / 2f, watermarkPaint)
                canvas.restore()
            }
            y = margin + 12f
        }

        fun finishPage() {
            canvas.drawText("Page $pageNum", pageWidth / 2f, pageHeight - (margin * 0.45f), footerPaint)
            pdf.finishPage(currentPage)
            pageNum++
        }

        fun ensureSpace(needed: Float) {
            if (y + needed > pageHeight - margin - 14f) {
                finishPage()
                startPage()
            }
        }

        startPage()

        if (header.showHeader) {
            val inst = header.instituteName.ifBlank { "The Squire's Way" }
            canvas.drawText(inst.uppercase(Locale.getDefault()), pageWidth / 2f, y, titlePaint)
            y += 20f

            if (header.examTitle.isNotBlank()) {
                canvas.drawText(header.examTitle, pageWidth / 2f, y, subtitlePaint)
                y += 17f
            }
            if (header.classSubject.isNotBlank()) {
                canvas.drawText(header.classSubject, pageWidth / 2f, y, subtitlePaint)
                y += 16f
            }

            val totalAutoMarks = items.filter { it.itemType != "section" }.sumOf { it.marks ?: 0.0 }
            val resolvedMaxMarks = header.maxMarks ?: if (totalAutoMarks > 0) totalAutoMarks else null
            val leftMeta = if (header.timeAllowed.isNotBlank()) "Time Allowed: ${header.timeAllowed}" else ""
            val rightMeta = resolvedMaxMarks?.let { "Max Marks: ${formatMarks(it)}" } ?: ""

            if (leftMeta.isNotEmpty() || rightMeta.isNotEmpty()) {
                y += 4f
                if (leftMeta.isNotEmpty()) canvas.drawText(leftMeta, margin, y, metaPaint)
                if (rightMeta.isNotEmpty()) {
                    metaPaint.textAlign = Paint.Align.RIGHT
                    canvas.drawText(rightMeta, pageWidth - margin, y, metaPaint)
                    metaPaint.textAlign = Paint.Align.LEFT
                }
                y += 10f
            }

            canvas.drawLine(margin, y, pageWidth - margin, y, dividerPaint)
            y += 14f

            if (header.instructions.isNotBlank()) {
                for (instrLine in header.instructions.lines()) {
                    val wrapped = wrapText(instrLine.trim(), instrPaint, contentWidth)
                    for (line in wrapped) {
                        ensureSpace(14f)
                        canvas.drawText(line, margin, y, instrPaint)
                        y += 13f
                    }
                }
                y += 6f
                canvas.drawLine(margin, y, pageWidth - margin, y, dividerPaint)
                y += 16f
            }
        }

        var questionIndex = 1
        for (item in items) {
            if (item.itemType == "section") {
                ensureSpace(28f)
                y += 6f
                canvas.drawText(item.sectionTitle.ifBlank { "Section" }, margin, y, sectionPaint)
                y += 5f
                canvas.drawLine(margin, y, pageWidth - margin, y, dividerPaint)
                y += 15f
            } else {
                val marksText = item.marks?.let { "[${formatMarks(it)}]" } ?: ""
                val textWidth = if (marksText.isNotEmpty()) contentWidth - 52f else contentWidth
                val prefix = "Q$questionIndex. "
                val wrapped = wrapText(prefix + item.questionText, bodyPaint, textWidth)
                val blockHeight = wrapped.size * 15f + 10f
                ensureSpace(blockHeight)

                wrapped.forEachIndexed { idx, line ->
                    canvas.drawText(line, margin, y, bodyPaint)
                    if (idx == 0 && marksText.isNotEmpty()) {
                        canvas.drawText(marksText, pageWidth - margin, y, marksPaint)
                    }
                    y += 15f
                }
                y += 8f
                questionIndex++
            }
        }

        finishPage()

        val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
        val safeTitle = header.examTitle.ifBlank { "Question_Paper" }
            .replace(Regex("""[^a-zA-Z0-9_-]"""), "_")
            .take(40)
        val outFile = File(exportDir, "${safeTitle}.pdf")
        FileOutputStream(outFile).use { pdf.writeTo(it) }
        pdf.close()
        return outFile
    }

    fun generateDocx(
        context: Context,
        items: List<CartItem>,
        header: PaperHeaderConfig,
        useTemplate: Boolean
    ): File {
        val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
        val safeTitle = header.examTitle.ifBlank { "Question_Paper" }
            .replace(Regex("""[^a-zA-Z0-9_-]"""), "_")
            .take(40)
        val outFile = File(exportDir, "${safeTitle}.docx")

        val bodyXml = StringBuilder()

        if (header.showHeader) {
            bodyXml.append(docxParagraph(header.instituteName.ifBlank { "The Squire's Way" }.uppercase(Locale.getDefault()), bold = true, fontSizeHalfPts = 32, center = true))
            if (header.examTitle.isNotBlank()) {
                bodyXml.append(docxParagraph(header.examTitle, bold = true, fontSizeHalfPts = 26, center = true))
            }
            if (header.classSubject.isNotBlank()) {
                bodyXml.append(docxParagraph(header.classSubject, bold = true, fontSizeHalfPts = 24, center = true))
            }
            val totalAuto = items.filter { it.itemType != "section" }.sumOf { it.marks ?: 0.0 }
            val maxMarks = header.maxMarks ?: if (totalAuto > 0) totalAuto else null
            val metaLine = buildList {
                if (header.timeAllowed.isNotBlank()) add("Time Allowed: ${header.timeAllowed}")
                if (maxMarks != null) add("Max Marks: ${formatMarks(maxMarks)}")
            }.joinToString("     |     ")
            if (metaLine.isNotEmpty()) {
                bodyXml.append(docxParagraph(metaLine, bold = true, fontSizeHalfPts = 22, center = true))
            }
            if (header.instructions.isNotBlank()) {
                bodyXml.append(docxParagraph("General Instructions:", bold = true, fontSizeHalfPts = 20, center = false))
                header.instructions.lines().filter { it.isNotBlank() }.forEach { line ->
                    bodyXml.append(docxParagraph(line.trim(), italic = true, fontSizeHalfPts = 20, center = false))
                }
            }
            bodyXml.append(docxParagraph("────────────────────────────────────────────────────────", fontSizeHalfPts = 18, center = true))
        }

        var qNum = 1
        for (item in items) {
            if (item.itemType == "section") {
                bodyXml.append(docxParagraph(item.sectionTitle.ifBlank { "Section" }, bold = true, fontSizeHalfPts = 24, center = false, colorHex = "801828"))
            } else {
                val marksSuffix = item.marks?.let { "   [${formatMarks(it)} Marks]" } ?: ""
                bodyXml.append(docxParagraph("Q$qNum. ${item.questionText}$marksSuffix", fontSizeHalfPts = 22, center = false))
                qNum++
            }
        }

        val pgW = if (useTemplate) 11906 else 12240 // A4 vs Letter twips
        val pgH = if (useTemplate) 16838 else 15840
        val marginTwips = if (useTemplate) 720 else 1440
        val borderXml = if (useTemplate) {
            """<w:pgBorders w:offsetFrom="page">
                <w:top w:val="double" w:sz="6" w:space="24" w:color="801828"/>
                <w:left w:val="double" w:sz="6" w:space="24" w:color="801828"/>
                <w:bottom w:val="double" w:sz="6" w:space="24" w:color="801828"/>
                <w:right w:val="double" w:sz="6" w:space="24" w:color="801828"/>
            </w:pgBorders>"""
        } else ""

        val documentXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    $bodyXml
    <w:sectPr>
      <w:pgSz w:w="$pgW" w:h="$pgH"/>
      <w:pgMar w:top="$marginTwips" w:right="$marginTwips" w:bottom="$marginTwips" w:left="$marginTwips"/>
      $borderXml
    </w:sectPr>
  </w:body>
</w:document>"""

        val contentTypesXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"""

        val relsXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

        ZipOutputStream(FileOutputStream(outFile)).use { zip ->
            zip.putNextEntry(ZipEntry("[Content_Types].xml"))
            zip.write(contentTypesXml.toByteArray(Charsets.UTF_8))
            zip.closeEntry()

            zip.putNextEntry(ZipEntry("_rels/.rels"))
            zip.write(relsXml.toByteArray(Charsets.UTF_8))
            zip.closeEntry()

            zip.putNextEntry(ZipEntry("word/document.xml"))
            zip.write(documentXml.toByteArray(Charsets.UTF_8))
            zip.closeEntry()
        }
        return outFile
    }

    fun generateMarksheetCsv(
        context: Context,
        exam: ExamSummary,
        questions: List<ExamDetailQuestion>,
        submissions: List<SubmissionWithAnswers>
    ): File {
        val sb = StringBuilder()
        val headers = mutableListOf(
            "Exam Code", "Exam Title", "Roll Number", "Student Name", "Section",
            "Status", "Score Awarded", "Max Marks", "Percentage (%)", "Time Taken (min)"
        )
        questions.forEachIndexed { idx, q ->
            headers.add("Q${idx + 1} (/${formatMarks(q.marks)})")
        }
        headers.add("Overall Feedback")
        sb.appendLine(headers.joinToString(",") { csvEscape(it) })

        for (sub in submissions) {
            val pct = if (sub.totalScore != null && exam.totalMarks > 0) {
                String.format(Locale.US, "%.1f", (sub.totalScore / exam.totalMarks) * 100.0)
            } else ""
            val mins = String.format(Locale.US, "%.1f", sub.timeTakenSeconds / 60.0)
            val answerMap = sub.answers.associateBy { it.examQuestionId }

            val row = mutableListOf(
                exam.examCode,
                exam.title,
                sub.rollNumber,
                sub.studentName,
                sub.section,
                sub.status,
                sub.totalScore?.let { formatMarks(it) } ?: "",
                formatMarks(exam.totalMarks),
                pct,
                mins
            )
            questions.forEach { q ->
                row.add(answerMap[q.id]?.marksAwarded?.let { formatMarks(it) } ?: "")
            }
            row.add(sub.overallFeedback)
            sb.appendLine(row.joinToString(",") { csvEscape(it) })
        }

        val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
        val safeCode = exam.examCode.replace(Regex("""[^a-zA-Z0-9_-]"""), "_")
        val file = File(exportDir, "${safeCode}_marksheet.csv")
        file.writeText("\uFEFF" + sb.toString(), Charsets.UTF_8)
        return file
    }

    fun generateLibraryBackupJson(context: Context, payload: LibraryBackupPayload): File {
        val backupDir = File(context.filesDir, "backups").apply { mkdirs() }
        val ts = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val file = File(backupDir, "squire_way_backup_$ts.json")
        file.writeText(json.encodeToString(payload), Charsets.UTF_8)
        return file
    }

    fun shareFile(context: Context, file: File, mimeType: String, chooserTitle: String) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, file.name)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(intent, chooserTitle).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(chooser)
    }

    private fun docxParagraph(
        text: String,
        bold: Boolean = false,
        italic: Boolean = false,
        fontSizeHalfPts: Int = 22,
        center: Boolean = false,
        colorHex: String? = null
    ): String {
        val escaped = text
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
        val jc = if (center) """<w:jc w:val="center"/>""" else ""
        val b = if (bold) "<w:b/>" else ""
        val i = if (italic) "<w:i/>" else ""
        val color = if (colorHex != null) """<w:color w:val="$colorHex"/>""" else ""
        return """<w:p><w:pPr>$jc<w:spacing w:after="120"/></w:pPr><w:r><w:rPr>$b$i$color<w:sz w:val="$fontSizeHalfPts"/></w:rPr><w:t xml:space="preserve">$escaped</w:t></w:r></w:p>"""
    }

    private fun wrapText(text: String, paint: Paint, maxWidth: Float): List<String> {
        if (text.isBlank()) return listOf("")
        val words = text.split(Regex("""\s+"""))
        val lines = mutableListOf<String>()
        var current = StringBuilder()
        for (word in words) {
            val candidate = if (current.isEmpty()) word else "$current $word"
            if (paint.measureText(candidate) <= maxWidth) {
                if (current.isNotEmpty()) current.append(' ')
                current.append(word)
            } else {
                if (current.isNotEmpty()) {
                    lines.add(current.toString())
                    current = StringBuilder(word)
                } else {
                    lines.add(word)
                }
            }
        }
        if (current.isNotEmpty()) lines.add(current.toString())
        return lines
    }

    private fun csvEscape(raw: String): String {
        val safe = if (raw.isNotEmpty() && raw[0] in charArrayOf('=', '+', '-', '@', '\t', '\r')) "'$raw" else raw
        return if (safe.contains(',') || safe.contains('"') || safe.contains('\n')) {
            "\"${safe.replace("\"", "\"\"")}\""
        } else safe
    }

    fun formatMarks(marks: Double): String {
        return if (marks % 1.0 == 0.0) marks.toInt().toString() else String.format(Locale.US, "%.1f", marks)
    }
}
