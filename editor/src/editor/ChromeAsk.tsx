/** Why their Chrome is wanted, and what it will be used for. Asked once; the answer is remembered. */
export const ChromeAsk = ({ host }: { host: string }) => (
  <p className="mt-2 text-muted-foreground">
    <span className="font-medium text-foreground">{host}</span> only opens in a real browser. Open it in your Chrome? Claude looks at the page and scrolls; it cannot click or type. You are asked once.
  </p>
);
