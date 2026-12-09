export type ActivityKind = 'campus' | 'event' | 'travel'
export type TutorContact = { name: string | null; email: string | null; phone: string | null }
export type ActivityContacts = { name: string; email: string; email2: string; phone: string; phone2: string; otherFamily: boolean }
export type ContactContext = {
  submitted: TutorContact
  official: TutorContact | null
  saved?: ActivityContacts
  revision?: string
  bound?: boolean
  differences?: string[]
}
