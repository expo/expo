package expo.modules.contacts.next.intents

import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Email
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.CommonDataKinds.StructuredName
import android.provider.ContactsContract.CommonDataKinds.StructuredPostal
import expo.modules.contacts.next.domain.model.ExtractableField
import expo.modules.contacts.next.domain.model.email.EmailField
import expo.modules.contacts.next.domain.model.phone.PhoneField
import expo.modules.contacts.next.domain.model.structuredpostal.StructuredPostalField

class ContactDetailsPickerRequest(pickerFields: Set<PickerField>) {
  val sharedFields: Set<ExtractableField<*>> = pickerFields.map { it.field }.toSet()

  private val sharedDataFields = sharedFields.filterIsInstance<ExtractableField.Data<*>>()

  val mimeTypes: List<String> =
    sharedDataFields
      .map { it.mimeType }
      .distinct()
      .ifEmpty { listOf(StructuredName.CONTENT_ITEM_TYPE) }

  val singleDataKindUri: Uri? =
    when (sharedDataFields.singleOrNull()) {
      PhoneField -> Phone.CONTENT_URI
      EmailField -> Email.CONTENT_URI
      StructuredPostalField -> StructuredPostal.CONTENT_URI
      else -> null
    }
}
