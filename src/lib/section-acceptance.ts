export type SectionAcceptance = {
  kind: 'event' | 'campus' | 'travel'
  status: string
  amount: number | null
  breakdown: string
  weekRevision?: number
  campusId?: string
  campuses?: {id:string;name:string}[]
  version?: string
  plan?: string
}
