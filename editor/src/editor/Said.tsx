/** What an agent said, with its # headings, **bold** and `code` drawn rather than spelled out. */
export const Said = ({ text }: { text: string }) =>
  text.split(/(^#{1,6} [^\n]+$|\*\*[^*\n]+\*\*|`[^`\n]+`)/m).map((t, i) =>
    /^#{1,6} /.test(t) && i % 2 ? (
      <strong key={i} className="font-medium text-foreground">
        {t.replace(/^#+ /, '').replaceAll('**', '')}
      </strong>
    ) : /^\*\*.+\*\*$/.test(t) ? (
      <strong key={i} className="font-medium text-foreground">
        {t.slice(2, -2)}
      </strong>
    ) : /^`.+`$/.test(t) ? (
      <code key={i} className="font-mono text-xs">
        {t.slice(1, -1)}
      </code>
    ) : (
      t
    ),
  );
