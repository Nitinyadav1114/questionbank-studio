package com.example.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface QuestionDao {
    @Query("SELECT * FROM questions ORDER BY updatedAt DESC, id DESC")
    fun observeAllQuestions(): Flow<List<QuestionEntity>>

    @Query("SELECT * FROM questions ORDER BY id ASC")
    suspend fun getAllQuestionsOnce(): List<QuestionEntity>

    @Query("SELECT * FROM questions WHERE id = :id LIMIT 1")
    suspend fun getById(id: Long): QuestionEntity?

    @Query("SELECT * FROM questions WHERE normalizedText = :normalizedText LIMIT 1")
    suspend fun getByNormalizedText(normalizedText: String): QuestionEntity?

    @Query("SELECT COUNT(*) FROM questions")
    suspend fun countQuestions(): Int

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(question: QuestionEntity): Long

    @Update
    suspend fun update(question: QuestionEntity)

    @Query("DELETE FROM questions WHERE id = :id")
    suspend fun deleteById(id: Long)

    @Query("DELETE FROM questions WHERE id IN (:ids)")
    suspend fun deleteByIds(ids: List<Long>)
}

@Dao
interface ExamDao {
    @Query("SELECT * FROM exams ORDER BY createdAt DESC")
    fun observeAllExams(): Flow<List<ExamEntity>>

    @Query("SELECT * FROM exam_questions ORDER BY examId ASC, questionOrder ASC")
    fun observeAllExamQuestions(): Flow<List<ExamQuestionEntity>>

    @Query("SELECT * FROM submissions ORDER BY submittedAt DESC")
    fun observeAllSubmissions(): Flow<List<SubmissionEntity>>

    @Query("SELECT * FROM exams WHERE id = :examId LIMIT 1")
    suspend fun getExamById(examId: Long): ExamEntity?

    @Query("SELECT * FROM exams WHERE examCode = :code LIMIT 1")
    suspend fun getExamByCode(code: String): ExamEntity?

    @Query("SELECT * FROM exam_questions WHERE examId = :examId ORDER BY questionOrder ASC")
    suspend fun getQuestionsForExam(examId: Long): List<ExamQuestionEntity>

    @Query("SELECT * FROM submissions WHERE examId = :examId ORDER BY submittedAt DESC")
    fun observeSubmissionsForExam(examId: Long): Flow<List<SubmissionEntity>>

    @Query("SELECT * FROM submissions WHERE examId = :examId ORDER BY section ASC, rollNumber ASC")
    suspend fun getSubmissionsForExamOnce(examId: Long): List<SubmissionEntity>

    @Query("SELECT * FROM submissions WHERE examId = :examId AND UPPER(rollNumber) = UPPER(:rollNumber) LIMIT 1")
    suspend fun getSubmissionByExamAndRoll(examId: Long, rollNumber: String): SubmissionEntity?

    @Query("SELECT * FROM submissions WHERE id = :submissionId LIMIT 1")
    suspend fun getSubmissionById(submissionId: Long): SubmissionEntity?

    @Query("SELECT * FROM submission_answers WHERE submissionId = :submissionId")
    suspend fun getAnswersForSubmission(submissionId: Long): List<SubmissionAnswerEntity>

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insertExam(exam: ExamEntity): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertExamQuestions(questions: List<ExamQuestionEntity>)

    @Update
    suspend fun updateExam(exam: ExamEntity)

    @Query("DELETE FROM exams WHERE id = :examId")
    suspend fun deleteExamById(examId: Long)

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insertSubmission(submission: SubmissionEntity): Long

    @Update
    suspend fun updateSubmission(submission: SubmissionEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSubmissionAnswers(answers: List<SubmissionAnswerEntity>)

    @Update
    suspend fun updateSubmissionAnswers(answers: List<SubmissionAnswerEntity>)
}

@Dao
interface AuditLogDao {
    @Query("SELECT * FROM audit_logs ORDER BY createdAt DESC LIMIT 150")
    fun observeRecentLogs(): Flow<List<AuditLogEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(log: AuditLogEntity)

    @Query("DELETE FROM audit_logs")
    suspend fun clearAll()
}
