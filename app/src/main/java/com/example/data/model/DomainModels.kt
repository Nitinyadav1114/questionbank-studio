package com.example.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

enum class ThemePreference(val label: String) {
    SYSTEM("Auto"),
    LIGHT("Light"),
    DARK("Dark")
}

enum class SortOption(val label: String) {
    RECENT("Recent"),
    FREQUENCY("Most Repeated"),
    MARKS("Marks"),
    SUBJECT("Subject")
}

@Serializable
data class QuestionItem(
    val id: Long = 0L,
    val questionText: String,
    val normalizedText: String,
    val classLevel: String = "",
    val subject: String = "",
    val topic: String = "",
    val questionType: String = "Short Answer",
    val difficulty: String = "Medium",
    val defaultMarks: Double? = null,
    val needsReview: Boolean = false,
    val reviewReason: String = "",
    val frequency: Int = 1,
    val sources: List<String> = emptyList(),
    val updatedByName: String = "Admin",
    val approvedByName: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class CartItem(
    val uid: String,
    val itemType: String = "question", // "question" or "section"
    val questionId: Long? = null,
    val questionText: String = "",
    val sectionTitle: String = "",
    val classLevel: String = "",
    val subject: String = "",
    val topic: String = "",
    val marks: Double? = null
)

@Serializable
data class PaperHeaderConfig(
    val instituteName: String = "The Squire's Way",
    val examTitle: String = "",
    val classSubject: String = "",
    val timeAllowed: String = "",
    val maxMarks: Double? = null,
    val instructions: String = "1. All questions are compulsory.\n2. Marks are indicated against each question.",
    val showHeader: Boolean = true
)

data class ParsedQuestionDraft(
    val tempId: Int,
    val questionText: String,
    val normalizedText: String,
    val classLevel: String = "",
    val subject: String = "",
    val topic: String = "",
    val questionType: String = "Short Answer",
    val difficulty: String = "Medium",
    val defaultMarks: Double? = null,
    val needsReview: Boolean = false,
    val reviewReason: String = "",
    val sourceFilename: String = "Uploaded File",
    val isDuplicate: Boolean = false,
    val existingFrequency: Int = 0,
    val include: Boolean = true
)

data class ImportPreviewState(
    val filenames: List<String>,
    val items: List<ParsedQuestionDraft>,
    val droppedNoiseCount: Int
) {
    val newCount: Int get() = items.count { it.include && !it.isDuplicate }
    val duplicateCount: Int get() = items.count { it.include && it.isDuplicate }
    val reviewCount: Int get() = items.count { it.include && it.needsReview }
}

data class DuplicateGroup(
    val primary: QuestionItem,
    val duplicates: List<QuestionItem>,
    val maxSimilarity: Double
)

data class CurationReport(
    val totalBefore: Int,
    val totalAfter: Int,
    val dividersRemoved: Int,
    val duplicatesMerged: Int,
    val questionsCleaned: Int,
    val needsReviewCount: Int
)

data class AutoPickConfig(
    val classLevel: String = "",
    val subject: String = "",
    val questionType: String = "",
    val difficulty: String = "",
    val count: Int? = 10,
    val targetMarks: Double? = null,
    val preferMostRepeated: Boolean = true,
    val spreadTopics: Boolean = true,
    val excludeNeedsReview: Boolean = true
)

data class ExamSummary(
    val id: Long,
    val examCode: String,
    val title: String,
    val subject: String,
    val classLevel: String,
    val instituteName: String,
    val durationMinutes: Int,
    val deadlineMillis: Long,
    val instructions: String,
    val totalMarks: Double,
    val status: String,
    val createdAt: Long,
    val questionsCount: Int,
    val submissionsCount: Int,
    val pendingGradingCount: Int
)

data class ExamDetailQuestion(
    val id: Long,
    val sourceQuestionId: Long?,
    val questionText: String,
    val marks: Double,
    val questionOrder: Int,
    val sectionTitle: String
)

data class SubmissionWithAnswers(
    val id: Long,
    val examId: Long,
    val studentName: String,
    val rollNumber: String,
    val section: String,
    val status: String,
    val totalScore: Double?,
    val totalMarks: Double,
    val overallFeedback: String,
    val timeTakenSeconds: Int,
    val submittedAt: Long,
    val gradedAt: Long?,
    val answers: List<GradedAnswerDetail>
)

data class GradedAnswerDetail(
    val answerId: Long,
    val examQuestionId: Long,
    val questionOrder: Int,
    val sectionTitle: String,
    val questionText: String,
    val maxMarks: Double,
    val typedAnswer: String,
    val marksAwarded: Double?,
    val teacherFeedback: String
)

data class ExamClassStats(
    val totalSubmissions: Int,
    val pendingCount: Int,
    val gradedCount: Int,
    val averageScore: Double,
    val averagePercentage: Int,
    val highestScore: Double,
    val passRate: Int
)

@Serializable
data class BackupQuestionRecord(
    @SerialName("question_text") val questionText: String = "",
    @SerialName("class_level") val classLevel: String = "",
    val subject: String = "",
    val topic: String = "",
    @SerialName("question_type") val questionType: String = "Short Answer",
    val difficulty: String = "Medium",
    @SerialName("default_marks") val defaultMarks: Double? = null,
    @SerialName("needs_review") val needsReview: Boolean = false,
    @SerialName("review_reason") val reviewReason: String = "",
    val frequency: Int = 1,
    val sources: List<String> = emptyList()
)

@Serializable
data class LibraryBackupPayload(
    val app: String = "Squire Way Question Bank",
    @SerialName("exported_at") val exportedAt: String = "",
    @SerialName("total_questions") val totalQuestions: Int = 0,
    val questions: List<BackupQuestionRecord> = emptyList()
)
