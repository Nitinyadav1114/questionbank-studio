package com.example.ui.viewmodel

import android.app.Application
import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.local.AuditLogEntity
import com.example.data.local.CartPreferencesStore
import com.example.data.local.SquireWayDatabase
import com.example.data.model.AutoPickConfig
import com.example.data.model.CartItem
import com.example.data.model.CurationReport
import com.example.data.model.DuplicateGroup
import com.example.data.model.ExamClassStats
import com.example.data.model.ExamDetailQuestion
import com.example.data.model.ExamSummary
import com.example.data.model.ImportPreviewState
import com.example.data.model.PaperHeaderConfig
import com.example.data.model.QuestionItem
import com.example.data.model.SortOption
import com.example.data.model.SubmissionWithAnswers
import com.example.data.model.ThemePreference
import com.example.data.repository.SquireWayRepository
import com.example.domain.PaperExporter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

data class LibraryFilterState(
    val searchQuery: String = "",
    val selectedClass: String = "",
    val selectedSubject: String = "",
    val selectedTopic: String = "",
    val selectedType: String = "",
    val selectedDifficulty: String = "",
    val needsReviewOnly: Boolean = false,
    val sortOption: SortOption = SortOption.RECENT
)

data class ActiveExamRoomState(
    val exam: ExamSummary,
    val questions: List<ExamDetailQuestion>
)

data class ExamSubmissionsState(
    val exam: ExamSummary,
    val questions: List<ExamDetailQuestion>,
    val submissions: List<SubmissionWithAnswers>,
    val stats: ExamClassStats
)

data class SquireWayUiState(
    val allQuestions: List<QuestionItem> = emptyList(),
    val filteredQuestions: List<QuestionItem> = emptyList(),
    val filters: LibraryFilterState = LibraryFilterState(),
    val availableClasses: List<String> = emptyList(),
    val availableSubjects: List<String> = emptyList(),
    val availableTopics: List<String> = emptyList(),
    val cart: List<CartItem> = emptyList(),
    val paperHeader: PaperHeaderConfig = PaperHeaderConfig(),
    val useTemplate: Boolean = true,
    val exams: List<ExamSummary> = emptyList(),
    val auditLogs: List<AuditLogEntity> = emptyList(),
    val themePreference: ThemePreference = ThemePreference.SYSTEM,
    val userRole: String = "admin",
    val displayName: String = "Faculty Admin",
    val importPreview: ImportPreviewState? = null,
    val duplicateGroups: List<DuplicateGroup>? = null,
    val curationReport: CurationReport? = null,
    val activeExamRoom: ActiveExamRoomState? = null,
    val activeExamSubmissions: ExamSubmissionsState? = null,
    val isBusy: Boolean = false
) {
    val cartQuestionIds: Set<Long>
        get() = cart.mapNotNull { if (it.itemType != "section") it.questionId else null }.toSet()

    val cartQuestionCount: Int
        get() = cart.count { it.itemType != "section" }

    val cartSectionCount: Int
        get() = cart.count { it.itemType == "section" }

    val cartTotalMarks: Double
        get() = cart.filter { it.itemType != "section" }.sumOf { it.marks ?: 0.0 }

    val totalPendingGrading: Int
        get() = exams.sumOf { it.pendingGradingCount }

    val repeatedCount: Int
        get() = allQuestions.count { it.frequency > 1 }

    val needsReviewCount: Int
        get() = allQuestions.count { it.needsReview }
}

class SquireWayViewModel(application: Application) : AndroidViewModel(application) {

    private val db = SquireWayDatabase.getInstance(application)
    private val repository = SquireWayRepository(
        context = application.applicationContext,
        questionDao = db.questionDao(),
        examDao = db.examDao(),
        auditLogDao = db.auditLogDao()
    )
    private val prefs = CartPreferencesStore(application.applicationContext)

