import { tipCategories } from '../../utils/tipCategories'

export default function TipCategorySelect({ value, onChange, disabled, privatePlan = false }) {
  return (
    <label className="block text-sm font-semibold text-on-surface">
      Tip category (optional)
      <select
        className="mt-1 block w-full rounded-md border-outline-variant bg-surface-container-lowest text-sm text-on-surface disabled:opacity-60"
        value={value}
        onChange={event => onChange(event.target.value)}
        disabled={disabled}
      >
        <option value="">General advice</option>
        {tipCategories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
      </select>
      <span className="mt-1 block text-xs font-normal text-on-surface-variant">{privatePlan ? 'Organize advice in your private trip plan.' : 'A category helps other travellers find your tip when you publish.'}</span>
    </label>
  )
}
