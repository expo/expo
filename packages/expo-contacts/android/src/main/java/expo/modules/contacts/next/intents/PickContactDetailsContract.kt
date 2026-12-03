package expo.modules.contacts.next.intents

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.ContactsPickerSessionContract
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.Serializable

data class PickContactDetailsInput(
  val mimeTypes: ArrayList<String>,
  val allowsMultipleSelection: Boolean
) : Serializable

class PickContactDetailsContract : AppContextActivityResultContract<PickContactDetailsInput, Uri?> {
  override fun createIntent(context: Context, input: PickContactDetailsInput): Intent {
    val intent = Intent(ContactsPickerSessionContract.ACTION_PICK_CONTACTS)
    intent.putStringArrayListExtra(
      ContactsPickerSessionContract.EXTRA_PICK_CONTACTS_REQUESTED_DATA_FIELDS,
      input.mimeTypes
    )
    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, input.allowsMultipleSelection)
    return intent
  }

  override fun parseResult(input: PickContactDetailsInput, resultCode: Int, intent: Intent?): Uri? =
    if (resultCode == Activity.RESULT_OK) {
      intent?.data
    } else {
      null
    }
}
