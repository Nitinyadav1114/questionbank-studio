# Squire Way — Question Bank (Android)

**Squire Way** is a native Android application built with **Kotlin**, **Jetpack Compose**, **Material 3**, and **Room Database**. It brings the full Question Bank Studio and Digital Exam workflow to Android devices.

## Features

- **Smart Document Extraction (`.docx` & Text):** Import Word `.docx` question papers, paste raw numbered text, or load the bundled `Physics_Paper_2022.docx` and `Physics_Paper_2023.docx` samples. The Smart Sanitizer strips prefixes/footers, splits `OR` pairs, extracts trailing marks, infers Class/Subject/Topic/Difficulty, and previews new vs duplicate questions before saving.
- **Exact & Near-Duplicate Management:** Automatically merges exact duplicates with a live frequency counter (`Appeared Xx`) and provides a hybrid similarity scanner to merge near-duplicates.
- **Smart Curation & Auto-Pick:** Clean OCR artifacts and normalize library metadata in one tap, or auto-pick a balanced set of questions by count or target marks into your Paper Cart.
- **Question Cart & Native Exports:** Organize questions with editable Section Dividers, custom per-question marks, reorder controls, and customizable School Paper Headers. Export print-ready **PDF** (with A4 Squire Template double border & watermark or Letter Normal layout) and **Word (`.docx`)** files directly via Android Share Sheet.
- **Digital Exams & Grading Studio:** Publish Cart papers as timed digital exams, take exams in the built-in Student Exam Room, grade submissions per question with feedback, and export **CSV Marksheets**.
- **Backup, Restore & Audit Log:** Export and merge portable JSON backups compatible with Squire Way Web, switch between Light/Dark/System themes, and review the persistent Audit & Activity Log.

## Build

Requires JDK 21 and Android SDK 36. Build the debug APK with:

```bash
gradle assembleDebug
```
