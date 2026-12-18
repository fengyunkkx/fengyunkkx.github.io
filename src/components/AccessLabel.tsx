import { LockFill } from '@gravity-ui/icons';

export default function AccessLabel({ label }: { label: '试读' | '摘要' }) {
  return (
    <span className="access-label">
      <LockFill width={13} height={13} aria-hidden="true" />
      {label}
    </span>
  );
}
