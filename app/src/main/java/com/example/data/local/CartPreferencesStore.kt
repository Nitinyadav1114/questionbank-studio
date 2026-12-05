package com.example.data.local

import android.content.Context
import com.example.data.model.CartItem
import com.example.data.model.PaperHeaderConfig
import com.example.data.model.ThemePreference
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class CartPreferencesStore(context: Context) {
    private val prefs = context.getSharedPreferences("squire_way_prefs", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun loadCart(): List<CartItem> {
        val raw = prefs.getString(KEY_CART, null) ?: return emptyList()
        return runCatching { json.decodeFromString<List<CartItem>>(raw) }.getOrDefault(emptyList())
    }

    fun saveCart(items: List<CartItem>) {
        prefs.edit().putString(KEY_CART, json.encodeToString(items)).apply()
    }

    fun loadPaperHeader(): PaperHeaderConfig {
        val raw = prefs.getString(KEY_HEADER, null) ?: return PaperHeaderConfig()
        return runCatching { json.decodeFromString<PaperHeaderConfig>(raw) }.getOrDefault(PaperHeaderConfig())
    }

    fun savePaperHeader(header: PaperHeaderConfig) {
        prefs.edit().putString(KEY_HEADER, json.encodeToString(header)).apply()
    }

    fun loadUseTemplate(): Boolean = prefs.getBoolean(KEY_USE_TEMPLATE, true)

    fun saveUseTemplate(useTemplate: Boolean) {
        prefs.edit().putBoolean(KEY_USE_TEMPLATE, useTemplate).apply()
    }

    fun loadThemePreference(): ThemePreference {
        val name = prefs.getString(KEY_THEME, ThemePreference.SYSTEM.name)
        return runCatching { ThemePreference.valueOf(name ?: ThemePreference.SYSTEM.name) }
            .getOrDefault(ThemePreference.SYSTEM)
    }

    fun saveThemePreference(theme: ThemePreference) {
        prefs.edit().putString(KEY_THEME, theme.name).apply()
    }

    fun loadUserRole(): String = prefs.getString(KEY_ROLE, "admin") ?: "admin"

    fun saveUserRole(role: String) {
        prefs.edit().putString(KEY_ROLE, role).apply()
    }

    fun loadDisplayName(): String = prefs.getString(KEY_DISPLAY_NAME, "Faculty Admin") ?: "Faculty Admin"

    fun saveDisplayName(name: String) {
        prefs.edit().putString(KEY_DISPLAY_NAME, name).apply()
    }

    companion object {
        private const val KEY_CART = "qb_cart_v1"
        private const val KEY_HEADER = "qb_paper_header_v1"
        private const val KEY_USE_TEMPLATE = "qb_use_template_v1"
        private const val KEY_THEME = "qb_theme_v1"
        private const val KEY_ROLE = "qb_role_v1"
        private const val KEY_DISPLAY_NAME = "qb_display_name_v1"
    }
}
