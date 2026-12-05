package com.example.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FindReplace
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.LibraryBooks
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.model.QuestionItem
import com.example.data.model.SortOption
import com.example.domain.PaperExporter
import com.example.ui.components.EmptyStateCard
import com.example.ui.components.FilterDropdownChip
import com.example.ui.components.FrequencyFlamePill
import com.example.ui.components.KpiStatTile
import com.example.ui.components.MetadataPill
import com.example.ui.theme.Amber100
import com.example.ui.theme.Amber600
import com.example.ui.theme.Amber900
import com.example.ui.theme.Brand600
import com.example.ui.theme.Brand800
import com.example.ui.theme.Emerald100
import com.example.ui.theme.Emerald600
import com.example.ui.theme.Emerald900
import com.example.ui.theme.Rose600
import com.example.ui.viewmodel.SquireWayUiState
import com.example.ui.viewmodel.SquireWayViewModel

@Composable
fun LibraryScreen(
    uiState: SquireWayUiState,
    viewModel: SquireWayViewModel
) {
    var showAddEditDialog by remember { mutableStateOf(false) }
    var editingQuestion by remember { mutableStateOf<QuestionItem?>(null) }
    var showPasteDialog by remember { mutableStateOf(false) }
    var showAutoPickDialog by remember { mutableStateOf(false) }

    val docPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            viewModel.previewDocumentUri(uri)
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        if (uiState.isBusy) {
            item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        }

        // Hero Upload & Extraction Card
        item {
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(
                                Brush.horizontalGradient(
                                    listOf(Brand800, Brand600)
                                )
                            )
                            .padding(18.dp)
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "Upload & Smart Extract",
                                style = MaterialTheme.typography.headlineMedium,
                                color = Color.White
                            )
                            Text(
                                text = "Import Word (.docx) or text papers. Smart Sanitizer cleans footers, infers topics, and merges repeated questions.",
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.White.copy(alpha = 0.88f)
                            )
                            Spacer(Modifier.height(6.dp))
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Button(
                                    onClick = {
                                        docPickerLauncher.launch(
                                            arrayOf(
                                                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                                                "text/plain",
                                                "*/*"
                                            )
                                        )
                                    },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = Color.White,
                                        contentColor = Brand800
                                    ),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("upload_docx_button")
                                ) {
                                    Icon(Icons.Filled.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Import .docx", maxLines = 1)
                                }
                                OutlinedButton(
                                    onClick = { showPasteDialog = true },
                                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.55f)),
                                    colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("paste_extract_button")
                                ) {
                                    Icon(Icons.Filled.ContentPaste, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Paste Text", maxLines = 1)
                                }
                            }
                        }
                    }

                    // Built-in Sample Papers strip (from repo samples/)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Test Deduplication with Bundled Papers",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Text(
                                text = "Physics 2023 shares 4 repeated questions with 2022",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        FilledTonalButton(
                            onClick = { viewModel.previewBundledSample("Physics_Paper_2023.docx") },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.testTag("load_sample_2023_button")
                        ) {
                            Text("Load 2023", style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }

        // KPI Row
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                KpiStatTile("Questions", uiState.allQuestions.size.toString(), MaterialTheme.colorScheme.primary, Modifier.weight(1f))
                KpiStatTile("Repeated", uiState.repeatedCount.toString(), Amber600, Modifier.weight(1f))
                KpiStatTile("Review", uiState.needsReviewCount.toString(), Rose600, Modifier.weight(1f))
                KpiStatTile("Subjects", uiState.availableSubjects.size.toString(), Emerald600, Modifier.weight(1f))
            }
        }

        // Smart Studio Actions Bar
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = {
                        editingQuestion = null
                        showAddEditDialog = true
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.testTag("add_manual_question_button")
                ) {
                    Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Add Question")
                }
                FilledTonalButton(
                    onClick = { showAutoPickDialog = true },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.testTag("open_autopick_button")
                ) {
                    Icon(Icons.Filled.Bolt, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Auto-Pick")
                }
                OutlinedButton(
                    onClick = { viewModel.runSmartCurate() },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.testTag("smart_curate_button")
                ) {
                    Icon(Icons.Filled.AutoAwesome, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Smart Curate")
                }
                OutlinedButton(
                    onClick = { viewModel.scanNearDuplicates() },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.testTag("find_duplicates_button")
                ) {
                    Icon(Icons.Filled.FindReplace, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Duplicates")
                }
            }
        }

        // Search & Filter Controls
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = uiState.filters.searchQuery,
                    onValueChange = { viewModel.updateSearchQuery(it) },
                    placeholder = { Text("Search questions, topics, subjects, sources...") },
                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                    trailingIcon = {
                        if (uiState.filters.searchQuery.isNotEmpty()) {
                            IconButton(onClick = { viewModel.updateSearchQuery("") }) {
                                Icon(Icons.Filled.Close, contentDescription = stringResource(R.string.cd_clear_search))
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("library_search_input")
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FilterDropdownChip(
                        label = "Sort: ${uiState.filters.sortOption.label}",
                        selectedValue = if (uiState.filters.sortOption == SortOption.RECENT) "" else "Sort: ${uiState.filters.sortOption.label}",
                        options = SortOption.entries.map { it.label },
                        onSelect = { label ->
                            val match = SortOption.entries.firstOrNull { it.label == label } ?: SortOption.RECENT
                            viewModel.updateSortOption(match)
                        },
                        testTagName = "filter_sort_chip"
                    )
                    if (uiState.availableSubjects.isNotEmpty()) {
                        FilterDropdownChip(
                            label = "Subject",
                            selectedValue = uiState.filters.selectedSubject,
                            options = uiState.availableSubjects,
                            onSelect = { viewModel.updateSubjectFilter(it) },
                            testTagName = "filter_subject_chip"
                        )
                    }
                    if (uiState.availableClasses.isNotEmpty()) {
                        FilterDropdownChip(
                            label = "Class",
                            selectedValue = uiState.filters.selectedClass,
                            options = uiState.availableClasses,
                            onSelect = { viewModel.updateClassFilter(it) },
                            testTagName = "filter_class_chip"
                        )
                    }
                    if (uiState.availableTopics.isNotEmpty()) {
                        FilterDropdownChip(
                            label = "Topic",
                            selectedValue = uiState.filters.selectedTopic,
                            options = uiState.availableTopics,
                            onSelect = { viewModel.updateTopicFilter(it) },
                            testTagName = "filter_topic_chip"
                        )
                    }
                    FilterChip(
                        selected = uiState.filters.needsReviewOnly,
                        onClick = { viewModel.toggleNeedsReviewOnly() },
                        label = { Text("Needs Review") },
                        modifier = Modifier.testTag("filter_review_chip")
                    )
                    val hasActiveFilters = uiState.filters.searchQuery.isNotBlank() ||
                        uiState.filters.selectedSubject.isNotBlank() ||
                        uiState.filters.selectedClass.isNotBlank() ||
                        uiState.filters.selectedTopic.isNotBlank() ||
                        uiState.filters.needsReviewOnly
                    if (hasActiveFilters) {
                        TextButton(onClick = { viewModel.clearAllFilters() }) {
                            Text("Reset")
                        }
                    }
                }
            }
        }

        // Question Cards List
        if (uiState.filteredQuestions.isEmpty()) {
            item {
                EmptyStateCard(
                    icon = Icons.Outlined.LibraryBooks,
                    title = "No questions match your filters",
                    subtitle = "Import a .docx file, load the bundled Physics sample, or add a question manually."
                )
            }
        } else {
            items(uiState.filteredQuestions, key = { it.id }) { question ->
                val inCart = question.id in uiState.cartQuestionIds
                QuestionCard(
                    question = question,
                    inCart = inCart,
                    isAdmin = uiState.userRole == "admin",
                    onToggleCart = { viewModel.toggleQuestionInCart(question) },
                    onEdit = {
                        editingQuestion = question
                        showAddEditDialog = true
                    },
                    onApprove = { viewModel.approveQuestion(question.id) },
                    onDelete = { viewModel.deleteQuestion(question.id) },
                    onExportPdf = { viewModel.exportSingleQuestion(question, "pdf") },
                    onExportDocx = { viewModel.exportSingleQuestion(question, "docx") }
                )
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }

    if (showAddEditDialog) {
        AddEditQuestionDialog(
            editingQuestion = editingQuestion,
            onDismiss = { showAddEditDialog = false },
            onSave = { id, text, cls, subj, topic, type, diff, marks, src, review, reason ->
                viewModel.saveManualQuestion(id, text, cls, subj, topic, type, diff, marks, src, review, reason)
            }
        )
    }

    if (showPasteDialog) {
        PasteQuestionsDialog(
            onDismiss = { showPasteDialog = false },
            onParse = { raw, src, subj, cls -> viewModel.previewPastedQuestions(raw, src, subj, cls) }
        )
    }

    if (showAutoPickDialog) {
        AutoPickDialog(
            availableSubjects = uiState.availableSubjects,
            availableClasses = uiState.availableClasses,
            onDismiss = { showAutoPickDialog = false },
            onConfirm = { viewModel.runAutoPick(it) }
        )
    }

    uiState.importPreview?.let { preview ->
        ImportPreviewDialog(
            preview = preview,
            onToggleItem = { viewModel.toggleImportItemIncluded(it) },
            onDismiss = { viewModel.dismissImportPreview() },
            onConfirm = { viewModel.confirmImportPreview() }
        )
    }

    uiState.duplicateGroups?.let { groups ->
        NearDuplicatesDialog(
            groups = groups,
            onMergeGroup = { viewModel.mergeDuplicateGroup(it) },
            onDismiss = { viewModel.dismissDuplicatesModal() }
        )
    }

    uiState.curationReport?.let { report ->
        CurationReportDialog(
            report = report,
            onDismiss = { viewModel.dismissCurationReport() }
        )
    }
}

@Composable
private fun QuestionCard(
    question: QuestionItem,
    inCart: Boolean,
    isAdmin: Boolean,
    onToggleCart: () -> Unit,
    onEdit: () -> Unit,
    onApprove: () -> Unit,
    onDelete: () -> Unit,
    onExportPdf: () -> Unit,
    onExportDocx: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(
            width = if (inCart) 1.5.dp else 1.dp,
            color = if (inCart) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
        ),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("question_card_${question.id}")
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            // Top badges row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                FrequencyFlamePill(question.frequency)
                if (question.subject.isNotBlank()) {
                    MetadataPill(
                        question.subject,
                        MaterialTheme.colorScheme.primaryContainer,
                        MaterialTheme.colorScheme.onPrimaryContainer
                    )
                }
                if (question.classLevel.isNotBlank()) MetadataPill(question.classLevel)
                if (question.topic.isNotBlank()) MetadataPill(question.topic)
                if (question.questionType.isNotBlank()) MetadataPill(question.questionType)
                if (question.difficulty.isNotBlank()) MetadataPill(question.difficulty)
                question.defaultMarks?.let { m ->
                    MetadataPill("${PaperExporter.formatMarks(m)} Marks", Emerald100, Emerald900)
                }
            }

            // Question Body
            Text(
                text = question.questionText,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface
            )

            // Review Warning Banner
            if (question.needsReview) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Amber100,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Filled.Warning, contentDescription = null, tint = Amber600, modifier = Modifier.size(16.dp))
                            Text(
                                text = question.reviewReason.ifBlank { "Needs teacher review" },
                                style = MaterialTheme.typography.labelSmall,
                                color = Amber900
                            )
                        }
                        TextButton(onClick = onApprove) {
                            Text("Approve", color = Amber900, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Sources line
            if (question.sources.isNotEmpty()) {
                Text(
                    text = "Sources: ${question.sources.joinToString(" • ")}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Actions row
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                if (inCart) {
                    FilledTonalButton(
                        onClick = onToggleCart,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.testTag("cart_toggle_${question.id}")
                    ) {
                        Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("In Cart")
                    }
                } else {
                    Button(
                        onClick = onToggleCart,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.testTag("cart_toggle_${question.id}")
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Add to Cart")
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onExportDocx) {
                        Icon(Icons.Filled.Description, contentDescription = "Export Word", tint = MaterialTheme.colorScheme.primary)
                    }
                    IconButton(onClick = onExportPdf) {
                        Icon(Icons.Filled.PictureAsPdf, contentDescription = "Export PDF", tint = Rose600)
                    }
                    IconButton(onClick = onEdit) {
                        Icon(Icons.Filled.Edit, contentDescription = "Edit Question", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (isAdmin) {
                        IconButton(onClick = onDelete) {
                            Icon(Icons.Filled.Delete, contentDescription = "Delete Question", tint = Rose600)
                        }
                    }
                }
            }
        }
    }
}
