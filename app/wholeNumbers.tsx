import type { ReactNode } from "react";

/** A sentence whose phone numbers ("116 123") each stay on one line, however narrow the page or large the text. */
export const wholeNumbers = (text: string): ReactNode[] =>
  text.split(/(\d+(?: \d+)+)/).map((part, i) => (i % 2 ? <span key={i} className="nowrap">{part}</span> : part));
