'use client';

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/wensity/accordion';
import { FAQ } from '@/lib/content';

export function Faq() {
  return (
    <Accordion variant="faq" type="single" defaultValue={FAQ[0].q}>
      {FAQ.map((f) => (
        <AccordionItem key={f.q} value={f.q}>
          <AccordionTrigger>{f.q}</AccordionTrigger>
          <AccordionContent>
            {f.a.split('`').map((part, i) => (i % 2 ? <code key={i} className="font-mono text-foreground">{part}</code> : part))}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
