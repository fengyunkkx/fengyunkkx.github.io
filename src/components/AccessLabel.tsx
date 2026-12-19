import { LockFill } from '@gravity-ui/icons';

// A small filled crown marks member articles with a public preview.
function Crown() {
  return (
    <svg width={13} height={13} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M1.6 5.3a.9.9 0 0 1 1.45-.78L5.4 6.4 7.2 2.75a.9.9 0 0 1 1.6 0L10.6 6.4l2.35-1.88a.9.9 0 0 1 1.45.78l-1 6.05a.9.9 0 0 1-.9.75H3.5a.9.9 0 0 1-.9-.75z" />
      <rect x="3.2" y="13" width="9.6" height="1.6" rx="0.8" />
    </svg>
  );
}

export default function AccessLabel({ label }: { label: '试读' | '摘要' }) {
  return (
    <span className="access-label">
      {label === '试读' ? <Crown /> : <LockFill width={13} height={13} aria-hidden="true" />}
      {label}
    </span>
  );
}
