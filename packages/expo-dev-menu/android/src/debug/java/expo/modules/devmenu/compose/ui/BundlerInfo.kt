package expo.modules.devmenu.compose.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import expo.modules.devmenu.compose.newtheme.NewAppTheme
import expo.modules.devmenu.compose.primitives.NewText
import expo.modules.devmenu.compose.utils.copyToClipboard
import kotlinx.coroutines.delay

@Composable
fun BundlerInfo(
  bundlerIp: String
) {
  val context = LocalContext.current
  var copied by remember { mutableStateOf(false) }

  LaunchedEffect(copied) {
    if (copied) {
      delay(2000)
      copied = false
    }
  }

  NewMenuButton(
    content = {
      Column(
        verticalArrangement = Arrangement.spacedBy(NewAppTheme.spacing.`1`)
      ) {
        NewText(
          "Connected to:",
          color = NewAppTheme.colors.text.tertiary,
          style = NewAppTheme.font.sm.merge(
            fontWeight = FontWeight.Medium
          )
        )
        NewText(
          if (copied) "Copied to clipboard" else bundlerIp,
          style = NewAppTheme.font.md.merge(
            fontWeight = FontWeight.Medium
          ),
          maxLines = 1,
          overflow = TextOverflow.Ellipsis
        )
      }
    },
    rightComponent = {
      MenuIcons.Copy(
        size = 20.dp,
        tint = NewAppTheme.colors.icon.tertiary
      )
    },
    onClick = {
      copyToClipboard(
        context,
        label = "Bundler URL",
        text = bundlerIp
      )
      copied = true
    }
  )
}

@Composable
@Preview(
  widthDp = 300
)
fun BundlerInfoPreview() {
  BundlerInfo(
    bundlerIp = "http://10.0.2.2:8081"
  )
}
