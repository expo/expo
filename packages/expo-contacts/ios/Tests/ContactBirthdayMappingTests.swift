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

  @Test
  func `CreateContactMapper copies the non-Gregorian birthday`() throws {
    var record = CreateContactRecord()
    record.nonGregorianBirthday = NonGregorianBirthday(year: 2533, month: 5, day: 15, calendar: .buddhist)

    let contact = try CreateContactMapper(imageService: ImageService(appContext: nil)).toCNMutableContact(record)

    #expect(contact.nonGregorianBirthday?.calendar?.identifier == .buddhist)
    #expect(contact.nonGregorianBirthday?.year == 2533)
    #expect(contact.nonGregorianBirthday?.month == 5)
    #expect(contact.nonGregorianBirthday?.day == 15)
  }

  @Test
  func `a patch that sets the birthdays fetches their keys`() {
    var record = PatchContactRecord()
    record.birthday = .value(ContactDateNext(year: 1990, month: 5, day: 15))
    record.nonGregorianBirthday = .value(nil)

    let keys = CNKeyDescriptorMapper.map(from: record).compactMap { $0 as? String }

    #expect(keys.contains(CNContactBirthdayKey))
    #expect(keys.contains(CNContactNonGregorianBirthdayKey))
  }

  @Test
  func `a patch without birthdays doesn't fetch their keys`() {
    var record = PatchContactRecord()
    record.givenName = .value("Jane")

    let keys = CNKeyDescriptorMapper.map(from: record).compactMap { $0 as? String }

    #expect(!keys.contains(CNContactBirthdayKey))
    #expect(!keys.contains(CNContactNonGregorianBirthdayKey))
  }

  @Test
  func `update copies the birthday keys`() {
    #expect(CNContact.allUpdatableKeys.contains(CNContactBirthdayKey))
    #expect(CNContact.allUpdatableKeys.contains(CNContactNonGregorianBirthdayKey))
  }
}
