import Contacts
import Testing

@testable import ExpoContacts

@Suite("Contact birthday mapping")
struct ContactBirthdayMappingTests {
  @Test
  func `CreateContactMapper copies the birthday`() throws {
    var record = CreateContactRecord()
    record.birthday = ContactDateNext(year: 1990, month: 5, day: 15)

    let contact = try CreateContactMapper(imageService: ImageService(appContext: nil)).toCNMutableContact(record)

    #expect(contact.birthday?.year == 1990)
    #expect(contact.birthday?.month == 5)
    #expect(contact.birthday?.day == 15)
  }
}
