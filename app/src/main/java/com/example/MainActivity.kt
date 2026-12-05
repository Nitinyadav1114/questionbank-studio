package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.ui.SquireWayApp
import com.example.ui.theme.SquireWayTheme
import com.example.ui.viewmodel.SquireWayViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val viewModel: SquireWayViewModel = viewModel()
            val uiState by viewModel.uiState.collectAsStateWithLifecycle()
            SquireWayTheme(themePreference = uiState.themePreference) {
                SquireWayApp(viewModel = viewModel)
            }
        }
    }
}
