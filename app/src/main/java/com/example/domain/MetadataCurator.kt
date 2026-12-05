package com.example.domain

data class InferredMetadata(
    val classLevel: String,
    val subject: String,
    val topic: String,
    val questionType: String,
    val difficulty: String,
    val defaultMarks: Double,
    val needsReview: Boolean,
    val reviewReason: String
)

object MetadataCurator {

    private val CHAPTER_CANONICAL_MAP: Map<String, Pair<String, String>> = mapOf(
        "a letter to god" to ("A Letter to God" to "Class 10"),
        "nelson mandela" to ("Nelson Mandela: Long Walk to Freedom" to "Class 10"),
        "two stories about flying" to ("Two Stories about Flying" to "Class 10"),
        "from the diary of anne frank" to ("From the Diary of Anne Frank" to "Class 10"),
        "glimpses of india" to ("Glimpses of India" to "Class 10"),
        "mijbil the otter" to ("Mijbil the Otter" to "Class 10"),
        "madam rides the bus" to ("Madam Rides the Bus" to "Class 10"),
        "the sermon at benares" to ("The Sermon at Benares" to "Class 10"),
        "the proposal" to ("The Proposal" to "Class 10"),
        "dust of snow" to ("Dust of Snow" to "Class 10"),
        "fire and ice" to ("Fire and Ice" to "Class 10"),
        "a tiger in the zoo" to ("A Tiger in the Zoo" to "Class 10"),
        "the ball poem" to ("The Ball Poem" to "Class 10"),
        "amanda" to ("Amanda!" to "Class 10"),
        "the necklace" to ("The Necklace" to "Class 10"),
        "bholi" to ("Bholi" to "Class 10"),
        "the last lesson" to ("The Last Lesson" to "Class 12"),
        "lost spring" to ("Lost Spring" to "Class 12"),
        "deep water" to ("Deep Water" to "Class 12"),
        "the rattrap" to ("The Rattrap" to "Class 12"),
        "indigo" to ("Indigo" to "Class 12"),
        "going places" to ("Going Places" to "Class 12"),
        "my mother at sixty-six" to ("My Mother at Sixty-Six" to "Class 12"),
        "keeping quiet" to ("Keeping Quiet" to "Class 12"),
        "a thing of beauty" to ("A Thing of Beauty" to "Class 12"),
        "the third level" to ("The Third Level" to "Class 12"),
        "the tiger king" to ("The Tiger King" to "Class 12"),
        "the enemy" to ("The Enemy" to "Class 12"),
        "on the face of it" to ("On the Face of It" to "Class 12"),
        "memories of childhood" to ("Memories of Childhood" to "Class 12"),
        "the fun they had" to ("The Fun They Had" to "Class 9"),
        "the sound of music" to ("The Sound of Music" to "Class 9")
    )

    private val KEYWORD_RULES: List<Triple<Regex, String, String>> = listOf(
        // Physics topics
        Triple(Regex("""\b(newton|momentum|inertia|force|acceleration|gravitation|kepler|projectile|friction|work[- ]energy)\b"""), "Mechanics", ""),
        Triple(Regex("""\b(ohm'?s law|kirchhoff|resistance|capacitor|current|voltage|electric field|coulomb|gauss|faraday|magnetic|electromagnetic|transformer|alternating current)\b"""), "Electricity & Magnetism", ""),
        Triple(Regex("""\b(refraction|reflection|snell|lens|mirror|diffraction|interference|polarization|wave optics|prism|focal length)\b"""), "Optics", ""),
        Triple(Regex("""\b(thermodynamics|entropy|carnot|isothermal|adiabatic|heat engine|kinetic theory|specific heat)\b"""), "Thermodynamics", ""),
        Triple(Regex("""\b(photoelectric|de broglie|bohr|nuclear|radioactive|semiconductor|p-n junction|diode|transistor|quantum|photon)\b"""), "Modern Physics", ""),
        Triple(Regex("""\b(simple harmonic|pendulum|doppler|standing wave|resonance|frequency|wavelength)\b"""), "Waves & Oscillations", ""),
        // English Literature
        Triple(Regex("""\b(lencho|hailstorm|postmaster|bunch of crooks)\b"""), "A Letter to God", "Class 10"),
        Triple(Regex("""\b(mandela|apartheid|twin obligations?|south africa)\b"""), "Nelson Mandela: Long Walk to Freedom", "Class 10"),
        Triple(Regex("""\b(anne frank|keesing|kitty|chatterbox)\b"""), "From the Diary of Anne Frank", "Class 10"),
        Triple(Regex("""\b(matilda|loisel|necklace|forestier)\b"""), "The Necklace", "Class 10"),
        Triple(Regex("""\b(bholi|sulekha|bishamber)\b"""), "Bholi", "Class 10"),
        Triple(Regex("""\b(franz|m\.?\s*hamel|alsace|lorraine|last lesson)\b"""), "The Last Lesson", "Class 12"),
        Triple(Regex("""\b(saheb|mukesh|seemapuri|firozabad|bangle|lost spring)\b"""), "Lost Spring", "Class 12"),
        Triple(Regex("""\b(douglas|ymca|yakima|deep water)\b"""), "Deep Water", "Class 12"),
        Triple(Regex("""\b(rattrap|peddler|edla|ironmaster|crofter)\b"""), "The Rattrap", "Class 12"),
        Triple(Regex("""\b(gandhiji|champaran|rajkumar shukla|indigo)\b"""), "Indigo", "Class 12")
    )

