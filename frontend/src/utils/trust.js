export const reportReasons = [
  ['outdated', 'Outdated information or closure'],
  ['correction', 'Suggest a correction'],
  ['misleading', 'Misleading information'],
  ['harmful', 'Harmful advice or content'],
  ['sensitive', 'Sensitive or private information'],
]

export function reportLabel(kind) {
  return reportReasons.find(([value]) => value === kind)?.[1] || 'Report'
}

const labels = {
  pending: 'Awaiting review', dismissed: 'Report closed', correction_requested: 'Update requested', hidden: 'Hidden from other travellers',
  accepted: 'Appeal accepted', rejected: 'Appeal declined', superseded: 'Newer decision recorded', reviewed: 'Signal reviewed', resolved: 'Reviewed', visible: 'Visible',
}

export function reviewLabel(value) {
  return labels[value] || 'Reviewed'
}

export function reviewDate(value, calendarOnly = false) {
  if (!value) return ''
  const date = new Date(calendarOnly ? value + 'T00:00:00' : value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}
