import { Fragment } from "react";

const QURAN_RE = /(﴿[^﴾]*﴾)/g;

export const RichText = ({ text, className, as: Tag = "span", ...rest }) => {
  if (text == null || text === "") return null;
  const parts = String(text).split(QURAN_RE);
  return (
    <Tag className={className} {...rest}>
      {parts.map((p, i) =>
        p.startsWith("﴿") && p.endsWith("﴾") ? (
          <span key={i} className="quran">{p}</span>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </Tag>
  );
};
