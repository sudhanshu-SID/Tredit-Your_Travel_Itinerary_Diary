import { formatPlanDate, planEndDate } from '../../utils/planDates'

export default function PlanScheduleFields({ start, days, onStart, onDays, minimum = 1 }) {
  const duration = Number(days)
  const end = planEndDate(start, duration)
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          Departure date (optional)
          <input type="date" value={start} onChange={event => onStart(event.target.value)} className="mt-1 block w-full rounded-md" />
        </label>
        <label className="block text-sm font-semibold">
          Duration (days)
          <input type="number" required min={minimum} max={3660} value={days} onChange={event => onDays(event.target.value)} className="mt-1 block w-full rounded-md" />
        </label>
      </div>
      <p className="text-sm text-on-surface-variant">
        {end ? 'Last planned day: ' + formatPlanDate(end) : 'Leave the departure date open if your dates are flexible.'}
      </p>
      {minimum > 1 && <p className="text-xs text-on-surface-variant">Your last planned stop is on day {minimum}.</p>}
    </div>
  )
}