    private val WRITING_PROMPT_RE = Regex(
        """\b(write a letter(?!\s+to\s+god\b)|official letter|write an? (?:report|advertisement|article|paragraph|story|notice|email|application)|draft a notice|imagine that you are)\b""",
        RegexOption.IGNORE_CASE
    )

    private val GRAMMAR_PROMPT_RE = Regex(
        """(?:\.{3,}|…{2,}|_{3,}|\(\s*(?:passive voice|indirect speech|reported speech|tense|preposition|determiner|conjunction)\s*\))""",
        RegexOption.IGNORE_CASE
    )

    private val FILENAME_CLASS_RE = Regex("""(?:^|[_\-\s])(?:class[_\-\s]*)?(9|10|11|12)(?:th)?(?=[_\-\s.]|$)""", RegexOption.IGNORE_CASE)

    fun canonicalizeClassLabel(raw: String): String {
        if (raw.isBlank()) return ""
        val m = Regex("""\b(9|10|11|12)(?:th|st|nd|rd)?\b""", RegexOption.IGNORE_CASE).find(raw)
        return if (m != null) "Class ${m.groupValues[1]}" else raw.trim()
    }

    fun extractContextFromMarker(markerText: String): Map<String, String> {
        if (markerText.isBlank()) return emptyMap()
        val ctx = mutableMapOf<String, String>()
        val t = TextSanitizer.normalizeQuotesAndChars(markerText).trim()

        Regex("""\bClass\s*[:\-]?\s*(9|10|11|12)(?:th)?\b""", RegexOption.IGNORE_CASE).find(t)?.let {
            ctx["class_level"] = "Class ${it.groupValues[1]}"
        }
        Regex("""\bSubject\s*[:\-]?\s*([A-Za-z]+)""", RegexOption.IGNORE_CASE).find(t)?.let {
            val sVal = it.groupValues[1].trim().replaceFirstChar { c -> c.uppercase() }
            ctx["subject"] = if (sVal.lowercase().startsWith("eng")) "English" else sVal
        }
        if (Regex("""Explanation\s+with\s+Reference\s+to\s+the\s+Context""", RegexOption.IGNORE_CASE).containsMatchIn(t)) {
            ctx["section_hint"] = "Extract / Reference"
        } else if (Regex("""\bGrammar\b""", RegexOption.IGNORE_CASE).containsMatchIn(t)) {
            ctx["section_hint"] = "Grammar"
            ctx["topic"] = "Grammar"
        }

        Regex("""(?:Lesson|Chapter|Unit)\s*[:.]?\s*\d+\s*[.:\-]?\s*(?:\(([^)]+)\)|(.+))$""", RegexOption.IGNORE_CASE)
            .find(t)?.let { m ->
                val rawChap = (m.groupValues[1].ifBlank { m.groupValues[2] }).trim(' ', '.', ':', '-', '(', ')')
                val cleanChap = TextSanitizer.stripAttachedFooters(rawChap).trim(' ', '.', ':', '-', '(', ')')
                val low = cleanChap.lowercase()
                val canonical = CHAPTER_CANONICAL_MAP[low]
                if (canonical != null) {
                    ctx["topic"] = canonical.first
                    if (!ctx.containsKey("class_level")) ctx["class_level"] = canonical.second
                } else if (cleanChap.isNotBlank()) {
                    ctx["topic"] = cleanChap
                }
            }

        val lowT = t.lowercase().trim(' ', '.', ':', '-')
        CHAPTER_CANONICAL_MAP[lowT]?.let { (canonTopic, canonCls) ->
            ctx["topic"] = canonTopic
            if (!ctx.containsKey("class_level")) ctx["class_level"] = canonCls
        }
        return ctx
    }

