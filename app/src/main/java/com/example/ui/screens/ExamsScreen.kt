package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Assignment
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.Grading
import androidx.compose.material.icons.filled.MoreTime
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material.icons.outlined.Quiz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.model.ExamSummary
import com.example.data.model.SubmissionWithAnswers
import com.example.domain.PaperExporter
import com.example.ui.components.EmptyStateCard
import com.example.ui.components.KpiStatTile
import com.example.ui.components.MetadataPill
import com.example.ui.theme.Amber100
import com.example.ui.theme.Amber600
import com.example.ui.theme.Amber900
import com.example.ui.theme.Emerald100
import com.example.ui.theme.Emerald600
import com.example.ui.theme.Emerald900
import com.example.ui.theme.Rose100
import com.example.ui.theme.Rose600
import com.example.ui.theme.Rose900
import com.example.ui.viewmodel.ActiveExamRoomState
import com.example.ui.viewmodel.ExamSubmissionsState
import com.example.ui.viewmodel.SquireWayUiState
import com.example.ui.viewmodel.SquireWayViewModel
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun ExamsScreen(
    uiState: SquireWayUiState,
    viewModel: SquireWayViewModel,
    onNavigateToCart: () -> Unit
) {
    // Sub-screen 1: Student Exam Room
    uiState.activeExamRoom?.let { room ->
        ExamRoomSubScreen(
            room = room,
            onBack = { viewModel.closeExamRoom() },
            onSubmit = { name, roll, section, secs, answers ->
                viewModel.submitExamRoom(room.exam.id, name, roll, section, secs, answers)
            }
        )
        return
    }

    // Sub-screen 2: Submissions & Grading Studio
    uiState.activeExamSubmissions?.let { subsState ->
        ExamSubmissionsSubScreen(
            state = subsState,
            onBack = { viewModel.closeExamSubmissions() },
            onExportCsv = { viewModel.exportMarksheetCsv() },
            onPublishGrade = { subId, marksMap, feedbackMap, overall ->
                viewModel.publishSubmissionGrade(subId, marksMap, feedbackMap, overall)
            }
        )
        return
    }

    // Main Exams Dashboard
    var statusFilter by remember { mutableStateOf("all") }
    val filteredExams = remember(uiState.exams, statusFilter) {
        when (statusFilter) {
            "active" -> uiState.exams.filter { it.status == "active" }
            "closed" -> uiState.exams.filter { it.status == "closed" }
            else -> uiState.exams
        }
    }

    val totalSubs = uiState.exams.sumOf { it.submissionsCount }
    val activeCount = uiState.exams.count { it.status == "active" }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                KpiStatTile("Exams", uiState.exams.size.toString(), MaterialTheme.colorScheme.primary, Modifier.weight(1f))
                KpiStatTile("Active", activeCount.toString(), Emerald600, Modifier.weight(1f))
                KpiStatTile("Submitted", totalSubs.toString(), MaterialTheme.colorScheme.secondary, Modifier.weight(1f))
                KpiStatTile("Pending", uiState.totalPendingGrading.toString(), Amber600, Modifier.weight(1f))
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("all" to "All", "active" to "Active", "closed" to "Closed").forEach { (key, label) ->
                    FilterChip(
                        selected = statusFilter == key,
                        onClick = { statusFilter = key },
                        label = { Text(label) },
                        modifier = Modifier.testTag("exam_filter_$key")
                    )
                }
            }
        }

        if (filteredExams.isEmpty()) {
            item {
                EmptyStateCard(
                    icon = Icons.Outlined.Quiz,
                    title = "No digital exams published yet",
                    subtitle = "Assemble questions in the Paper Cart and tap \"Publish as Digital Exam\" to launch a timed exam & grading studio."
                )
            }
        } else {
            items(filteredExams, key = { it.id }) { exam ->
                ExamDashboardCard(
                    exam = exam,
                    isAdmin = uiState.userRole == "admin",
                    onToggleStatus = { viewModel.toggleExamStatus(exam.id) },
                    onTakeExam = { viewModel.openExamRoom(exam) },
                    onOpenSubmissions = { viewModel.openExamSubmissions(exam) },
                    onCloneToCart = { viewModel.cloneExamToCart(exam, onNavigateToCart) },
                    onExtendDeadline = { viewModel.extendExamDeadline(exam.id, 24) },
                    onDelete = { viewModel.deleteExam(exam.id) }
                )
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }
}

