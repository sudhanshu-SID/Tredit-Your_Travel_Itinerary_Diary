export default function DiscoverySort({ value, onChange }) {
  return <label className="block text-sm font-semibold">Order within each destination
    <select className="mt-1 block min-h-11 w-full rounded-md text-sm" value={value} onChange={event=>onChange(event.target.value)}>
      <option value="helpful">Most helpful first</option>
      <option value="newest">Newest first</option>
    </select>
  </label>
}
