package com.example.data.repository

import android.content.Context
import com.example.data.local.AuditLogDao
import com.example.data.local.AuditLogEntity
import com.example.data.local.ExamDao
import com.example.data.local.ExamEntity
import com.example.data.local.ExamQuestionEntity
import com.example.data.local.QuestionDao
import com.example.data.local.QuestionEntity
import com.example.data.local.SubmissionAnswerEntity
import com.example.data.local.SubmissionEntity
import com.example.data.model.AutoPickConfig
import com.example.data.model.BackupQuestionRecord
import com.example.data.model.CartItem
import com.example.data.model.CurationReport
import com.example.data.model.DuplicateGroup
import com.example.data.model.ExamClassStats
import com.example.data.model.ExamDetailQuestion
import com.example.data.model.ExamSummary
import com.example.data.model.GradedAnswerDetail
import com.example.data.model.LibraryBackupPayload
import com.example.data.model.ParsedQuestionDraft
import com.example.data.model.QuestionItem
import com.example.data.model.SubmissionWithAnswers
import com.example.domain.DocumentParser
import com.example.domain.MetadataCurator
import com.example.domain.TextSanitizer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToInt
import kotlin.random.Random

class SquireWayRepository(
    private val context: Context,
    private val questionDao: QuestionDao,
    private val examDao: ExamDao,
    private val auditLogDao: AuditLogDao
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    val questionsFlow: Flow<List<QuestionItem>> = questionDao.observeAllQuestions().map { list ->
        list.map { it.toDomain() }
    }

    val examsFlow: Flow<List<ExamSummary>> = combine(
        examDao.observeAllExams(),
        examDao.observeAllExamQuestions(),
        examDao.observeAllSubmissions()
    ) { exams, examQuestions, submissions ->
        val qCountByExam = examQuestions.groupingBy { it.examId }.eachCount()
        val subsByExam = submissions.groupBy { it.examId }
        exams.map { e ->
            val subs = subsByExam[e.id].orEmpty()
            val pending = subs.count { it.status != "graded" }
            ExamSummary(
                id = e.id,
                examCode = e.examCode,
                title = e.title,
                subject = e.subject,
                classLevel = e.classLevel,
                instituteName = e.instituteName,
                durationMinutes = e.durationMinutes,
                deadlineMillis = e.deadlineMillis,
                instructions = e.instructions,
                totalMarks = e.totalMarks,
                status = e.status,
                createdAt = e.createdAt,
                questionsCount = qCountByExam[e.id] ?: 0,
                submissionsCount = subs.size,
                pendingGradingCount = pending
            )
        }
    }

    val auditLogsFlow: Flow<List<AuditLogEntity>> = auditLogDao.observeRecentLogs()

    suspend fun seedBundledSampleIfEmpty(actorName: String = "System") = withContext(Dispatchers.IO) {
        if (questionDao.countQuestions() > 0) return@withContext
        runCatching {
            val sampleName = "Physics_Paper_2022.docx"
            val bytes = context.assets.open("samples/$sampleName").use { it.readBytes() }
            val parsed = DocumentParser.parseFile(sampleName, bytes, defaultSubject = "Physics", defaultClass = "Class 12")
            if (parsed.drafts.isNotEmpty()) {
                confirmImportDrafts(parsed.drafts, actorName, "admin")
            }
        }
    }

    suspend fun parseBundledSample(sampleFilename: String): DocumentParser.ParseResult = withContext(Dispatchers.IO) {
        val bytes = context.assets.open("samples/$sampleFilename").use { it.readBytes() }
        val result = DocumentParser.parseFile(sampleFilename, bytes, defaultSubject = "Physics", defaultClass = "Class 12")
        annotateDuplicates(result)
    }

    suspend fun parseUploadedBytes(
        filename: String,
        bytes: ByteArray,
        defaultSubject: String,
        defaultTopic: String,
        defaultClass: String
    ): DocumentParser.ParseResult = withContext(Dispatchers.IO) {
        val result = DocumentParser.parseFile(filename, bytes, defaultSubject, defaultTopic, defaultClass)
        annotateDuplicates(result)
    }

    suspend fun parsePastedQuestions(
        rawText: String,
        sourceName: String,
        defaultSubject: String,
        defaultTopic: String,
        defaultClass: String
    ): DocumentParser.ParseResult = withContext(Dispatchers.IO) {
        val result = DocumentParser.extractFromLines(
            lines = rawText.lines(),
            filename = sourceName.ifBlank { "Pasted Paper" },
            defaultSubject = defaultSubject,
            defaultTopic = defaultTopic,
            defaultClass = defaultClass
        )
        annotateDuplicates(result)
    }

    private suspend fun annotateDuplicates(parsed: DocumentParser.ParseResult): DocumentParser.ParseResult {
        val existingByNorm = questionDao.getAllQuestionsOnce().associateBy { it.normalizedText }
        val seenInBatch = HashSet<String>()
        val annotated = parsed.drafts.map { draft ->
            val existing = existingByNorm[draft.normalizedText]
            val isDup = existing != null || !seenInBatch.add(draft.normalizedText)
            draft.copy(
                isDuplicate = isDup,
                existingFrequency = existing?.frequency ?: if (isDup) 1 else 0
            )
        }
        return parsed.copy(drafts = annotated)
    }

    suspend fun upsertQuestion(
        questionText: String,
        classLevel: String,
        subject: String,
        topic: String,
        questionType: String,
        difficulty: String,
        defaultMarks: Double?,
        source: String,
        needsReview: Boolean,
        reviewReason: String,
        actorName: String,
        actorRole: String
    ): Pair<Long, Boolean> = withContext(Dispatchers.IO) {
        val cleaned = TextSanitizer.cleanQuestionText(questionText)
        val norm = TextSanitizer.normalizeQuestionText(cleaned)
        require(cleaned.isNotBlank() && norm.isNotBlank()) { "Question text cannot be empty." }

        val src = source.ifBlank { "Manual Entry" }
        val inferred = MetadataCurator.inferQuestionMetadata(
            cleanedText = cleaned,
            sources = listOf(src),
            existingSubject = subject,
            existingTopic = topic,
            existingClass = classLevel,
            explicitMarks = defaultMarks
        )

        val existing = questionDao.getByNormalizedText(norm)
        val now = System.currentTimeMillis()
        if (existing != null) {
            val sources = decodeSources(existing.sourcesJson).toMutableList()
            if (src !in sources) sources.add(src)
            val updated = existing.copy(
                frequency = existing.frequency + 1,
                sourcesJson = encodeSources(sources),
                classLevel = existing.classLevel.ifBlank { inferred.classLevel },
                subject = existing.subject.ifBlank { inferred.subject },
                topic = existing.topic.ifBlank { inferred.topic },
                questionType = existing.questionType.ifBlank { inferred.questionType },
                difficulty = existing.difficulty.ifBlank { inferred.difficulty },
                defaultMarks = existing.defaultMarks ?: defaultMarks ?: inferred.defaultMarks,
                updatedByName = actorName,
                updatedAt = now
            )
            questionDao.update(updated)
            recordAudit(actorName, actorRole, "question", "question.merge", "Merged duplicate Q#${existing.id} (now x${updated.frequency})")
            existing.id to true
        } else {
            val entity = QuestionEntity(
                questionText = cleaned,
                normalizedText = norm,
                classLevel = classLevel.ifBlank { inferred.classLevel },
                subject = subject.ifBlank { inferred.subject },
                topic = topic.ifBlank { inferred.topic },
                questionType = questionType.ifBlank { inferred.questionType },
                difficulty = difficulty.ifBlank { inferred.difficulty },
                defaultMarks = defaultMarks ?: inferred.defaultMarks,
                needsReview = needsReview,
                reviewReason = reviewReason,
                frequency = 1,
                sourcesJson = encodeSources(listOf(src)),
                updatedByName = actorName,
                createdAt = now,
                updatedAt = now
            )
            val id = questionDao.insert(entity)
            recordAudit(actorName, actorRole, "question", "question.create", "Added Q#$id: ${cleaned.take(60)}")
            id to false
        }
    }

    suspend fun confirmImportDrafts(
        drafts: List<ParsedQuestionDraft>,
        actorName: String,
        actorRole: String
    ): Pair<Int, Int> = withContext(Dispatchers.IO) {
        var newCount = 0
        var mergedCount = 0
        for (draft in drafts) {
            if (!draft.include) continue
            val cleaned = TextSanitizer.cleanQuestionText(draft.questionText)
            val norm = TextSanitizer.normalizeQuestionText(cleaned)
            if (cleaned.isBlank() || norm.isBlank()) continue
            val existing = questionDao.getByNormalizedText(norm)
            val now = System.currentTimeMillis()
            if (existing != null) {
                val sources = decodeSources(existing.sourcesJson).toMutableList()
                if (draft.sourceFilename.isNotBlank() && draft.sourceFilename !in sources) {
                    sources.add(draft.sourceFilename)
                }
                questionDao.update(
                    existing.copy(
                        frequency = existing.frequency + 1,
                        sourcesJson = encodeSources(sources),
                        classLevel = existing.classLevel.ifBlank { draft.classLevel },
                        subject = existing.subject.ifBlank { draft.subject },
                        topic = existing.topic.ifBlank { draft.topic },
                        defaultMarks = existing.defaultMarks ?: draft.defaultMarks,
                        updatedByName = actorName,
                        updatedAt = now
                    )
                )
                mergedCount++
            } else {
                questionDao.insert(
                    QuestionEntity(
                        questionText = cleaned,
                        normalizedText = norm,
                        classLevel = draft.classLevel,
                        subject = draft.subject,
                        topic = draft.topic,
                        questionType = draft.questionType.ifBlank { "Short Answer" },
                        difficulty = draft.difficulty.ifBlank { "Medium" },
                        defaultMarks = draft.defaultMarks,
                        needsReview = draft.needsReview,
                        reviewReason = draft.reviewReason,
                        frequency = 1,
                        sourcesJson = encodeSources(listOf(draft.sourceFilename)),
                        updatedByName = actorName,
                        createdAt = now,
                        updatedAt = now
                    )
                )
                newCount++
            }
        }
        recordAudit(
            actorName,
            actorRole,
            "question",
            "question.import",
            "Imported $newCount new question(s), merged $mergedCount duplicate(s)"
        )
        newCount to mergedCount
    }

    suspend fun updateQuestion(
        id: Long,
        questionText: String,
        classLevel: String,
        subject: String,
        topic: String,
        questionType: String,
        difficulty: String,
        defaultMarks: Double?,
        needsReview: Boolean,
        reviewReason: String,
        actorName: String,
        actorRole: String
    ) = withContext(Dispatchers.IO) {
        val existing = questionDao.getById(id) ?: return@withContext
        val cleaned = TextSanitizer.cleanQuestionText(questionText)
        val norm = TextSanitizer.normalizeQuestionText(cleaned)
        require(cleaned.isNotBlank() && norm.isNotBlank()) { "Question text cannot be empty." }

        val collision = questionDao.getByNormalizedText(norm)
        if (collision != null && collision.id != id) {
            throw IllegalArgumentException("Another question with identical text already exists (#${collision.id}).")
        }

        val wasApproved = existing.needsReview && !needsReview
        questionDao.update(
            existing.copy(
                questionText = cleaned,
                normalizedText = norm,
                classLevel = classLevel.trim(),
                subject = subject.trim(),
                topic = topic.trim(),
                questionType = questionType.trim().ifBlank { "Short Answer" },
                difficulty = difficulty.trim().ifBlank { "Medium" },
                defaultMarks = defaultMarks,
                needsReview = needsReview,
                reviewReason = if (needsReview) reviewReason.trim() else "",
                updatedByName = actorName,
                approvedByName = if (wasApproved) actorName else existing.approvedByName,
                updatedAt = System.currentTimeMillis()
            )
        )
        val action = if (wasApproved) "question.approve" else "question.update"
        val verb = if (wasApproved) "Approved" else "Updated"
        recordAudit(actorName, actorRole, "question", action, "$verb Q#$id: ${cleaned.take(60)}")
    }

    suspend fun approveQuestion(id: Long, actorName: String, actorRole: String) = withContext(Dispatchers.IO) {
        val existing = questionDao.getById(id) ?: return@withContext
        questionDao.update(
            existing.copy(
                needsReview = false,
                reviewReason = "",
                approvedByName = actorName,
                updatedByName = actorName,
                updatedAt = System.currentTimeMillis()
            )
        )
        recordAudit(actorName, actorRole, "question", "question.approve", "Approved Q#$id")
    }

    suspend fun deleteQuestion(id: Long, actorName: String, actorRole: String) = withContext(Dispatchers.IO) {
        val existing = questionDao.getById(id) ?: return@withContext
        questionDao.deleteById(id)
        recordAudit(actorName, actorRole, "question", "question.delete", "Deleted Q#$id: ${existing.questionText.take(55)}")
    }

    suspend fun findPotentialDuplicates(threshold: Double = 0.76): List<DuplicateGroup> = withContext(Dispatchers.IO) {
        val all = questionDao.getAllQuestionsOnce().map { it.toDomain() }
        val visited = HashSet<Long>()
        val groups = mutableListOf<DuplicateGroup>()

        for (i in all.indices) {
            val base = all[i]
            if (base.id in visited) continue
            val cluster = mutableListOf<QuestionItem>()
            var bestSim = 0.0
            for (j in (i + 1) until all.size) {
                val cand = all[j]
                if (cand.id in visited) continue
                val sim = TextSanitizer.computeTextSimilarity(base.normalizedText, cand.normalizedText)
                if (sim >= threshold) {
                    cluster.add(cand)
                    if (sim > bestSim) bestSim = sim
                }
            }
            if (cluster.isNotEmpty()) {
                val members = (listOf(base) + cluster).sortedByDescending { it.frequency }
                val primary = members.first()
                val dups = members.drop(1)
                visited.add(primary.id)
                dups.forEach { visited.add(it.id) }
                groups.add(DuplicateGroup(primary, dups, bestSim))
            }
            if (groups.size >= 30) break
        }
        groups.sortedByDescending { it.maxSimilarity }
    }

    suspend fun mergeQuestions(
        targetId: Long,
        sourceIds: List<Long>,
        actorName: String,
        actorRole: String
    ) = withContext(Dispatchers.IO) {
        val target = questionDao.getById(targetId) ?: return@withContext
        val sources = decodeSources(target.sourcesJson).toMutableList()
        var totalFreq = target.frequency
        var cls = target.classLevel
        var subj = target.subject
        var topic = target.topic
        var marks = target.defaultMarks

        val validLoseIds = mutableListOf<Long>()
        for (sid in sourceIds) {
            if (sid == targetId) continue
            val srcEntity = questionDao.getById(sid) ?: continue
            totalFreq += srcEntity.frequency
            decodeSources(srcEntity.sourcesJson).forEach { s ->
                if (s.isNotBlank() && s !in sources) sources.add(s)
            }
            if (cls.isBlank()) cls = srcEntity.classLevel
            if (subj.isBlank()) subj = srcEntity.subject
            if (topic.isBlank()) topic = srcEntity.topic
            if (marks == null) marks = srcEntity.defaultMarks
            validLoseIds.add(sid)
        }
        if (validLoseIds.isEmpty()) return@withContext

        questionDao.deleteByIds(validLoseIds)
        questionDao.update(
            target.copy(
                frequency = totalFreq,
                sourcesJson = encodeSources(sources),
                classLevel = cls,
                subject = subj,
                topic = topic,
                defaultMarks = marks,
                updatedByName = actorName,
                updatedAt = System.currentTimeMillis()
            )
        )
        recordAudit(actorName, actorRole, "question", "question.merge", "Merged ${validLoseIds.size} near-duplicate(s) into Q#$targetId")
    }

    suspend fun curateLibrary(actorName: String, actorRole: String): CurationReport = withContext(Dispatchers.IO) {
        val all = questionDao.getAllQuestionsOnce()
        val totalBefore = all.size
        var dividersRemoved = 0
        var cleanedCount = 0
        val toDelete = mutableListOf<Long>()

        data class CuratedCandidate(val entity: QuestionEntity, val cleanedText: String, val normText: String)
        val grouped = linkedMapOf<String, MutableList<CuratedCandidate>>()

        for (row in all) {
            val noFooter = TextSanitizer.stripAttachedFooters(TextSanitizer.normalizeQuotesAndChars(row.questionText))
            if (TextSanitizer.isPureDivider(noFooter).first) {
                toDelete.add(row.id)
                dividersRemoved++
                continue
            }
            val (noMarker, _) = TextSanitizer.stripTrailingMarkers(noFooter)
            val (noMarks, explicitMarks) = TextSanitizer.extractTrailingMarks(TextSanitizer.stripTrailingOr(noMarker))
            val cleaned = TextSanitizer.cleanQuestionText(noMarks)
            val norm = TextSanitizer.normalizeQuestionText(cleaned)
            if (cleaned.isBlank() || norm.isBlank()) {
                toDelete.add(row.id)
                dividersRemoved++
                continue
            }
            if (cleaned != row.questionText) cleanedCount++
            val srcs = decodeSources(row.sourcesJson)
            val meta = MetadataCurator.inferQuestionMetadata(
                cleanedText = cleaned,
                sources = srcs,
                existingSubject = row.subject,
                existingTopic = row.topic,
                existingClass = row.classLevel,
                explicitMarks = explicitMarks ?: row.defaultMarks
            )
            val updated = row.copy(
                questionText = cleaned,
                normalizedText = norm,
                classLevel = row.classLevel.ifBlank { meta.classLevel },
                subject = row.subject.ifBlank { meta.subject },
                topic = row.topic.ifBlank { meta.topic },
                questionType = row.questionType.ifBlank { meta.questionType },
                difficulty = row.difficulty.ifBlank { meta.difficulty },
                defaultMarks = row.defaultMarks ?: meta.defaultMarks,
                needsReview = meta.needsReview,
                reviewReason = meta.reviewReason,
                updatedByName = actorName,
                updatedAt = System.currentTimeMillis()
            )
            grouped.getOrPut(norm) { mutableListOf() }.add(CuratedCandidate(updated, cleaned, norm))
        }

        var mergedDuplicates = 0
        val winners = mutableListOf<QuestionEntity>()
        for ((_, cluster) in grouped) {
            val sorted = cluster.sortedByDescending { it.entity.frequency }
            var winner = sorted.first().entity
            val sources = decodeSources(winner.sourcesJson).toMutableList()
            var totalFreq = winner.frequency
            for (loser in sorted.drop(1)) {
                totalFreq += loser.entity.frequency
                decodeSources(loser.entity.sourcesJson).forEach { if (it !in sources) sources.add(it) }
                toDelete.add(loser.entity.id)
                mergedDuplicates++
            }
            winner = winner.copy(frequency = totalFreq, sourcesJson = encodeSources(sources))
            winners.add(winner)
        }

        if (toDelete.isNotEmpty()) questionDao.deleteByIds(toDelete)
        winners.forEach { questionDao.update(it) }

        val needsReviewCount = winners.count { it.needsReview }
        recordAudit(
            actorName,
            actorRole,
            "curation",
            "library.curate",
            "Smart Curated library: $cleanedCount cleaned, $mergedDuplicates merged, $dividersRemoved noise removed"
        )
        CurationReport(
            totalBefore = totalBefore,
            totalAfter = winners.size,
            dividersRemoved = dividersRemoved,
            duplicatesMerged = mergedDuplicates,
            questionsCleaned = cleanedCount,
            needsReviewCount = needsReviewCount
        )
    }

    suspend fun autoPickQuestions(config: AutoPickConfig, excludeIds: Set<Long>): List<QuestionItem> = withContext(Dispatchers.IO) {
        val candidates = questionDao.getAllQuestionsOnce()
            .map { it.toDomain() }
            .filter { q ->
                (q.id !in excludeIds) &&
                    (config.classLevel.isBlank() || q.classLevel.equals(config.classLevel, ignoreCase = true)) &&
                    (config.subject.isBlank() || q.subject.equals(config.subject, ignoreCase = true)) &&
                    (config.questionType.isBlank() || q.questionType.equals(config.questionType, ignoreCase = true)) &&
                    (config.difficulty.isBlank() || q.difficulty.equals(config.difficulty, ignoreCase = true)) &&
                    (!config.excludeNeedsReview || !q.needsReview)
            }

        val ordered = if (config.preferMostRepeated) {
            candidates.sortedWith(compareByDescending<QuestionItem> { it.frequency }.thenByDescending { it.updatedAt })
        } else {
            candidates.shuffled()
        }

        val spreadList = if (config.spreadTopics && ordered.size > 1) {
            val buckets = ordered.groupBy { it.topic.ifBlank { "General" } }.values.map { it.toMutableList() }.toMutableList()
            val interleaved = mutableListOf<QuestionItem>()
            while (buckets.isNotEmpty()) {
                val iter = buckets.iterator()
                while (iter.hasNext()) {
                    val b = iter.next()
                    interleaved.add(b.removeAt(0))
                    if (b.isEmpty()) iter.remove()
                }
            }
            interleaved
        } else ordered

        val targetMarks = config.targetMarks
        val maxCount = config.count ?: 10
        if (targetMarks != null && targetMarks > 0.0) {
            val picked = mutableListOf<QuestionItem>()
            var acc = 0.0
            for (q in spreadList) {
                val m = q.defaultMarks ?: 2.0
                if (acc + m <= targetMarks + 0.01) {
                    picked.add(q)
                    acc += m
                }
                if (acc >= targetMarks - 0.01) break
            }
            picked
        } else {
            spreadList.take(maxCount)
        }
    }

    suspend fun buildBackupPayload(): LibraryBackupPayload = withContext(Dispatchers.IO) {
        val all = questionDao.getAllQuestionsOnce().map { it.toDomain() }
        val iso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date())
        LibraryBackupPayload(
            app = "Squire Way Question Bank",
            exportedAt = iso,
            totalQuestions = all.size,
            questions = all.map {
                BackupQuestionRecord(
                    questionText = it.questionText,
                    classLevel = it.classLevel,
                    subject = it.subject,
                    topic = it.topic,
                    questionType = it.questionType,
                    difficulty = it.difficulty,
                    defaultMarks = it.defaultMarks,
                    needsReview = it.needsReview,
                    reviewReason = it.reviewReason,
                    frequency = it.frequency,
                    sources = it.sources
                )
            }
        )
    }

    suspend fun restoreFromBackupJson(rawJson: String, actorName: String, actorRole: String): Pair<Int, Int> = withContext(Dispatchers.IO) {
        val payload = json.decodeFromString<LibraryBackupPayload>(rawJson)
        var added = 0
        var merged = 0
        for (rec in payload.questions) {
            if (rec.questionText.isBlank()) continue
            val (_, isMerged) = upsertQuestion(
                questionText = rec.questionText,
                classLevel = rec.classLevel,
                subject = rec.subject,
                topic = rec.topic,
                questionType = rec.questionType,
                difficulty = rec.difficulty,
                defaultMarks = rec.defaultMarks,
                source = rec.sources.firstOrNull() ?: "JSON Restore",
                needsReview = rec.needsReview,
                reviewReason = rec.reviewReason,
                actorName = actorName,
                actorRole = actorRole
            )
            if (isMerged) merged++ else added++
        }
        recordAudit(actorName, actorRole, "backup", "backup.restore", "Restored JSON backup: $added added, $merged merged")
        added to merged
    }

    // ==================== EXAMS & GRADING ====================

    suspend fun createExamFromCart(
        title: String,
        subject: String,
        classLevel: String,
        instituteName: String,
        durationMinutes: Int,
        deadlineMillis: Long,
        instructions: String,
        cartItems: List<CartItem>,
        customMarksMap: Map<Int, Double>,
        actorName: String,
        actorRole: String
    ): ExamSummary = withContext(Dispatchers.IO) {
        var activeSection = ""
        val qRows = mutableListOf<ExamQuestionEntity>()
        var qIdx = 0
        for (item in cartItems) {
            if (item.itemType == "section") {
                activeSection = item.sectionTitle.trim()
            } else {
                val marks = customMarksMap[qIdx] ?: item.marks ?: 5.0
                qRows.add(
                    ExamQuestionEntity(
                        examId = 0L,
                        sourceQuestionId = item.questionId,
                        questionText = item.questionText,
                        marks = marks,
                        questionOrder = qIdx + 1,
                        sectionTitle = activeSection
                    )
                )
                qIdx++
            }
        }
        require(qRows.isNotEmpty()) { "At least one question is required to publish an exam." }

        val totalMarks = qRows.sumOf { it.marks }
        val examCode = generateUniqueExamCode()
        val now = System.currentTimeMillis()
        val examId = examDao.insertExam(
            ExamEntity(
                examCode = examCode,
                title = title.trim(),
                subject = subject.trim(),
                classLevel = classLevel.trim(),
                instituteName = instituteName.trim().ifBlank { "The Squire's Way" },
                durationMinutes = durationMinutes.coerceIn(5, 1440),
                deadlineMillis = deadlineMillis,
                instructions = instructions.trim(),
                totalMarks = totalMarks,
                status = "active",
                createdAt = now
            )
        )
        examDao.insertExamQuestions(qRows.map { it.copy(examId = examId) })
        recordAudit(actorName, actorRole, "exam", "exam.create", "Published exam '$title' ($examCode, ${qRows.size} Qs, ${totalMarks.toInt()} marks)")

        ExamSummary(
            id = examId,
            examCode = examCode,
            title = title.trim(),
            subject = subject.trim(),
            classLevel = classLevel.trim(),
            instituteName = instituteName.trim().ifBlank { "The Squire's Way" },
            durationMinutes = durationMinutes,
            deadlineMillis = deadlineMillis,
            instructions = instructions.trim(),
            totalMarks = totalMarks,
            status = "active",
            createdAt = now,
            questionsCount = qRows.size,
            submissionsCount = 0,
            pendingGradingCount = 0
        )
    }

    suspend fun getExamQuestions(examId: Long): List<ExamDetailQuestion> = withContext(Dispatchers.IO) {
        examDao.getQuestionsForExam(examId).map {
            ExamDetailQuestion(
                id = it.id,
                sourceQuestionId = it.sourceQuestionId,
                questionText = it.questionText,
                marks = it.marks,
                questionOrder = it.questionOrder,
                sectionTitle = it.sectionTitle
            )
        }
    }

    suspend fun toggleExamStatus(examId: Long, actorName: String, actorRole: String) = withContext(Dispatchers.IO) {
        val exam = examDao.getExamById(examId) ?: return@withContext
        val newStatus = if (exam.status == "active") "closed" else "active"
        examDao.updateExam(exam.copy(status = newStatus))
        recordAudit(actorName, actorRole, "exam", "exam.status", "Marked exam ${exam.examCode} as $newStatus")
    }

    suspend fun extendExamDeadline(examId: Long, extraHours: Int, reopen: Boolean, actorName: String, actorRole: String) = withContext(Dispatchers.IO) {
        val exam = examDao.getExamById(examId) ?: return@withContext
        val base = maxOf(exam.deadlineMillis, System.currentTimeMillis())
        val updatedDeadline = base + extraHours * 3600_000L
        examDao.updateExam(
            exam.copy(
                deadlineMillis = updatedDeadline,
                status = if (reopen) "active" else exam.status
            )
        )
        recordAudit(actorName, actorRole, "exam", "exam.extend", "Extended deadline for ${exam.examCode} by ${extraHours}h")
    }

    suspend fun deleteExam(examId: Long, actorName: String, actorRole: String) = withContext(Dispatchers.IO) {
        val exam = examDao.getExamById(examId) ?: return@withContext
        examDao.deleteExamById(examId)
        recordAudit(actorName, actorRole, "exam", "exam.delete", "Deleted exam '${exam.title}' (${exam.examCode})")
    }

    suspend fun submitStudentExam(
        examId: Long,
        studentName: String,
        rollNumber: String,
        section: String,
        timeTakenSeconds: Int,
        answersByQuestionId: Map<Long, String>
    ): Long = withContext(Dispatchers.IO) {
        val exam = examDao.getExamById(examId) ?: throw IllegalArgumentException("Exam not found.")
        if (exam.status != "active") throw IllegalStateException("This exam is currently closed.")
        val cleanRoll = rollNumber.trim().uppercase(Locale.US)
        val duplicate = examDao.getSubmissionByExamAndRoll(examId, cleanRoll)
        if (duplicate != null) {
            throw IllegalStateException("Roll number $cleanRoll has already submitted this exam.")
        }

        val subId = examDao.insertSubmission(
            SubmissionEntity(
                examId = examId,
                studentName = studentName.trim(),
                rollNumber = cleanRoll,
                section = section.trim(),
                status = "submitted",
                timeTakenSeconds = timeTakenSeconds,
                submittedAt = System.currentTimeMillis()
            )
        )
        val examQuestions = examDao.getQuestionsForExam(examId)
        val answerEntities = examQuestions.map { q ->
            SubmissionAnswerEntity(
                submissionId = subId,
                examQuestionId = q.id,
                typedAnswer = answersByQuestionId[q.id]?.trim().orEmpty()
            )
        }
        examDao.insertSubmissionAnswers(answerEntities)
        recordAudit(studentName.trim(), "student", "exam", "submission.create", "Submitted ${exam.examCode} (Roll: $cleanRoll)")
        subId
    }

    suspend fun getSubmissionsWithAnswers(examId: Long): Pair<List<SubmissionWithAnswers>, ExamClassStats> = withContext(Dispatchers.IO) {
        val exam = examDao.getExamById(examId)
            ?: return@withContext emptyList<SubmissionWithAnswers>() to ExamClassStats(0, 0, 0, 0.0, 0, 0.0, 0)
        val questions = examDao.getQuestionsForExam(examId)
        val qMap = questions.associateBy { it.id }
        val subs = examDao.getSubmissionsForExamOnce(examId)

        val detailed = subs.map { s ->
            val ans = examDao.getAnswersForSubmission(s.id)
            val ansByQ = ans.associateBy { it.examQuestionId }
            val orderedAnswers = questions.map { q ->
                val a = ansByQ[q.id]
                GradedAnswerDetail(
                    answerId = a?.id ?: 0L,
                    examQuestionId = q.id,
                    questionOrder = q.questionOrder,
                    sectionTitle = q.sectionTitle,
                    questionText = q.questionText,
                    maxMarks = q.marks,
                    typedAnswer = a?.typedAnswer.orEmpty(),
                    marksAwarded = a?.marksAwarded,
                    teacherFeedback = a?.teacherFeedback.orEmpty()
                )
            }
            SubmissionWithAnswers(
                id = s.id,
                examId = s.examId,
                studentName = s.studentName,
                rollNumber = s.rollNumber,
                section = s.section,
                status = s.status,
                totalScore = s.totalScore,
                totalMarks = exam.totalMarks,
                overallFeedback = s.overallFeedback,
                timeTakenSeconds = s.timeTakenSeconds,
                submittedAt = s.submittedAt,
                gradedAt = s.gradedAt,
                answers = orderedAnswers
            )
        }

        val graded = detailed.filter { it.status == "graded" && it.totalScore != null }
        val avgScore = if (graded.isNotEmpty()) graded.map { it.totalScore!! }.average() else 0.0
        val avgPct = if (graded.isNotEmpty() && exam.totalMarks > 0) ((avgScore / exam.totalMarks) * 100.0).roundToInt() else 0
        val high = graded.maxOfOrNull { it.totalScore!! } ?: 0.0
        val passCount = graded.count { exam.totalMarks > 0 && (it.totalScore!! / exam.totalMarks) >= 0.40 }
        val passRate = if (graded.isNotEmpty()) ((passCount.toDouble() / graded.size) * 100.0).roundToInt() else 0

        val stats = ExamClassStats(
            totalSubmissions = detailed.size,
            pendingCount = detailed.count { it.status != "graded" },
            gradedCount = graded.size,
            averageScore = (avgScore * 10.0).roundToInt() / 10.0,
            averagePercentage = avgPct,
            highestScore = high,
            passRate = passRate
        )
        detailed to stats
    }

    suspend fun gradeSubmission(
        submissionId: Long,
        marksByAnswerId: Map<Long, Double>,
        feedbackByAnswerId: Map<Long, String>,
        overallFeedback: String,
        actorName: String,
        actorRole: String
    ) = withContext(Dispatchers.IO) {
        val sub = examDao.getSubmissionById(submissionId) ?: return@withContext
        val answers = examDao.getAnswersForSubmission(submissionId)
        val questionsById = examDao.getQuestionsForExam(sub.examId).associateBy { it.id }

        val updatedAnswers = answers.map { a ->
            val maxM = questionsById[a.examQuestionId]?.marks ?: 100.0
            val awarded = (marksByAnswerId[a.id] ?: a.marksAwarded ?: 0.0).coerceIn(0.0, maxM)
            a.copy(
                marksAwarded = awarded,
                teacherFeedback = feedbackByAnswerId[a.id]?.trim() ?: a.teacherFeedback
            )
        }
        examDao.updateSubmissionAnswers(updatedAnswers)
        val totalScore = updatedAnswers.sumOf { it.marksAwarded ?: 0.0 }
        examDao.updateSubmission(
            sub.copy(
                status = "graded",
                totalScore = totalScore,
                overallFeedback = overallFeedback.trim(),
                gradedAt = System.currentTimeMillis()
            )
        )
        recordAudit(
            actorName,
            actorRole,
            "exam",
            "submission.grade",
            "Graded ${sub.studentName} (${sub.rollNumber}) -> $totalScore pts"
        )
    }

    private suspend fun generateUniqueExamCode(): String {
        repeat(10) {
            val code = "SW-${Random.nextInt(1000, 9999)}"
            if (examDao.getExamByCode(code) == null) return code
        }
        return "SW-${System.currentTimeMillis() % 10000}"
    }

    private suspend fun recordAudit(actorName: String, actorRole: String, category: String, action: String, summary: String) {
        auditLogDao.insert(
            AuditLogEntity(
                actorName = actorName,
                actorRole = actorRole,
                category = category,
                action = action,
                summary = summary,
                createdAt = System.currentTimeMillis()
            )
        )
    }

    private fun decodeSources(sourcesJson: String): List<String> =
        runCatching { json.decodeFromString<List<String>>(sourcesJson) }.getOrDefault(emptyList())

    private fun encodeSources(sources: List<String>): String =
        json.encodeToString(sources.distinct())

    private fun QuestionEntity.toDomain(): QuestionItem = QuestionItem(
        id = id,
        questionText = questionText,
        normalizedText = normalizedText,
        classLevel = classLevel,
        subject = subject,
        topic = topic,
        questionType = questionType,
        difficulty = difficulty,
        defaultMarks = defaultMarks,
        needsReview = needsReview,
        reviewReason = reviewReason,
        frequency = frequency,
        sources = decodeSources(sourcesJson),
        updatedByName = updatedByName,
        approvedByName = approvedByName,
        createdAt = createdAt,
        updatedAt = updatedAt
    )
}