@Composable
private fun ExamDashboardCard(
    exam: ExamSummary,
    isAdmin: Boolean,
    onToggleStatus: () -> Unit,
    onTakeExam: () -> Unit,
    onOpenSubmissions: () -> Unit,
    onCloneToCart: () -> Unit,
    onExtendDeadline: () -> Unit,
    onDelete: () -> Unit
) {
    val dateFormatter = remember { SimpleDateFormat("dd MMM, HH:mm", Locale.getDefault()) }
    val isClosed = exam.status != "active"
    val isExpired = System.currentTimeMillis() > exam.deadlineMillis

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("exam_card_${exam.id}")
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    MetadataPill(
                        exam.examCode,
                        MaterialTheme.colorScheme.primaryContainer,
                        MaterialTheme.colorScheme.onPrimaryContainer
                    )
                    if (exam.pendingGradingCount > 0) {
                        MetadataPill("${exam.pendingGradingCount} Pending", Amber100, Amber900)
                    } else if (exam.submissionsCount > 0) {
                        MetadataPill("All Graded", Emerald100, Emerald900)
                    }
                }
                Surface(
                    onClick = onToggleStatus,
                    shape = RoundedCornerShape(20.dp),
                    color = if (isClosed) MaterialTheme.colorScheme.surfaceVariant else Emerald100
                ) {
                    Text(
                        text = if (isClosed) "CLOSED" else "ACTIVE",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (isClosed) MaterialTheme.colorScheme.onSurfaceVariant else Emerald900,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(exam.title, style = MaterialTheme.typography.titleMedium)
                Text(
                    text = listOf(exam.classLevel, exam.subject.ifBlank { "General" }, "${exam.questionsCount} Qs", "${PaperExporter.formatMarks(exam.totalMarks)} pts")
                        .filter { it.isNotBlank() }
                        .joinToString(" • "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "Duration: ${exam.durationMinutes} min  •  ${if (isExpired) "Expired" else "Due"}: ${dateFormatter.format(Date(exam.deadlineMillis))}",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isExpired) Rose600 else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = onOpenSubmissions,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.testTag("grade_exam_${exam.id}")
                ) {
                    Icon(Icons.Filled.Grading, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("Grade (${exam.submissionsCount})")
                }
                FilledTonalButton(
                    onClick = onTakeExam,
                    enabled = !isClosed,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.testTag("take_exam_${exam.id}")
                ) {
                    Icon(Icons.Filled.PlayArrow, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Take Exam")
                }
                OutlinedButton(
                    onClick = onCloneToCart,
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Icon(Icons.Filled.ContentCopy, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Clone → Cart")
                }
                OutlinedButton(
                    onClick = onExtendDeadline,
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Icon(Icons.Filled.MoreTime, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("+24h")
                }
                if (isAdmin) {
                    IconButton(onClick = onDelete) {
                        Icon(Icons.Filled.Delete, contentDescription = "Delete Exam", tint = Rose600)
                    }
                }
            }
        }
    }
}

@Composable
private fun ExamRoomSubScreen(
    room: ActiveExamRoomState,
    onBack: () -> Unit,
    onSubmit: (studentName: String, rollNumber: String, section: String, timeTakenSec: Int, answers: Map<Long, String>) -> Unit
) {
    BackHandler(onBack = onBack)

    var studentName by remember { mutableStateOf("") }
    var rollNumber by remember { mutableStateOf("") }
    var section by remember { mutableStateOf("") }
    var elapsedSeconds by remember { mutableIntStateOf(0) }
    val answers = remember(room.exam.id) { mutableStateMapOf<Long, String>() }

    val totalDurationSec = room.exam.durationMinutes * 60
    LaunchedEffect(room.exam.id) {
        while (true) {
            delay(1000L)
            elapsedSeconds++
        }
    }
    val remaining = (totalDurationSec - elapsedSeconds).coerceAtLeast(0)
    val remMins = remaining / 60
    val remSecs = remaining % 60

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.cd_back))
                    }
                    Column {
                        Text(room.exam.title, style = MaterialTheme.typography.titleMedium)
                        Text(
                            "${room.exam.examCode} • ${PaperExporter.formatMarks(room.exam.totalMarks)} Marks",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (remaining < 300) Rose100 else MaterialTheme.colorScheme.primaryContainer
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(
                            Icons.Filled.Timer,
                            contentDescription = "Remaining time",
                            tint = if (remaining < 300) Rose900 else MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = String.format(Locale.US, "%02d:%02d", remMins, remSecs),
                            style = MaterialTheme.typography.labelLarge,
                            color = if (remaining < 300) Rose900 else MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                }
            }
        }

        // Student Identity Card
        item {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Student Details", style = MaterialTheme.typography.titleSmall)
                    OutlinedTextField(
                        value = studentName,
                        onValueChange = { studentName = it },
                        label = { Text("Full Name *") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("student_name_input")
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = rollNumber,
                            onValueChange = { rollNumber = it },
                            label = { Text("Roll Number *") },
                            singleLine = true,
                            modifier = Modifier
                                .weight(1.2f)
                                .testTag("student_roll_input")
                        )
                        OutlinedTextField(
                            value = section,
                            onValueChange = { section = it },
                            label = { Text("Section") },
                            placeholder = { Text("A") },
                            singleLine = true,
                            modifier = Modifier.weight(0.8f)
                        )
                    }
                    if (room.exam.instructions.isNotBlank()) {
                        Text(
                            text = room.exam.instructions,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        items(room.questions, key = { it.id }) { q ->
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (q.sectionTitle.isNotBlank()) {
                        MetadataPill(
                            q.sectionTitle,
                            MaterialTheme.colorScheme.primaryContainer,
                            MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Text(
                            text = "Q${q.questionOrder}. ${q.questionText}",
                            style = MaterialTheme.typography.bodyLarge,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(Modifier.width(8.dp))
                        MetadataPill("${PaperExporter.formatMarks(q.marks)} pts", Emerald100, Emerald900)
                    }
                    OutlinedTextField(
                        value = answers[q.id].orEmpty(),
                        onValueChange = { answers[q.id] = it },
                        label = { Text("Your Answer") },
                        minLines = 3,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }

        item {
            Button(
                onClick = { onSubmit(studentName, rollNumber, section, elapsedSeconds, answers.toMap()) },
                enabled = studentName.isNotBlank() && rollNumber.isNotBlank(),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .testTag("submit_exam_answers_button")
            ) {
                Icon(Icons.Filled.Assignment, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Submit Answer Sheet")
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun ExamSubmissionsSubScreen(
    state: ExamSubmissionsState,
    onBack: () -> Unit,
    onExportCsv: () -> Unit,
    onPublishGrade: (Long, Map<Long, Double>, Map<Long, String>, String) -> Unit
) {
    BackHandler(onBack = onBack)

    var gradingTarget by remember { mutableStateOf<SubmissionWithAnswers?>(null) }
    var filterStatus by remember { mutableStateOf("all") }

    val filtered = remember(state.submissions, filterStatus) {
        when (filterStatus) {
            "pending" -> state.submissions.filter { it.status != "graded" }
            "graded" -> state.submissions.filter { it.status == "graded" }
            else -> state.submissions
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.cd_back))
                    }
                    Column {
                        Text(state.exam.title, style = MaterialTheme.typography.titleMedium)
                        Text(
                            "${state.exam.examCode} • ${PaperExporter.formatMarks(state.exam.totalMarks)} Marks",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                FilledTonalButton(
                    onClick = onExportCsv,
                    enabled = state.submissions.isNotEmpty(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.testTag("export_marksheet_csv_button")
                ) {
                    Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("CSV")
                }
            }
        }

        // Class Stats Strip
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                KpiStatTile("Total", state.stats.totalSubmissions.toString(), MaterialTheme.colorScheme.primary, Modifier.weight(1f))
                KpiStatTile("Pending", state.stats.pendingCount.toString(), Amber600, Modifier.weight(1f))
                KpiStatTile(
                    "Avg",
                    if (state.stats.gradedCount > 0) "${state.stats.averagePercentage}%" else "—",
                    Emerald600,
                    Modifier.weight(1f)
                )
                KpiStatTile(
                    "Pass",
                    if (state.stats.gradedCount > 0) "${state.stats.passRate}%" else "—",
                    MaterialTheme.colorScheme.secondary,
                    Modifier.weight(1f)
                )
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("all" to "All", "pending" to "Pending", "graded" to "Graded").forEach { (k, label) ->
                    FilterChip(
                        selected = filterStatus == k,
                        onClick = { filterStatus = k },
                        label = { Text(label) }
                    )
                }
            }
        }

        if (filtered.isEmpty()) {
            item {
                EmptyStateCard(
                    icon = Icons.Filled.EditNote,
                    title = "No student submissions yet",
                    subtitle = "Use \"Take Exam\" on the Exams tab to record a student attempt and test interactive grading."
                )
            }
        } else {
            items(filtered, key = { it.id }) { sub ->
                val isGraded = sub.status == "graded"
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(sub.studentName, style = MaterialTheme.typography.titleSmall)
                                MetadataPill(sub.rollNumber)
                                if (sub.section.isNotBlank()) MetadataPill("Sec ${sub.section}")
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                MetadataPill(
                                    if (isGraded) "Graded" else "Pending Evaluation",
                                    if (isGraded) Emerald100 else Amber100,
                                    if (isGraded) Emerald900 else Amber900
                                )
                                if (isGraded && sub.totalScore != null) {
                                    Text(
                                        text = "${PaperExporter.formatMarks(sub.totalScore)} / ${PaperExporter.formatMarks(sub.totalMarks)}",
                                        style = MaterialTheme.typography.labelLarge,
                                        color = Emerald600
                                    )
                                }
                            }
                        }
                        Button(
                            onClick = { gradingTarget = sub },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.testTag("open_grade_dialog_${sub.id}")
                        ) {
                            Text(if (isGraded) "Review" else "Grade")
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }

    gradingTarget?.let { target ->
        GradeSubmissionDialog(
            submission = target,
            onDismiss = { gradingTarget = null },
            onPublish = { marksMap, fbMap, overall ->
                onPublishGrade(target.id, marksMap, fbMap, overall)
                gradingTarget = null
            }
        )
    }
}

@Composable
private fun GradeSubmissionDialog(
    submission: SubmissionWithAnswers,
    onDismiss: () -> Unit,
    onPublish: (Map<Long, Double>, Map<Long, String>, String) -> Unit
) {
    val marksTextMap = remember(submission.id) {
        mutableStateMapOf<Long, String>().apply {
            submission.answers.forEach { a ->
                put(a.answerId, a.marksAwarded?.let { PaperExporter.formatMarks(it) }.orEmpty())
            }
        }
    }
    val feedbackMap = remember(submission.id) {
        mutableStateMapOf<Long, String>().apply {
            submission.answers.forEach { a -> put(a.answerId, a.teacherFeedback) }
        }
    }
    var overallFeedback by remember(submission.id) { mutableStateOf(submission.overallFeedback) }

    val liveTotal = submission.answers.sumOf { a ->
        (marksTextMap[a.answerId]?.toDoubleOrNull() ?: 0.0).coerceIn(0.0, a.maxMarks)
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Text("Grade: ${submission.studentName}", style = MaterialTheme.typography.titleMedium)
                Text(
                    text = "Roll ${submission.rollNumber} • Live Score: ${PaperExporter.formatMarks(liveTotal)} / ${PaperExporter.formatMarks(submission.totalMarks)}",
                    style = MaterialTheme.typography.labelMedium,
                    color = Emerald600
                )
            }
        },
        text = {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 380.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(submission.answers, key = { it.answerId }) { ans ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                    ) {
                        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "Q${ans.questionOrder}. ${ans.questionText}",
                                style = MaterialTheme.typography.labelLarge
                            )
                            Text(
                                text = ans.typedAnswer.ifBlank { "(No answer submitted)" },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedTextField(
                                    value = marksTextMap[ans.answerId].orEmpty(),
                                    onValueChange = { marksTextMap[ans.answerId] = it },
                                    label = { Text("Marks / ${PaperExporter.formatMarks(ans.maxMarks)}") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    modifier = Modifier.width(120.dp)
                                )
                                OutlinedTextField(
                                    value = feedbackMap[ans.answerId].orEmpty(),
                                    onValueChange = { feedbackMap[ans.answerId] = it },
                                    label = { Text("Comment") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                }
                item {
                    HorizontalDivider()
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = overallFeedback,
                        onValueChange = { overallFeedback = it },
                        label = { Text("Overall Evaluation Feedback") },
                        minLines = 2,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val parsedMarks = submission.answers.associate { a ->
                        a.answerId to (marksTextMap[a.answerId]?.toDoubleOrNull() ?: 0.0).coerceIn(0.0, a.maxMarks)
                    }
                    onPublish(parsedMarks, feedbackMap.toMap(), overallFeedback)
                },
                modifier = Modifier.testTag("publish_grade_button")
            ) {
                Text("Publish Grade")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
