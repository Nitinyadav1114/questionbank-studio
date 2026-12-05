package com.example.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.PlaylistAdd
import androidx.compose.material.icons.filled.RocketLaunch
import androidx.compose.material.icons.outlined.ShoppingBag
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.model.CartItem
import com.example.domain.PaperExporter
import com.example.ui.components.EmptyStateCard
import com.example.ui.components.KpiStatTile
import com.example.ui.theme.Emerald600
import com.example.ui.theme.Rose600
import com.example.ui.viewmodel.SquireWayUiState
import com.example.ui.viewmodel.SquireWayViewModel

@Composable
fun CartScreen(
    uiState: SquireWayUiState,
    viewModel: SquireWayViewModel,
    onNavigateToExams: () -> Unit
) {
    var showHeaderConfig by remember { mutableStateOf(false) }
    var showPublishExamDialog by remember { mutableStateOf(false) }
    var showClearConfirm by remember { mutableStateOf(false) }

    val questionNumbers = remember(uiState.cart) {
        var q = 0
        uiState.cart.map { item ->
            if (item.itemType == "section") 0 else ++q
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Summary KPIs
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                KpiStatTile("Questions", uiState.cartQuestionCount.toString(), MaterialTheme.colorScheme.primary, Modifier.weight(1f))
                KpiStatTile("Sections", uiState.cartSectionCount.toString(), MaterialTheme.colorScheme.secondary, Modifier.weight(1f))
                KpiStatTile("Total Marks", PaperExporter.formatMarks(uiState.cartTotalMarks), Emerald600, Modifier.weight(1f))
            }
        }

        // Paper Header & Template Config Card
        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Paper Layout & Header", style = MaterialTheme.typography.titleMedium)
                            Text(
                                text = if (uiState.useTemplate) "Default Page: A4, 0.5\" margins, double border & watermark" else "Standard Normal: Letter, 1\" margins",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = { showHeaderConfig = !showHeaderConfig }) {
                            Icon(
                                imageVector = if (showHeaderConfig) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                                contentDescription = "Toggle Paper Header Options"
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = uiState.useTemplate,
                            onClick = { viewModel.setUseTemplate(true) },
                            label = { Text("Squire Template (A4)") },
                            modifier = Modifier.testTag("template_default_chip")
                        )
                        FilterChip(
                            selected = !uiState.useTemplate,
                            onClick = { viewModel.setUseTemplate(false) },
                            label = { Text("Normal (Letter)") },
                            modifier = Modifier.testTag("template_normal_chip")
                        )
                    }

                    AnimatedVisibility(visible = showHeaderConfig) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text("Include School Header", style = MaterialTheme.typography.bodyMedium)
                                Switch(
                                    checked = uiState.paperHeader.showHeader,
                                    onCheckedChange = { checked -> viewModel.updatePaperHeader { it.copy(showHeader = checked) } }
                                )
                            }
                            OutlinedTextField(
                                value = uiState.paperHeader.instituteName,
                                onValueChange = { v -> viewModel.updatePaperHeader { it.copy(instituteName = v) } },
                                label = { Text("Institute Name") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = uiState.paperHeader.examTitle,
                                onValueChange = { v -> viewModel.updatePaperHeader { it.copy(examTitle = v) } },
                                label = { Text("Paper / Exam Title") },
                                placeholder = { Text("Mid-Term Physics Examination") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = uiState.paperHeader.classSubject,
                                    onValueChange = { v -> viewModel.updatePaperHeader { it.copy(classSubject = v) } },
                                    label = { Text("Class & Subject") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1.3f)
                                )
                                OutlinedTextField(
                                    value = uiState.paperHeader.timeAllowed,
                                    onValueChange = { v -> viewModel.updatePaperHeader { it.copy(timeAllowed = v) } },
                                    label = { Text("Time Allowed") },
                                    placeholder = { Text("3 Hours") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            OutlinedTextField(
                                value = uiState.paperHeader.instructions,
                                onValueChange = { v -> viewModel.updatePaperHeader { it.copy(instructions = v) } },
                                label = { Text("General Instructions") },
                                minLines = 2,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                }
            }
        }

        // Toolbar: Add Section & Clear
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                FilledTonalButton(
                    onClick = { viewModel.addSectionDivider() },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.testTag("add_section_button")
                ) {
                    Icon(Icons.Filled.PlaylistAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Add Section Divider")
                }
                if (uiState.cart.isNotEmpty()) {
                    TextButton(onClick = { showClearConfirm = true }) {
                        Icon(Icons.Filled.DeleteSweep, contentDescription = null, tint = Rose600, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Clear", color = Rose600)
                    }
                }
            }
        }

        // Cart Items
        if (uiState.cart.isEmpty()) {
            item {
                EmptyStateCard(
                    icon = Icons.Outlined.ShoppingBag,
                    title = "Your Question Cart is empty",
                    subtitle = "Tap \"Add to Cart\" on questions in the Library or use Auto-Pick to assemble your paper."
                )
            }
        } else {
            itemsIndexed(uiState.cart, key = { _, item -> item.uid }) { index, item ->
                if (item.itemType == "section") {
                    CartSectionCard(
                        item = item,
                        canMoveUp = index > 0,
                        canMoveDown = index < uiState.cart.lastIndex,
                        onTitleChange = { viewModel.updateSectionTitle(item.uid, it) },
                        onMoveUp = { viewModel.moveCartItem(index, -1) },
                        onMoveDown = { viewModel.moveCartItem(index, 1) },
                        onRemove = { viewModel.removeCartItem(item.uid) }
                    )
                } else {
                    CartQuestionCard(
                        item = item,
                        number = questionNumbers[index],
                        canMoveUp = index > 0,
                        canMoveDown = index < uiState.cart.lastIndex,
                        onMarksChange = { viewModel.updateCartItemMarks(item.uid, it) },
                        onMoveUp = { viewModel.moveCartItem(index, -1) },
                        onMoveDown = { viewModel.moveCartItem(index, 1) },
                        onRemove = { viewModel.removeCartItem(item.uid) }
                    )
                }
            }

            // Export & Publish Actions Panel
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Compile & Publish Paper", style = MaterialTheme.typography.titleMedium)
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Button(
                                onClick = { viewModel.exportCartDocument("docx") },
                                enabled = uiState.cartQuestionCount > 0,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("export_docx_button")
                            ) {
                                Icon(Icons.Filled.Description, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Word .docx")
                            }
                            Button(
                                onClick = { viewModel.exportCartDocument("pdf") },
                                enabled = uiState.cartQuestionCount > 0,
                                colors = ButtonDefaults.buttonColors(containerColor = Rose600),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("export_pdf_button")
                            ) {
                                Icon(Icons.Filled.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Export PDF")
                            }
                        }
                        OutlinedButton(
                            onClick = { showPublishExamDialog = true },
                            enabled = uiState.cartQuestionCount > 0,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("publish_digital_exam_button")
                        ) {
                            Icon(Icons.Filled.RocketLaunch, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Publish as Digital Exam")
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }

    if (showClearConfirm) {
        AlertDialog(
            onDismissRequest = { showClearConfirm = false },
            title = { Text("Clear Question Cart?") },
            text = { Text("Remove all questions and section dividers from your current paper?") },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.clearCart()
                        showClearConfirm = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Rose600)
                ) { Text("Clear") }
            },
            dismissButton = {
                TextButton(onClick = { showClearConfirm = false }) { Text("Cancel") }
            }
        )
    }

    if (showPublishExamDialog) {
        PublishExamDialog(
            uiState = uiState,
            onDismiss = { showPublishExamDialog = false },
            onPublish = { title, subj, cls, inst, dur, hrs, instr, eqMarks ->
                viewModel.publishExamFromCart(
                    title = title,
                    subject = subj,
                    classLevel = cls,
                    instituteName = inst,
                    durationMinutes = dur,
                    deadlineHoursFromNow = hrs,
                    instructions = instr,
                    equalMarksPerQuestion = eqMarks,
                    onCreated = {
                        showPublishExamDialog = false
                        onNavigateToExams()
                    }
                )
            }
        )
    }
}

@Composable
private fun CartSectionCard(
    item: CartItem,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    onTitleChange: (String) -> Unit,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
    onRemove: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = item.sectionTitle,
                onValueChange = onTitleChange,
                label = { Text("Section Header") },
                singleLine = true,
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = onMoveUp, enabled = canMoveUp) {
                Icon(Icons.Filled.ArrowUpward, contentDescription = stringResource(R.string.cd_move_up))
            }
            IconButton(onClick = onMoveDown, enabled = canMoveDown) {
                Icon(Icons.Filled.ArrowDownward, contentDescription = stringResource(R.string.cd_move_down))
            }
            IconButton(onClick = onRemove) {
                Icon(Icons.Filled.Close, contentDescription = stringResource(R.string.cd_remove_item), tint = Rose600)
            }
        }
    }
}

