package com.example.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LibraryBooks
import androidx.compose.material.icons.filled.Quiz
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.outlined.LibraryBooks
import androidx.compose.material.icons.outlined.Quiz
import androidx.compose.material.icons.outlined.ShoppingBag
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.ui.components.SquireTopAppBar
import com.example.ui.screens.CartScreen
import com.example.ui.screens.ExamsScreen
import com.example.ui.screens.LibraryScreen
import com.example.ui.screens.StudioSettingsScreen
import com.example.ui.viewmodel.SquireWayViewModel

private enum class AppDestination(
    val labelRes: Int,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val tag: String
) {
    LIBRARY(R.string.nav_bank, Icons.Filled.LibraryBooks, Icons.Outlined.LibraryBooks, "nav_library"),
    CART(R.string.nav_cart, Icons.Filled.ShoppingBag, Icons.Outlined.ShoppingBag, "nav_cart"),
    EXAMS(R.string.nav_exams, Icons.Filled.Quiz, Icons.Outlined.Quiz, "nav_exams"),
    STUDIO(R.string.nav_studio, Icons.Filled.Tune, Icons.Outlined.Tune, "nav_studio")
}

@Composable
fun SquireWayApp(viewModel: SquireWayViewModel) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var currentTab by rememberSaveable { mutableStateOf(AppDestination.LIBRARY) }
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(Unit) {
        viewModel.toastEvents.collect { msg ->
            snackbarHostState.showSnackbar(msg)
        }
    }

    Scaffold(
        modifier = Modifier.fillMaxSize(),
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = {
            SquireTopAppBar(
                cartCount = uiState.cartQuestionCount,
                userRole = uiState.userRole,
                onCartClick = { currentTab = AppDestination.CART },
                onProfileClick = { currentTab = AppDestination.STUDIO }
            )
        },
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        bottomBar = {
            NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                AppDestination.entries.forEach { dest ->
                    val selected = currentTab == dest
                    val badgeCount = when (dest) {
                        AppDestination.CART -> uiState.cartQuestionCount
                        AppDestination.EXAMS -> uiState.totalPendingGrading
                        else -> 0
                    }
                    NavigationBarItem(
                        selected = selected,
                        onClick = { currentTab = dest },
                        modifier = Modifier.testTag(dest.tag),
                        icon = {
                            if (badgeCount > 0) {
                                BadgedBox(badge = { Badge { Text(badgeCount.toString()) } }) {
                                    Icon(
                                        imageVector = if (selected) dest.selectedIcon else dest.unselectedIcon,
                                        contentDescription = stringResource(dest.labelRes)
                                    )
                                }
                            } else {
                                Icon(
                                    imageVector = if (selected) dest.selectedIcon else dest.unselectedIcon,
                                    contentDescription = stringResource(dest.labelRes)
                                )
                            }
                        },
                        label = { Text(stringResource(dest.labelRes)) }
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentAlignment = Alignment.TopCenter
        ) {
            Box(
                modifier = Modifier
                    .widthIn(max = 840.dp)
                    .fillMaxSize()
            ) {
                when (currentTab) {
                    AppDestination.LIBRARY -> LibraryScreen(uiState = uiState, viewModel = viewModel)
                    AppDestination.CART -> CartScreen(
                        uiState = uiState,
                        viewModel = viewModel,
                        onNavigateToExams = { currentTab = AppDestination.EXAMS }
                    )
                    AppDestination.EXAMS -> ExamsScreen(
                        uiState = uiState,
                        viewModel = viewModel,
                        onNavigateToCart = { currentTab = AppDestination.CART }
                    )
                    AppDestination.STUDIO -> StudioSettingsScreen(uiState = uiState, viewModel = viewModel)
                }
            }
        }
    }
}