    private val filtersFlow = MutableStateFlow(LibraryFilterState())
    private val cartFlow = MutableStateFlow(prefs.loadCart())
    private val headerFlow = MutableStateFlow(prefs.loadPaperHeader())
    private val templateFlow = MutableStateFlow(prefs.loadUseTemplate())
    private val themeFlow = MutableStateFlow(prefs.loadThemePreference())
    private val roleFlow = MutableStateFlow(prefs.loadUserRole())
    private val displayNameFlow = MutableStateFlow(prefs.loadDisplayName())

    private val importPreviewFlow = MutableStateFlow<ImportPreviewState?>(null)
    private val duplicateGroupsFlow = MutableStateFlow<List<DuplicateGroup>?>(null)
    private val curationReportFlow = MutableStateFlow<CurationReport?>(null)
    private val activeExamRoomFlow = MutableStateFlow<ActiveExamRoomState?>(null)
    private val activeExamSubmissionsFlow = MutableStateFlow<ExamSubmissionsState?>(null)
    private val isBusyFlow = MutableStateFlow(false)

    private val _toastEvents = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val toastEvents: SharedFlow<String> = _toastEvents.asSharedFlow()

    private data class CoreDataBundle(
        val questions: List<QuestionItem>,
        val filters: LibraryFilterState,
        val cart: List<CartItem>,
        val header: PaperHeaderConfig,
        val useTemplate: Boolean
    )

    private data class StudioOverlayBundle(
        val exams: List<ExamSummary>,
        val logs: List<AuditLogEntity>,
        val theme: ThemePreference,
        val role: String,
        val displayName: String
    )

    private data class ModalBundle(
        val importPreview: ImportPreviewState?,
        val duplicates: List<DuplicateGroup>?,
        val curation: CurationReport?,
        val examRoom: ActiveExamRoomState?,
        val examSubs: ExamSubmissionsState?,
        val isBusy: Boolean
    )

    private val coreBundleFlow = combine(
        repository.questionsFlow,
        filtersFlow,
        cartFlow,
        headerFlow,
        templateFlow
    ) { q, f, c, h, t -> CoreDataBundle(q, f, c, h, t) }

    private val studioBundleFlow = combine(
        repository.examsFlow,
        repository.auditLogsFlow,
        themeFlow,
        roleFlow,
        displayNameFlow
    ) { e, l, th, r, d -> StudioOverlayBundle(e, l, th, r, d) }

    private val modalBundleFlow = combine(
        importPreviewFlow,
        duplicateGroupsFlow,
        curationReportFlow,
        activeExamRoomFlow,
        activeExamSubmissionsFlow,
        isBusyFlow
    ) { arr ->
        @Suppress("UNCHECKED_CAST")
        ModalBundle(
            importPreview = arr[0] as ImportPreviewState?,
            duplicates = arr[1] as List<DuplicateGroup>?,
            curation = arr[2] as CurationReport?,
            examRoom = arr[3] as ActiveExamRoomState?,
            examSubs = arr[4] as ExamSubmissionsState?,
            isBusy = arr[5] as Boolean
        )
    }

