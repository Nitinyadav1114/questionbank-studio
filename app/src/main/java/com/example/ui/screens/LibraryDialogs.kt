package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.model.AutoPickConfig
import com.example.data.model.CurationReport
import com.example.data.model.DuplicateGroup
import com.example.data.model.ImportPreviewState
import com.example.data.model.QuestionItem
import com.example.ui.components.MetadataPill
import com.example.ui.theme.Amber100
import com.example.ui.theme.Amber900
import com.example.ui.theme.Emerald100
import com.example.ui.theme.Emerald600
import com.example.ui.theme.Emerald900
import kotlin.math.roundToInt

@Composable
fun AddEditQuestionDialog(
    editingQuestion: QuestionItem?,
    onDismiss: () -> Unit,
    onSave: (
        id: Long?,
        text: String,
        classLevel: String,
        subject: String,
        topic: String,
        type: String,
        difficulty: String,
        marks: String,
        source: String,
        needsReview: Boolean,
        reviewReason: String
    ) -> Unit
) {
    var text by remember(editingQuestion) { mutableStateOf(editingQuestion?.questionText.orEmpty()) }
    var classLevel by remember(editingQuestion) { mutableStateOf(editingQuestion?.classLevel.orEmpty()) }
    var subject by remember(editingQuestion) { mutableStateOf(editingQuestion?.subject.orEmpty()) }
    var topic by remember(editingQuestion) { mutableStateOf(editingQuestion?.topic.orEmpty()) }
    var questionType by remember(editingQuestion) { mutableStateOf(editingQuestion?.questionType?.ifBlank { "Short Answer" } ?: "Short Answer") }
    var difficulty by remember(editingQuestion) { mutableStateOf(editingQuestion?.difficulty?.ifBlank { "Medium" } ?: "Medium") }
    var marks by remember(editingQuestion) { mutableStateOf(editingQuestion?.defaultMarks?.toString().orEmpty()) }
    var source by remember(editingQuestion) { mutableStateOf(editingQuestion?.sources?.firstOrNull() ?: "Manual Entry") }
    var needsReview by remember(editingQuestion) { mutableStateOf(editingQuestion?.needsReview ?: false) }
    var reviewReason by remember(editingQuestion) { mutableStateOf(editingQuestion?.reviewReason.orEmpty()) }

    val types = listOf("Short Answer", "Long Answer", "MCQ", "Grammar", "Writing / Composition")
    val diffs = listOf("Easy", "Medium", "Hard")

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (editingQuestion == null) "Add Question" else "Edit Question #${editingQuestion.id}") },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = text,
                    onValueChange = { text = it },
                    label = { Text("Question Text *") },
                    minLines = 3,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("question_text_input")
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = classLevel,
                        onValueChange = { classLevel = it },
                        label = { Text("Class") },
                        placeholder = { Text("Class 12") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = subject,
                        onValueChange = { subject = it },
                        label = { Text("Subject") },
                        placeholder = { Text("Physics") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = topic,
                        onValueChange = { topic = it },
                        label = { Text("Chapter / Topic") },
                        singleLine = true,
                        modifier = Modifier.weight(1.4f)
                    )
                    OutlinedTextField(
                        value = marks,
                        onValueChange = { marks = it },
                        label = { Text("Marks") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(0.8f)
                    )
                }
                Text("Question Type", style = MaterialTheme.typography.labelMedium)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    types.take(3).forEach { t ->
                        FilterChip(
                            selected = questionType == t,
                            onClick = { questionType = t },
                            label = { Text(t, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                }
                Text("Difficulty", style = MaterialTheme.typography.labelMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    diffs.forEach { d ->
                        FilterChip(
                            selected = difficulty == d,
                            onClick = { difficulty = d },
                            label = { Text(d) }
                        )
                    }
                }
                if (editingQuestion == null) {
                    OutlinedTextField(
                        value = source,
                        onValueChange = { source = it },
                        label = { Text("Source Tag") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Flag as Needs Review", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = needsReview, onCheckedChange = { needsReview = it })
                }
                if (needsReview) {
                    OutlinedTextField(
                        value = reviewReason,
                        onValueChange = { reviewReason = it },
                        label = { Text("Review Reason") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(
                        editingQuestion?.id,
                        text,
                        classLevel,
                        subject,
                        topic,
                        questionType,
                        difficulty,
                        marks,
                        source,
                        needsReview,
                        reviewReason
                    )
                    onDismiss()
                },
                enabled = text.isNotBlank(),
                modifier = Modifier.testTag("save_question_button")
            ) {
                Text(if (editingQuestion == null) "Save" else "Update")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
fun PasteQuestionsDialog(
    onDismiss: () -> Unit,
    onParse: (rawText: String, sourceName: String, subject: String, classLevel: String) -> Unit
) {
    var rawText by remember { mutableStateOf("") }
    var sourceName by remember { mutableStateOf("Pasted Paper") }
    var subject by remember { mutableStateOf("") }
    var classLevel by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Paste & Smart Extract") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Paste numbered questions (1., Q2., (a), etc.). Smart Sanitizer cleans prefixes, extracts marks like [5 Marks], splits OR questions, and detects duplicates.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = subject,
                        onValueChange = { subject = it },
                        label = { Text("Subject") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = classLevel,
                        onValueChange = { classLevel = it },
                        label = { Text("Class") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(
                    value = sourceName,
                    onValueChange = { sourceName = it },
                    label = { Text("Source Label") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = rawText,
                    onValueChange = { rawText = it },
                    label = { Text("Paste Questions") },
                    placeholder = { Text("1. State Ohm's Law and derive its relation. [3 Marks]\n2. Explain Faraday's laws of electromagnetic induction. [5 Marks]") },
                    minLines = 5,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("paste_questions_input")
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onParse(rawText, sourceName, subject, classLevel)
                    onDismiss()
                },
                enabled = rawText.isNotBlank(),
                modifier = Modifier.testTag("parse_pasted_button")
            ) {
                Text("Preview Extract")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
fun ImportPreviewDialog(
    preview: ImportPreviewState,
    onToggleItem: (Int) -> Unit,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Text("Pre-Import Review", style = MaterialTheme.typography.titleLarge)
                Text(
                    text = preview.filenames.joinToString(", "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        text = {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(bottom = 10.dp)
                ) {
                    MetadataPill("${preview.newCount} New", Emerald100, Emerald900)
                    MetadataPill("${preview.duplicateCount} Duplicates", Amber100, Amber900)
                    if (preview.droppedNoiseCount > 0) {
                        MetadataPill("${preview.droppedNoiseCount} Noise Removed")
                    }
                }
                HorizontalDivider()
                Spacer(Modifier.height(8.dp))
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(preview.items, key = { it.tempId }) { item ->
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                        ) {
                            Row(
                                verticalAlignment = Alignment.Top,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(10.dp)
                            ) {
                                Checkbox(
                                    checked = item.include,
                                    onCheckedChange = { onToggleItem(item.tempId) }
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        if (item.isDuplicate) {
                                            MetadataPill("DUPLICATE → Merge", Amber100, Amber900)
                                        } else {
                                            MetadataPill("NEW", Emerald100, Emerald900)
                                        }
                                        if (item.subject.isNotBlank()) MetadataPill(item.subject)
                                        if (item.topic.isNotBlank()) MetadataPill(item.topic)
                                    }
                                    Spacer(Modifier.height(4.dp))
                                    Text(
                                        text = item.questionText,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onConfirm,
                enabled = preview.items.any { it.include },
                modifier = Modifier.testTag("confirm_import_button")
            ) {
                Text("Import (${preview.items.count { it.include }})")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
fun AutoPickDialog(
    availableSubjects: List<String>,
    availableClasses: List<String>,
    onDismiss: () -> Unit,
    onConfirm: (AutoPickConfig) -> Unit
) {
    var selectedSubject by remember { mutableStateOf("") }
    var selectedClass by remember { mutableStateOf("") }
    var countText by remember { mutableStateOf("8") }
    var targetMarksText by remember { mutableStateOf("") }
    var preferRepeated by remember { mutableStateOf(true) }
    var spreadTopics by remember { mutableStateOf(true) }
    var excludeReview by remember { mutableStateOf(true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Auto-Pick Paper Builder") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    "Automatically select a balanced set of questions into your Paper Cart.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (availableSubjects.isNotEmpty()) {
                    Text("Subject (Optional)", style = MaterialTheme.typography.labelMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(
                            selected = selectedSubject.isEmpty(),
                            onClick = { selectedSubject = "" },
                            label = { Text("All") }
                        )
                        availableSubjects.take(3).forEach { s ->
                            FilterChip(
                                selected = selectedSubject == s,
                                onClick = { selectedSubject = s },
                                label = { Text(s) }
                            )
                        }
                    }
                }
                if (availableClasses.isNotEmpty()) {
                    Text("Class (Optional)", style = MaterialTheme.typography.labelMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(
                            selected = selectedClass.isEmpty(),
                            onClick = { selectedClass = "" },
                            label = { Text("All") }
                        )
                        availableClasses.take(3).forEach { c ->
                            FilterChip(
                                selected = selectedClass == c,
                                onClick = { selectedClass = c },
                                label = { Text(c) }
                            )
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = countText,
                        onValueChange = { countText = it },
                        label = { Text("Question Count") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = targetMarksText,
                        onValueChange = { targetMarksText = it },
                        label = { Text("Or Target Marks") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Prefer Most Repeated", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = preferRepeated, onCheckedChange = { preferRepeated = it })
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Spread Across Topics", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = spreadTopics, onCheckedChange = { spreadTopics = it })
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Exclude Needs Review", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = excludeReview, onCheckedChange = { excludeReview = it })
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onConfirm(
                        AutoPickConfig(
                            classLevel = selectedClass,
                            subject = selectedSubject,
                            count = countText.toIntOrNull() ?: 8,
                            targetMarks = targetMarksText.toDoubleOrNull(),
                            preferMostRepeated = preferRepeated,
                            spreadTopics = spreadTopics,
                            excludeNeedsReview = excludeReview
                        )
                    )
                    onDismiss()
                },
                modifier = Modifier.testTag("confirm_autopick_button")
            ) {
                Text("Auto-Pick to Cart")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
fun NearDuplicatesDialog(
    groups: List<DuplicateGroup>,
    onMergeGroup: (DuplicateGroup) -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Near-Duplicate Scanner") },
        text = {
            if (groups.isEmpty()) {
                Text(
                    "Your library looks clean — no near-duplicate groups were detected above the similarity threshold.",
                    style = MaterialTheme.typography.bodyMedium
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 380.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(groups, key = { it.primary.id }) { grp ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    MetadataPill(
                                        text = "${(grp.maxSimilarity * 100).roundToInt()}% Match",
                                        containerColor = Amber100,
                                        contentColor = Amber900
                                    )
                                    OutlinedButton(onClick = { onMergeGroup(grp) }) {
                                        Text("Merge (${grp.duplicates.size + 1})")
                                    }
                                }
                                Text(
                                    text = "Keep Q#${grp.primary.id} (x${grp.primary.frequency}): ${grp.primary.questionText}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.SemiBold
                                )
                                grp.duplicates.forEach { dup ->
                                    Text(
                                        text = "• Merge Q#${dup.id} (x${dup.frequency}): ${dup.questionText}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}

@Composable
fun CurationReportDialog(
    report: CurationReport,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Smart Curation Complete") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Questions Before: ${report.totalBefore}", style = MaterialTheme.typography.bodyMedium)
                Text("Questions After: ${report.totalAfter}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Emerald600)
                Text("Text Cleaned (OCR / Footers): ${report.questionsCleaned}", style = MaterialTheme.typography.bodyMedium)
                Text("Duplicates Merged: ${report.duplicatesMerged}", style = MaterialTheme.typography.bodyMedium)
                Text("Divider / Noise Rows Removed: ${report.dividersRemoved}", style = MaterialTheme.typography.bodyMedium)
                Text("Flagged for Review: ${report.needsReviewCount}", style = MaterialTheme.typography.bodyMedium)
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) { Text("Done") }
        }
    )
}
