package com.example.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        QuestionEntity::class,
        ExamEntity::class,
        ExamQuestionEntity::class,
        SubmissionEntity::class,
        SubmissionAnswerEntity::class,
        AuditLogEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class SquireWayDatabase : RoomDatabase() {
    abstract fun questionDao(): QuestionDao
    abstract fun examDao(): ExamDao
    abstract fun auditLogDao(): AuditLogDao

    companion object {
        @Volatile
        private var INSTANCE: SquireWayDatabase? = null

        fun getInstance(context: Context): SquireWayDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    SquireWayDatabase::class.java,
                    "squire_way_question_bank.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
