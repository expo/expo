import Contacts
import ExpoModulesCore
import Testing

@testable import ExpoContacts

@Suite("Birthday fields")
struct BirthdayFieldsTests {
  @Test
  func `create record birthdays are copied to the contact`() throws {
    let record = CreateContactRecord()
    record.birthday = ContactDateNext(year: 1990, month: 5, day: 15)
    record.nonGregorianBirthday = NonGregorianBirthday(year: 5750, month: 3, day: 15, calendar: .hebrew)

    let contact = try CreateContactMapper(imageService: ImageService(appContext: nil)).toCNMutableContact(record)

    #expect(contact.birthday?.calendar?.identifier == .gregorian)
    #expect(contact.birthday?.year == 1990)
    #expect(contact.birthday?.month == 5)
    #expect(contact.birthday?.day == 15)
    #expect(contact.nonGregorianBirthday?.calendar?.identifier == .hebrew)
    #expect(contact.nonGregorianBirthday?.year == 5750)
    #expect(contact.nonGregorianBirthday?.month == 3)
    #expect(contact.nonGregorianBirthday?.day == 15)
  }

  @Test
  func `patch record birthdays are fetched before they are changed`() {
    let record = PatchContactRecord()
    record.birthday = .value(unwrapped: nil)
    record.nonGregorianBirthday = .value(unwrapped: nil)

    let keys = CNKeyDescriptorMapper.map(from: record).compactMap { $0 as? String }

    #expect(keys == [CNContactBirthdayKey, CNContactNonGregorianBirthdayKey])
  }

  @Test
  func `update covers both birthdays`() {
    #expect(CNContact.allUpdatableKeys.contains(CNContactBirthdayKey))
    #expect(CNContact.allUpdatableKeys.contains(CNContactNonGregorianBirthdayKey))
  }
}