@Composable
private fun CartQuestionCard(
    item: CartItem,
    number: Int,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    onMarksChange: (String) -> Unit,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
    onRemove: () -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    var marksInput by remember(item.uid, item.marks) {
        mutableStateOf(item.marks?.let { PaperExporter.formatMarks(it) }.orEmpty())
    }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .background(MaterialTheme.colorScheme.primaryContainer, CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = number.toString(),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = item.questionText,
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = if (expanded) Int.MAX_VALUE else 3,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (item.questionText.length > 90) {
                        TextButton(onClick = { expanded = !expanded }, contentPadding = PaddingValues(0.dp)) {
                            Text(if (expanded) "Show less" else "Show full", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                OutlinedTextField(
                    value = marksInput,
                    onValueChange = {
                        marksInput = it
                        onMarksChange(it)
                    },
                    label = { Text("Marks") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.width(104.dp)
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onMoveUp, enabled = canMoveUp) {
                        Icon(Icons.Filled.ArrowUpward, contentDescription = stringResource(R.string.cd_move_up))
                    }
                    IconButton(onClick = onMoveDown, enabled = canMoveDown) {
                        Icon(Icons.Filled.ArrowDownward, contentDescription = stringResource(R.string.cd_move_down))
                    }
                    IconButton(onClick = onRemove) {
                        Icon(Icons.Filled.Close, contentDescription = stringResource(R.string.cd_remove_item), tint = Rose600)
                    }
                }
            }
        }
    }
}

@Composable
private fun PublishExamDialog(
    uiState: SquireWayUiState,
    onDismiss: () -> Unit,
    onPublish: (
        title: String,
        subject: String,
        classLevel: String,
        institute: String,
        durationMinutes: Int,
        deadlineHours: Int,
        instructions: String,
        equalMarks: Double?
    ) -> Unit
) {
    val firstQ = uiState.cart.firstOrNull { it.itemType != "section" }
    var title by remember {
        mutableStateOf(
            uiState.paperHeader.examTitle.ifBlank {
                if (!firstQ?.subject.isNullOrBlank()) "${firstQ?.subject} Digital Exam" else "Squire Way Digital Exam"
            }
        )
    }
    var subject by remember { mutableStateOf(firstQ?.subject.orEmpty().ifBlank { "General" }) }
    var classLevel by remember { mutableStateOf(firstQ?.classLevel.orEmpty()) }
    var institute by remember { mutableStateOf(uiState.paperHeader.instituteName.ifBlank { "The Squire's Way" }) }
    var duration by remember { mutableStateOf("60") }
    var deadlineHours by remember { mutableStateOf("48") }
    var instructions by remember { mutableStateOf(uiState.paperHeader.instructions) }
    var useCustomMarks by remember { mutableStateOf(true) }
    var equalMarks by remember { mutableStateOf("5") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Publish Digital Exam") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Exam Title *") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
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
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = duration,
                        onValueChange = { duration = it },
                        label = { Text("Duration (min)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = deadlineHours,
                        onValueChange = { deadlineHours = it },
                        label = { Text("Open For (hrs)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Use Cart per-question marks", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = useCustomMarks, onCheckedChange = { useCustomMarks = it })
                }
                if (!useCustomMarks) {
                    OutlinedTextField(
                        value = equalMarks,
                        onValueChange = { equalMarks = it },
                        label = { Text("Equal Marks / Question") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                OutlinedTextField(
                    value = instructions,
                    onValueChange = { instructions = it },
                    label = { Text("Student Instructions") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onPublish(
                        title,
                        subject,
                        classLevel,
                        institute,
                        duration.toIntOrNull() ?: 60,
                        deadlineHours.toIntOrNull() ?: 48,
                        instructions,
                        if (useCustomMarks) null else (equalMarks.toDoubleOrNull() ?: 5.0)
                    )
                },
                enabled = title.isNotBlank(),
                modifier = Modifier.testTag("confirm_publish_exam_button")
            ) {
                Text("Publish Exam")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
