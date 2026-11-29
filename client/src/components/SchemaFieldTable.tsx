import { SCHEMA_FIELDS } from '../constants/jobradar';

export function SchemaFieldTable() {
  return (
    <div className="space-y-4">
      {SCHEMA_FIELDS.map((group) => (
        <div key={group.entity} className="jr-schema-group">
          <h3 className="text-sm font-bold text-stone-900 mb-1 font-mono">
            {group.entity}
          </h3>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                <th className="py-2 pr-4 w-36 sm:w-44">Field</th>
                <th className="py-2">Type / notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/70">
              {group.fields.map((f) => (
                <tr key={f.name}>
                  <td className="py-2 pr-4 font-mono font-semibold text-stone-800 align-top">
                    {f.name}
                  </td>
                  <td className="py-2 font-mono text-stone-600 break-words">
                    {f.type}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
