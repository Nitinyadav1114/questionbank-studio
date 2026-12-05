package com.example.data.local

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey
import kotlinx.serialization.Serializable

@Entity(
    tableName = "questions",
    indices = [Index(value = ["normalizedText"], unique = true)]
)
data class QuestionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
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
    val sourcesJson: String = "[]",
    val updatedByName: String = "Admin",
    val approvedByName: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "exams",
    indices = [Index(value = ["examCode"], unique = true)]
)
data class ExamEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val examCode: String,
    val title: String,
    val subject: String = "",
    val classLevel: String = "",
    val instituteName: String = "The Squire's Way",
    val durationMinutes: Int = 60,
    val deadlineMillis: Long,
    val instructions: String = "",
    val totalMarks: Double = 0.0,
    val status: String = "active",
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "exam_questions",
    foreignKeys = [
        ForeignKey(
            entity = ExamEntity::class,
            parentColumns = ["id"],
            childColumns = ["examId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index(value = ["examId"])]
)
data class ExamQuestionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val examId: Long,
    val sourceQuestionId: Long? = null,
    val questionText: String,
    val marks: Double = 1.0,
    val questionOrder: Int = 1,
    val sectionTitle: String = ""
)

@Entity(
    tableName = "submissions",
    foreignKeys = [
        ForeignKey(
            entity = ExamEntity::class,
            parentColumns = ["id"],
            childColumns = ["examId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index(value = ["examId"])]
)
data class SubmissionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val examId: Long,
    val studentName: String,
    val rollNumber: String,
    val section: String = "",
    val status: String = "submitted",
    val totalScore: Double? = null,
    val overallFeedback: String = "",
    val timeTakenSeconds: Int = 0,
    val submittedAt: Long = System.currentTimeMillis(),
    val gradedAt: Long? = null
)

@Entity(
    tableName = "submission_answers",
    foreignKeys = [
        ForeignKey(
            entity = SubmissionEntity::class,
            parentColumns = ["id"],
            childColumns = ["submissionId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index(value = ["submissionId"]), Index(value = ["examQuestionId"])]
)
data class SubmissionAnswerEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val submissionId: Long,
    val examQuestionId: Long,
    val typedAnswer: String = "",
    val marksAwarded: Double? = null,
    val teacherFeedback: String = ""
)

@Entity(tableName = "audit_logs")
data class AuditLogEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val actorName: String = "Admin",
    val actorRole: String = "admin",
    val category: String,
    val action: String,
    val summary: String,
    val createdAt: Long = System.currentTimeMillis()
)
