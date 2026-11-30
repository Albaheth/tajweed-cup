import { Fragment } from "react";

// رموز الكتابة في الأسئلة والأخبار:
//   ( ... ) أو ﴿ ... ﴾  → نص قرآني بالخط العثماني، ويُعرض بين قوسي الزخرفة ﴿ ﴾
//   ** ... **            → موضع مهم: خط تحته وبنط أكبر قليلاً
const TOKEN_RE = /(﴿[^﴾]*﴾|\([^()]*\)|\*\*[^*]+\*\*)/g;

const Quran = ({ inner }) => <span className="quran">﴿{inner}﴾</span>;

export const RichText = ({ text, className, as: Tag = "span", ...rest }) => {
  if (text == null || text === "") return null;
  const parts = String(text).split(TOKEN_RE);
  return (
    <Tag className={className} {...rest}>
      {parts.map((p, i) => {
        if (p.startsWith("﴿") && p.endsWith("﴾")) return <Quran key={i} inner={p.slice(1, -1)} />;
        if (p.length > 2 && p.startsWith("(") && p.endsWith(")")) return <Quran key={i} inner={p.slice(1, -1).trim()} />;
        if (p.length > 4 && p.startsWith("**") && p.endsWith("**")) return <span key={i} className="qmark">{p.slice(2, -2)}</span>;
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </Tag>
  );
};

export const MARKUP_HINT = "ما بين ( ) يظهر آيةً بالخط العثماني، وما بين ** ** يظهر بخط تحته وبنط أكبر";
