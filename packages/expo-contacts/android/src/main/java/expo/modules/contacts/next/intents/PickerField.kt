package expo.modules.contacts.next.intents

import expo.modules.contacts.next.domain.model.ExtractableField
import expo.modules.contacts.next.domain.model.email.EmailField
import expo.modules.contacts.next.domain.model.event.EventField
import expo.modules.contacts.next.domain.model.headers.DisplayNameField
import expo.modules.contacts.next.domain.model.headers.starred.StarredField
import expo.modules.contacts.next.domain.model.nickname.NicknameField
import expo.modules.contacts.next.domain.model.organization.OrganizationField
import expo.modules.contacts.next.domain.model.phone.PhoneField
import expo.modules.contacts.next.domain.model.relationship.RelationField
import expo.modules.contacts.next.domain.model.structuredname.StructuredNameField
import expo.modules.contacts.next.domain.model.structuredpostal.StructuredPostalField
import expo.modules.contacts.next.domain.model.website.WebsiteField

sealed class PickerField(val field: ExtractableField<*>) {
  object DisplayName : PickerField(DisplayNameField)
  object Starred : PickerField(StarredField)
  object StructuredName : PickerField(StructuredNameField)
  object Organization : PickerField(OrganizationField)
  object Email : PickerField(EmailField)
  object Phone : PickerField(PhoneField)
  object StructuredPostal : PickerField(StructuredPostalField)
  object Event : PickerField(EventField)
  object Relation : PickerField(RelationField)
  object Website : PickerField(WebsiteField)
  object Nickname : PickerField(NicknameField)
}
