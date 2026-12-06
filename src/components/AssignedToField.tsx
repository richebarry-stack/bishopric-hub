// "Select or type name…" picker for an action item's assignee (Action Items and My Actions).
// Picking an account name keeps the item matching that person's My Actions.
export default function AssignedToField({ value, onChange, options, listId = 'task-assigned-to-options' }: {
  value: string; onChange: (v: string) => void; options: string[]; listId?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-gray-700">Assigned To</span>
      <input
        list={listId}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="Select or type name…"
        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
      />
      <datalist id={listId}>
        {options.map(o => <option key={o} value={o} />)}
      </datalist>
    </label>
  );
}