    val uiState: StateFlow<SquireWayUiState> = combine(
        coreBundleFlow,
        studioBundleFlow,
        modalBundleFlow
    ) { core, studio, modal ->
        val filtered = applyFilters(core.questions, core.filters)
        SquireWayUiState(
            allQuestions = core.questions,
            filteredQuestions = filtered,
            filters = core.filters,
            availableClasses = core.questions.map { it.classLevel }.filter { it.isNotBlank() }.distinct().sorted(),
            availableSubjects = core.questions.map { it.subject }.filter { it.isNotBlank() }.distinct().sorted(),
            availableTopics = core.questions.map { it.topic }.filter { it.isNotBlank() }.distinct().sorted(),
            cart = core.cart,
            paperHeader = core.header,
            useTemplate = core.useTemplate,
            exams = studio.exams,
            auditLogs = studio.logs,
            themePreference = studio.theme,
            userRole = studio.role,
            displayName = studio.displayName,
            importPreview = modal.importPreview,
            duplicateGroups = modal.duplicates,
            curationReport = modal.curation,
            activeExamRoom = modal.examRoom,
            activeExamSubmissions = modal.examSubs,
            isBusy = modal.isBusy
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = SquireWayUiState()
    )

    init {
        viewModelScope.launch {
            repository.seedBundledSampleIfEmpty(displayNameFlow.value)
        }
    }

    private fun emitToast(message: String) {
        _toastEvents.tryEmit(message)
    }

    private fun applyFilters(questions: List<QuestionItem>, f: LibraryFilterState): List<QuestionItem> {
        val q = f.searchQuery.trim().lowercase()
        val filtered = questions.filter { item ->
            (q.isEmpty() ||
                item.questionText.lowercase().contains(q) ||
                item.subject.lowercase().contains(q) ||
                item.topic.lowercase().contains(q) ||
                item.classLevel.lowercase().contains(q) ||
                item.sources.any { it.lowercase().contains(q) }) &&
                (f.selectedClass.isEmpty() || item.classLevel.equals(f.selectedClass, ignoreCase = true)) &&
                (f.selectedSubject.isEmpty() || item.subject.equals(f.selectedSubject, ignoreCase = true)) &&
                (f.selectedTopic.isEmpty() || item.topic.equals(f.selectedTopic, ignoreCase = true)) &&
                (f.selectedType.isEmpty() || item.questionType.equals(f.selectedType, ignoreCase = true)) &&
                (f.selectedDifficulty.isEmpty() || item.difficulty.equals(f.selectedDifficulty, ignoreCase = true)) &&
                (!f.needsReviewOnly || item.needsReview)
        }
        return when (f.sortOption) {
            SortOption.RECENT -> filtered.sortedByDescending { it.updatedAt }
            SortOption.FREQUENCY -> filtered.sortedWith(compareByDescending<QuestionItem> { it.frequency }.thenByDescending { it.updatedAt })
            SortOption.MARKS -> filtered.sortedByDescending { it.defaultMarks ?: 0.0 }
            SortOption.SUBJECT -> filtered.sortedWith(compareBy<QuestionItem> { it.subject.lowercase() }.thenBy { it.topic.lowercase() })
        }
    }

    // ==================== FILTERS ====================

    fun updateSearchQuery(query: String) = filtersFlow.update { it.copy(searchQuery = query) }
    fun updateClassFilter(value: String) = filtersFlow.update { it.copy(selectedClass = value) }
    fun updateSubjectFilter(value: String) = filtersFlow.update { it.copy(selectedSubject = value) }
    fun updateTopicFilter(value: String) = filtersFlow.update { it.copy(selectedTopic = value) }
    fun updateTypeFilter(value: String) = filtersFlow.update { it.copy(selectedType = value) }
    fun updateDifficultyFilter(value: String) = filtersFlow.update { it.copy(selectedDifficulty = value) }
    fun toggleNeedsReviewOnly() = filtersFlow.update { it.copy(needsReviewOnly = !it.needsReviewOnly) }
    fun updateSortOption(option: SortOption) = filtersFlow.update { it.copy(sortOption = option) }
    fun clearAllFilters() { filtersFlow.value = LibraryFilterState() }

    // ==================== UPLOAD & PARSE ====================

    fun previewBundledSample(sampleFilename: String) {
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val res = repository.parseBundledSample(sampleFilename)
                if (res.drafts.isEmpty()) {
                    emitToast("No questions could be extracted from $sampleFilename.")
                } else {
                    importPreviewFlow.value = ImportPreviewState(
                        filenames = listOf(sampleFilename),
                        items = res.drafts,
                        droppedNoiseCount = res.droppedCount
                    )
                }
            }.onFailure { emitToast("Parse error: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    fun previewDocumentUri(uri: Uri) {
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val ctx = getApplication<Application>()
                val filename = resolveDisplayName(ctx, uri)
                val bytes = withContext(Dispatchers.IO) {
                    ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                        ?: throw IllegalStateException("Could not read selected file.")
                }
                val res = repository.parseUploadedBytes(filename, bytes, "", "", "")
                if (res.drafts.isEmpty()) {
                    emitToast("No numbered questions detected in $filename.")
                } else {
                    importPreviewFlow.value = ImportPreviewState(
                        filenames = listOf(filename),
                        items = res.drafts,
                        droppedNoiseCount = res.droppedCount
                    )
                }
            }.onFailure { emitToast("Upload failed: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    fun previewPastedQuestions(rawText: String, sourceName: String, subject: String, classLevel: String) {
        if (rawText.isBlank()) {
            emitToast("Paste one or more questions first.")
            return
        }
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val res = repository.parsePastedQuestions(rawText, sourceName, subject, "", classLevel)
                if (res.drafts.isEmpty()) {
                    emitToast("Could not detect valid questions in pasted text.")
                } else {
                    importPreviewFlow.value = ImportPreviewState(
                        filenames = listOf(sourceName.ifBlank { "Pasted Paper" }),
                        items = res.drafts,
                        droppedNoiseCount = res.droppedCount
                    )
                }
            }.onFailure { emitToast("Parse error: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    fun toggleImportItemIncluded(tempId: Int) {
        importPreviewFlow.update { state ->
            state?.copy(items = state.items.map { if (it.tempId == tempId) it.copy(include = !it.include) else it })
        }
    }

    fun dismissImportPreview() { importPreviewFlow.value = null }

    fun confirmImportPreview() {
        val current = importPreviewFlow.value ?: return
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val (newCount, mergedCount) = repository.confirmImportDrafts(
                    current.items,
                    displayNameFlow.value,
                    roleFlow.value
                )
                importPreviewFlow.value = null
                emitToast("Imported $newCount new question(s), merged $mergedCount duplicate(s)!")
            }.onFailure { emitToast("Import failed: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    // ==================== QUESTION CRUD ====================

    fun saveManualQuestion(
        editingId: Long?,
        questionText: String,
        classLevel: String,
        subject: String,
        topic: String,
        questionType: String,
        difficulty: String,
        marksText: String,
        source: String,
        needsReview: Boolean,
        reviewReason: String
    ) {
        viewModelScope.launch {
            runCatching {
                val marks = marksText.trim().toDoubleOrNull()
                if (editingId == null) {
                    val (_, isMerged) = repository.upsertQuestion(
                        questionText = questionText,
                        classLevel = classLevel,
                        subject = subject,
                        topic = topic,
                        questionType = questionType,
                        difficulty = difficulty,
                        defaultMarks = marks,
                        source = source,
                        needsReview = needsReview,
                        reviewReason = reviewReason,
                        actorName = displayNameFlow.value,
                        actorRole = roleFlow.value
                    )
                    emitToast(if (isMerged) "Duplicate merged — frequency counter incremented!" else "Question added to library.")
                } else {
                    repository.updateQuestion(
                        id = editingId,
                        questionText = questionText,
                        classLevel = classLevel,
                        subject = subject,
                        topic = topic,
                        questionType = questionType,
                        difficulty = difficulty,
                        defaultMarks = marks,
                        needsReview = needsReview,
                        reviewReason = reviewReason,
                        actorName = displayNameFlow.value,
                        actorRole = roleFlow.value
                    )
                    emitToast("Question updated.")
                }
            }.onFailure { emitToast(it.message ?: "Could not save question.") }
        }
    }

    fun approveQuestion(id: Long) {
        viewModelScope.launch {
            repository.approveQuestion(id, displayNameFlow.value, roleFlow.value)
            emitToast("Question approved.")
        }
    }

    fun deleteQuestion(id: Long) {
        viewModelScope.launch {
            repository.deleteQuestion(id, displayNameFlow.value, roleFlow.value)
            cartFlow.update { list ->
                val updated = list.filterNot { it.itemType != "section" && it.questionId == id }
                prefs.saveCart(updated)
                updated
            }
            emitToast("Question deleted.")
        }
    }

    // ==================== CURATE & DUPLICATES & AUTO-PICK ====================

    fun runSmartCurate() {
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val report = repository.curateLibrary(displayNameFlow.value, roleFlow.value)
                curationReportFlow.value = report
                emitToast("Smart Curation finished: ${report.questionsCleaned} cleaned, ${report.duplicatesMerged} merged.")
            }.onFailure { emitToast("Curation failed: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    fun dismissCurationReport() { curationReportFlow.value = null }

    fun scanNearDuplicates() {
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val groups = repository.findPotentialDuplicates(0.75)
                duplicateGroupsFlow.value = groups
                if (groups.isEmpty()) emitToast("No near-duplicate questions found!")
            }.onFailure { emitToast("Duplicate scan failed: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    fun dismissDuplicatesModal() { duplicateGroupsFlow.value = null }

    fun mergeDuplicateGroup(group: DuplicateGroup) {
        viewModelScope.launch {
            runCatching {
                repository.mergeQuestions(
                    targetId = group.primary.id,
                    sourceIds = group.duplicates.map { it.id },
                    actorName = displayNameFlow.value,
                    actorRole = roleFlow.value
                )
                duplicateGroupsFlow.update { current ->
                    current?.filterNot { it.primary.id == group.primary.id }
                }
                emitToast("Merged ${group.duplicates.size} near-duplicate(s) into Q#${group.primary.id}.")
            }.onFailure { emitToast("Merge failed: ${it.message}") }
        }
    }

    fun runAutoPick(config: AutoPickConfig) {
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val existingIds = uiState.value.cartQuestionIds
                val picked = repository.autoPickQuestions(config, existingIds)
                if (picked.isEmpty()) {
                    emitToast("No matching questions found for Auto-Pick filters.")
                } else {
                    val newItems = picked.map { q ->
                        CartItem(
                            uid = UUID.randomUUID().toString(),
                            itemType = "question",
                            questionId = q.id,
                            questionText = q.questionText,
                            classLevel = q.classLevel,
                            subject = q.subject,
                            topic = q.topic,
                            marks = q.defaultMarks ?: 2.0
                        )
                    }
                    updateCart { it + newItems }
                    emitToast("Auto-Picked ${picked.size} balanced questions into Paper Cart!")
                }
            }.onFailure { emitToast("Auto-Pick error: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    // ==================== CART & PAPER BUILDER ====================

    private fun updateCart(transform: (List<CartItem>) -> List<CartItem>) {
        cartFlow.update { current ->
            val next = transform(current)
            prefs.saveCart(next)
            next
        }
    }

    fun toggleQuestionInCart(question: QuestionItem) {
        val exists = cartFlow.value.any { it.itemType != "section" && it.questionId == question.id }
        if (exists) {
            updateCart { list -> list.filterNot { it.itemType != "section" && it.questionId == question.id } }
            emitToast("Removed from Paper Cart")
        } else {
            updateCart { list ->
                list + CartItem(
                    uid = UUID.randomUUID().toString(),
                    itemType = "question",
                    questionId = question.id,
                    questionText = question.questionText,
                    classLevel = question.classLevel,
                    subject = question.subject,
                    topic = question.topic,
                    marks = question.defaultMarks ?: 2.0
                )
            }
            emitToast("Added to Paper Cart")
        }
    }

    fun addSectionDivider() {
        val existingSections = cartFlow.value.count { it.itemType == "section" }
        val letter = ('A' + (existingSections % 26))
        updateCart { list ->
            list + CartItem(
                uid = UUID.randomUUID().toString(),
                itemType = "section",
                sectionTitle = "Section $letter"
            )
        }
    }

    fun updateSectionTitle(uid: String, newTitle: String) {
        updateCart { list ->
            list.map { if (it.uid == uid) it.copy(sectionTitle = newTitle) else it }
        }
    }

    fun updateCartItemMarks(uid: String, marksText: String) {
        val parsed = marksText.trim().toDoubleOrNull()
        updateCart { list ->
            list.map { if (it.uid == uid) it.copy(marks = parsed) else it }
        }
    }

    fun moveCartItem(index: Int, delta: Int) {
        val target = index + delta
        val current = cartFlow.value
        if (index !in current.indices || target !in current.indices) return
        updateCart { list ->
            val mutable = list.toMutableList()
            val item = mutable.removeAt(index)
            mutable.add(target, item)
            mutable
        }
    }

    fun removeCartItem(uid: String) {
        updateCart { list -> list.filterNot { it.uid == uid } }
    }

    fun clearCart() {
        updateCart { emptyList() }
        emitToast("Question Cart cleared.")
    }

    fun updatePaperHeader(transform: (PaperHeaderConfig) -> PaperHeaderConfig) {
        headerFlow.update { current ->
            val next = transform(current)
            prefs.savePaperHeader(next)
            next
        }
    }

    fun setUseTemplate(useTemplate: Boolean) {
        templateFlow.value = useTemplate
        prefs.saveUseTemplate(useTemplate)
    }

    fun exportCartDocument(format: String) {
        val items = cartFlow.value
        if (items.none { it.itemType != "section" }) {
            emitToast("Add at least one question to your cart first.")
            return
        }
        exportItemsDocument(items, headerFlow.value, templateFlow.value, format)
    }

    fun exportSingleQuestion(question: QuestionItem, format: String) {
        val singleItem = listOf(
            CartItem(
                uid = "single_${question.id}",
                itemType = "question",
                questionId = question.id,
                questionText = question.questionText,
                marks = question.defaultMarks
            )
        )
        val header = PaperHeaderConfig(
            instituteName = headerFlow.value.instituteName,
            examTitle = question.subject.ifBlank { "Question" },
            classSubject = listOf(question.classLevel, question.topic).filter { it.isNotBlank() }.joinToString(" • "),
            showHeader = true
        )
        exportItemsDocument(singleItem, header, templateFlow.value, format)
    }

    private fun exportItemsDocument(items: List<CartItem>, header: PaperHeaderConfig, useTemplate: Boolean, format: String) {
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val ctx = getApplication<Application>()
                val isPdf = format.equals("pdf", ignoreCase = true)
                val file = withContext(Dispatchers.IO) {
                    if (isPdf) PaperExporter.generatePdf(ctx, items, header, useTemplate)
                    else PaperExporter.generateDocx(ctx, items, header, useTemplate)
                }
                val mime = if (isPdf) "application/pdf" else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                PaperExporter.shareFile(ctx, file, mime, "Share Question Paper (${format.uppercase()})")
                emitToast("${format.uppercase()} question paper generated!")
            }.onFailure { emitToast("Export failed: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    // ==================== EXAMS & GRADING ====================

    fun publishExamFromCart(
        title: String,
        subject: String,
        classLevel: String,
        instituteName: String,
        durationMinutes: Int,
        deadlineHoursFromNow: Int,
        instructions: String,
        equalMarksPerQuestion: Double?,
        onCreated: (ExamSummary) -> Unit = {}
    ) {
        val cartItems = cartFlow.value
        if (cartItems.none { it.itemType != "section" }) {
            emitToast("Add at least one question to Paper Cart first.")
            return
        }
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val customMap = if (equalMarksPerQuestion != null) {
                    cartItems.filter { it.itemType != "section" }
                        .mapIndexed { idx, _ -> idx to equalMarksPerQuestion }
                        .toMap()
                } else emptyMap()

                val deadlineMillis = System.currentTimeMillis() + deadlineHoursFromNow.coerceAtLeast(1) * 3600_000L
                val created = repository.createExamFromCart(
                    title = title,
                    subject = subject,
                    classLevel = classLevel,
                    instituteName = instituteName,
                    durationMinutes = durationMinutes,
                    deadlineMillis = deadlineMillis,
                    instructions = instructions,
                    cartItems = cartItems,
                    customMarksMap = customMap,
                    actorName = displayNameFlow.value,
                    actorRole = roleFlow.value
                )
                emitToast("Exam '${created.title}' published! Code: ${created.examCode}")
                onCreated(created)
            }.onFailure { emitToast("Could not publish exam: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    fun toggleExamStatus(examId: Long) {
        viewModelScope.launch {
            repository.toggleExamStatus(examId, displayNameFlow.value, roleFlow.value)
            emitToast("Exam status updated.")
        }
    }

    fun extendExamDeadline(examId: Long, extraHours: Int) {
        viewModelScope.launch {
            repository.extendExamDeadline(examId, extraHours, reopen = true, displayNameFlow.value, roleFlow.value)
            emitToast("Deadline extended by ${extraHours}h and exam reopened.")
        }
    }

    fun deleteExam(examId: Long) {
        viewModelScope.launch {
            repository.deleteExam(examId, displayNameFlow.value, roleFlow.value)
            if (activeExamSubmissionsFlow.value?.exam?.id == examId) {
                activeExamSubmissionsFlow.value = null
            }
            emitToast("Exam deleted.")
        }
    }

    fun cloneExamToCart(exam: ExamSummary, onDone: () -> Unit) {
        viewModelScope.launch {
            val questions = repository.getExamQuestions(exam.id)
            if (questions.isEmpty()) {
                emitToast("This exam has no questions to clone.")
                return@launch
            }
            val cloned = mutableListOf<CartItem>()
            var lastSection = ""
            for (q in questions) {
                if (q.sectionTitle.isNotBlank() && q.sectionTitle != lastSection) {
                    cloned.add(CartItem(uid = UUID.randomUUID().toString(), itemType = "section", sectionTitle = q.sectionTitle))
                    lastSection = q.sectionTitle
                }
                cloned.add(
                    CartItem(
                        uid = UUID.randomUUID().toString(),
                        itemType = "question",
                        questionId = q.sourceQuestionId,
                        questionText = q.questionText,
                        classLevel = exam.classLevel,
                        subject = exam.subject,
                        marks = q.marks
                    )
                )
            }
            updateCart { cloned }
            updatePaperHeader {
                it.copy(
                    instituteName = exam.instituteName,
                    examTitle = "${exam.title} (Copy)",
                    classSubject = listOf(exam.classLevel, exam.subject).filter { s -> s.isNotBlank() }.joinToString(" — "),
                    timeAllowed = "${exam.durationMinutes} Minutes",
                    instructions = exam.instructions
                )
            }
            emitToast("Cloned ${questions.size} questions into Paper Cart!")
            onDone()
        }
    }

    fun openExamRoom(exam: ExamSummary) {
        viewModelScope.launch {
            val questions = repository.getExamQuestions(exam.id)
            activeExamRoomFlow.value = ActiveExamRoomState(exam, questions)
        }
    }

    fun closeExamRoom() { activeExamRoomFlow.value = null }

    fun submitExamRoom(
        examId: Long,
        studentName: String,
        rollNumber: String,
        section: String,
        timeTakenSeconds: Int,
        answers: Map<Long, String>
    ) {
        viewModelScope.launch {
            runCatching {
                repository.submitStudentExam(examId, studentName, rollNumber, section, timeTakenSeconds, answers)
                activeExamRoomFlow.value = null
                emitToast("Exam submitted for $studentName ($rollNumber)!")
            }.onFailure { emitToast(it.message ?: "Submission failed.") }
        }
    }

    fun openExamSubmissions(exam: ExamSummary) {
        viewModelScope.launch {
            val questions = repository.getExamQuestions(exam.id)
            val (subs, stats) = repository.getSubmissionsWithAnswers(exam.id)
            activeExamSubmissionsFlow.value = ExamSubmissionsState(exam, questions, subs, stats)
        }
    }

    fun closeExamSubmissions() { activeExamSubmissionsFlow.value = null }

    fun publishSubmissionGrade(
        submissionId: Long,
        marksByAnswerId: Map<Long, Double>,
        feedbackByAnswerId: Map<Long, String>,
        overallFeedback: String
    ) {
        viewModelScope.launch {
            runCatching {
                repository.gradeSubmission(
                    submissionId = submissionId,
                    marksByAnswerId = marksByAnswerId,
                    feedbackByAnswerId = feedbackByAnswerId,
                    overallFeedback = overallFeedback,
                    actorName = displayNameFlow.value,
                    actorRole = roleFlow.value
                )
                activeExamSubmissionsFlow.value?.exam?.let { openExamSubmissions(it) }
                emitToast("Grade and evaluation published!")
            }.onFailure { emitToast("Grading failed: ${it.message}") }
        }
    }

    fun exportMarksheetCsv() {
        val state = activeExamSubmissionsFlow.value ?: return
        viewModelScope.launch {
            runCatching {
                val ctx = getApplication<Application>()
                val file = withContext(Dispatchers.IO) {
                    PaperExporter.generateMarksheetCsv(ctx, state.exam, state.questions, state.submissions)
                }
                PaperExporter.shareFile(ctx, file, "text/csv", "Export Marksheet CSV")
                emitToast("Marksheet CSV exported!")
            }.onFailure { emitToast("CSV export failed: ${it.message}") }
        }
    }

    // ==================== BACKUP, RESTORE & PREFERENCES ====================

    fun exportLibraryBackupJson() {
        viewModelScope.launch {
            runCatching {
                val ctx = getApplication<Application>()
                val payload = repository.buildBackupPayload()
                val file = withContext(Dispatchers.IO) {
                    PaperExporter.generateLibraryBackupJson(ctx, payload)
                }
                PaperExporter.shareFile(ctx, file, "application/json", "Save Question Bank JSON Backup")
                emitToast("Exported ${payload.totalQuestions} questions to JSON backup!")
            }.onFailure { emitToast("Backup failed: ${it.message}") }
        }
    }

    fun restoreLibraryBackupUri(uri: Uri) {
        viewModelScope.launch {
            isBusyFlow.value = true
            runCatching {
                val ctx = getApplication<Application>()
                val raw = withContext(Dispatchers.IO) {
                    ctx.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                        ?: throw IllegalStateException("Could not read JSON file.")
                }
                val (added, merged) = repository.restoreFromBackupJson(raw, displayNameFlow.value, roleFlow.value)
                emitToast("Restored backup: $added new, $merged duplicates merged!")
            }.onFailure { emitToast("Restore failed: ${it.message}") }
            isBusyFlow.value = false
        }
    }

    fun setThemePreference(pref: ThemePreference) {
        themeFlow.value = pref
        prefs.saveThemePreference(pref)
    }

    fun setUserProfile(displayName: String, role: String) {
        val cleanName = displayName.trim().ifBlank { "Faculty Admin" }
        val cleanRole = if (role.equals("teacher", ignoreCase = true)) "teacher" else "admin"
        displayNameFlow.value = cleanName
        roleFlow.value = cleanRole
        prefs.saveDisplayName(cleanName)
        prefs.saveUserRole(cleanRole)
        emitToast("Switched profile to $cleanName ($cleanRole)")
    }

    private fun resolveDisplayName(context: Context, uri: Uri): String {
        context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && cursor.moveToFirst()) {
                return cursor.getString(idx) ?: "Uploaded.docx"
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/') ?: "Uploaded.docx"
    }
}
