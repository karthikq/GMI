"use client";

import { useId, useState, type ReactNode } from "react";

type TabSection = {
  id: string;
  title: string;
  content: ReactNode;
};

export default function SubsectionTabs({ sections }: { sections: TabSection[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  if (!sections.length) return null;

  return (
    <div className="ed-subsection-tabs">
      <div className="ed-subsection-tab-list" role="tablist" aria-label="Section topics">
        {sections.map((section, index) => (
          <button
            key={section.id}
            id={`${id}-tab-${index}`}
            type="button"
            role="tab"
            aria-selected={active === index}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
          >
            {section.title}
          </button>
        ))}
      </div>
      {sections.map((section, index) => (
        <div
          key={section.id}
          id={`${id}-panel-${index}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${index}`}
          hidden={active !== index}
        >
          {section.content}
        </div>
      ))}
    </div>
  );
}
