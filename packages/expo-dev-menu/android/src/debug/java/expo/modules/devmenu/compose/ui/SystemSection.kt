package expo.modules.devmenu.compose.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.composeunstyled.UnstyledButton
import expo.modules.devmenu.compose.newtheme.NewAppTheme
import expo.modules.devmenu.compose.primitives.Divider
import expo.modules.devmenu.compose.primitives.NewText
import expo.modules.devmenu.compose.primitives.Spacer
import expo.modules.devmenu.compose.utils.copyToClipboard
import kotlinx.coroutines.delay

@Composable
fun SystemSection(
  appVersion: String? = null,
  sdkVersion: String? = null,
  runtimeVersion: String? = null,
  fullDataProvider: () -> String
) {
  Column {
    Section.Header("System")

    Spacer(NewAppTheme.spacing.`3`)

    Divider(thickness = 0.5.dp)

    Info("Version", appVersion.takeIf { !it.isNullOrBlank() } ?: "N/A")

    Divider(thickness = 0.5.dp)

    Info("SDK version", sdkVersion.takeIf { !it.isNullOrBlank() } ?: "N/A")

    Divider(thickness = 0.5.dp)

    Info("Runtime version", runtimeVersion.takeIf { !it.isNullOrBlank() } ?: "N/A")

    Divider(thickness = 0.5.dp)

    CopyButton(fullDataProvider)
  }
}

@Composable
private fun CopyButton(fullDataProvider: () -> String) {
  val context = LocalContext.current
  var copied by remember { mutableStateOf(false) }

  LaunchedEffect(copied) {
    if (copied) {
      delay(2000)
      copied = false
    }
  }

  UnstyledButton(
    enabled = !copied,
    onClick = {
      copyToClipboard(
        context,
        label = "Application Info",
        text = fullDataProvider()
      )
      copied = true
    }
  ) {
    Row(
      horizontalArrangement = Arrangement.SpaceBetween,
      modifier = Modifier
        .fillMaxWidth()
        .padding(vertical = 12.dp)
    ) {
      NewText(
        if (copied) "Copied to clipboard" else "Copy system info",
        color = NewAppTheme.colors.text.link,
        style = NewAppTheme.font.sm
      )

      MenuIcons.Copy(
        size = 12.dp,
        tint = NewAppTheme.colors.text.link
      )
    }
  }
}

@Composable
private fun Info(label: String, value: String) {
  Row(
    horizontalArrangement = Arrangement.SpaceBetween,
    modifier = Modifier
      .fillMaxWidth()
      .padding(vertical = 12.dp)
  ) {
    NewText(
      label,
      color = NewAppTheme.colors.text.secondary
    )
    NewText(
      value,
      color = NewAppTheme.colors.text.secondary
    )
  }
}
