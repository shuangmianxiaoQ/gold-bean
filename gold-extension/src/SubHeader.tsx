import { IconArrowLeft } from "@tabler/icons-react";

export function SubHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="sub-header">
      <button className="icon-button" onClick={onBack} aria-label="返回"><IconArrowLeft size={19} /></button>
      <strong>{title}</strong>
      <span />
    </header>
  );
}
