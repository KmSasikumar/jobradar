import { useRef } from 'react';
import { Search, X } from 'lucide-react';

interface DiscoverySearchFieldProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}

export function DiscoverySearchField({
  label,
  placeholder,
  value,
  onChange,
}: DiscoverySearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="jr-discovery-search-field">
      <Search size={17} aria-hidden="true" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