    fun inferSubject(sources: List<String>, existingSubject: String, text: String): String {
        if (existingSubject.isNotBlank()) return existingSubject.trim()
        val joined = sources.joinToString(" ").lowercase()
        return when {
            "physics" in joined -> "Physics"
            "chem" in joined -> "Chemistry"
            "math" in joined -> "Mathematics"
            "bio" in joined -> "Biology"
            "hist" in joined -> "History"
            "english" in joined -> "English"
            Regex("""\b(newton|ohm'?s law|kirchhoff|faraday|refraction|thermodynamics|photoelectric|capacitor|momentum|velocity|acceleration)\b""").containsMatchIn(text.lowercase()) -> "Physics"
            WRITING_PROMPT_RE.containsMatchIn(text) || GRAMMAR_PROMPT_RE.containsMatchIn(text) -> "English"
            else -> ""
        }
    }

    fun inferQuestionMetadata(
        cleanedText: String,
        sources: List<String> = emptyList(),
        existingSubject: String = "",
        existingTopic: String = "",
        existingClass: String = "",
        contextState: Map<String, String> = emptyMap(),
        explicitMarks: Double? = null
    ): InferredMetadata {
        val low = cleanedText.lowercase()
        var topic = existingTopic.trim()
        var inferredClass = ""

        CHAPTER_CANONICAL_MAP[topic.lowercase()]?.let { (canonTopic, canonCls) ->
            topic = canonTopic
            inferredClass = canonCls
        }

        var matchedTopic = ""
        var matchedClass = ""
        for ((pat, topicName, cls) in KEYWORD_RULES) {
            if (pat.containsMatchIn(low)) {
                matchedTopic = topicName
                matchedClass = cls
                break
            }
        }

        if (topic.isBlank()) {
            topic = matchedTopic.ifBlank { contextState["topic"].orEmpty() }
        }

        val sourceClass = sources.firstNotNullOfOrNull { src ->
            FILENAME_CLASS_RE.find(src)?.let { "Class ${it.groupValues[1]}" }
        }.orEmpty()

        val classLevel = canonicalizeClassLabel(existingClass)
            .ifBlank { matchedClass }
            .ifBlank { inferredClass }
            .ifBlank { sourceClass }
            .ifBlank { contextState["class_level"].orEmpty() }

        val subject = inferSubject(sources, existingSubject, cleanedText)
            .ifBlank { contextState["subject"].orEmpty() }

        val questionType = when {
            Regex("""\b(?:option\s*\(?[a-d]\)|choose the correct|\(a\).*\(b\).*\(c\))\b""").containsMatchIn(low) -> "MCQ"
            GRAMMAR_PROMPT_RE.containsMatchIn(cleanedText) -> {
                if (topic.isBlank()) topic = "Grammar"
                "Grammar"
            }
            WRITING_PROMPT_RE.containsMatchIn(cleanedText) -> {
                if (topic.isBlank()) topic = "Writing & Composition"
                "Writing / Composition"
            }
            contextState["section_hint"] == "Extract / Reference" -> "Extract / Reference"
            cleanedText.length >= 120 ||
                cleanedText.count { it == '?' } >= 2 ||
                Regex("""\b(derive|prove|explain in detail|character[\s-]*sketch|central idea|in about \d+ words|elaborate|distinguish between)\b""").containsMatchIn(low) -> "Long Answer"
            else -> "Short Answer"
        }

        val difficulty = when {
            questionType in setOf("Grammar", "MCQ") || (questionType == "Short Answer" && cleanedText.length <= 65) -> "Easy"
            questionType in setOf("Long Answer", "Writing / Composition", "Extract / Reference") &&
                (cleanedText.length >= 125 || cleanedText.count { it == '?' } >= 2 || "derive" in low || "prove" in low) -> "Hard"
            else -> "Medium"
        }

        val defaultMarks = explicitMarks ?: when (questionType) {
            "Grammar", "MCQ" -> 1.0
            "Short Answer" -> 2.0
            "Extract / Reference" -> 4.0
            "Long Answer", "Writing / Composition" -> 5.0
            else -> 2.0
        }

        val reasons = mutableListOf<String>()
        if (cleanedText.isNotEmpty() && cleanedText[0].isLowerCase() &&
            !Regex("""^(what|why|how|when|where|who|which|write|explain|describe|state|define|derive|calculate)\b""").containsMatchIn(low)
        ) {
            reasons.add("Starts lowercase / possible fragment")
        }
        if (cleanedText.length >= 48 && !Regex("""[?.!'")]$""").containsMatchIn(cleanedText)) {
            reasons.add("Missing ending punctuation")
        }
        if (cleanedText.length < 22 && '?' !in cleanedText && questionType != "Grammar") {
            reasons.add("Very short prompt")
        }

        return InferredMetadata(
            classLevel = classLevel,
            subject = subject,
            topic = topic,
            questionType = questionType,
            difficulty = difficulty,
            defaultMarks = defaultMarks,
            needsReview = reasons.isNotEmpty(),
            reviewReason = reasons.joinToString("; ")
        )
    }
}
